/**
 * Kairo IDE — AI Runtime Host
 *
 * Stable Node.js sidecar entry point speaking structured JSON-Lines over stdout
 * (diagnostics go strictly to stderr).
 *
 * Attempts to activate the compiled Kairo AI extension bundle via
 * KairoRooExtensionHost and the isolated vscode-shim. Reports 5-tier capabilities
 * truthfully:
 *   - protocolHost: always true once handshake runs
 *   - agentHostReady: true only after real extensionModule.activate() succeeds
 *   - agentExecution: true only after agentHostReady + webview message handler bound
 *   - providerReady: true only when a usable provider config is detected
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { KairoRooExtensionHost } from "./extension-host.mjs";
import { createKairoToolAdapter } from "./kairo-tools/index.mjs";

export const ROO_RUNTIME_PROTOCOL = "kairo-ai-runtime";
export const ROO_RUNTIME_PROTOCOL_VERSION = 1;
export const RUNTIME_VERSION = "0.3.0-native-tools";
export const MAX_PROTOCOL_LINE_BYTES = 33_554_432; // 32 MiB
const SECRET_REQUEST_TIMEOUT_MS = 15_000;
const TOOL_REQUEST_TIMEOUT_MS = 30_000;

const sessionId = crypto.randomUUID();
let activeWorkspace = null;
let activeWorkspaceGeneration = 0;
let activeStorageDir = null;
let isShuttingDown = false;
let outboundSeq = 0;
let extensionHost = null;
let lastHostError = null;
const pendingSecretRequests = new Map();
const pendingToolRequests = new Map();

function getCapabilities() {
	return {
		protocolHost: true,
		agentHostReady: Boolean(extensionHost?.isAgentHostReady),
		agentExecution: Boolean(extensionHost?.isAgentExecutionReady),
		providerConfigured: Boolean(extensionHost?.isProviderConfigured),
		providerReady: Boolean(extensionHost?.isProviderReady),
		taskExecuting: Boolean(extensionHost?.isTaskExecuting),
		nativeTools: true,
		workspaceSync: true,
		cancellation: true,
		healthCheck: true,
	};
}

function nextId() {
	outboundSeq += 1;
	return `host-${Date.now()}-${outboundSeq}`;
}

function writeProtocol(msgType, payload, correlationId = null) {
	const envelope = {
		protocol: ROO_RUNTIME_PROTOCOL,
		version: ROO_RUNTIME_PROTOCOL_VERSION,
		id: nextId(),
		msgType,
		correlationId,
		payload,
	};
	const serialized = `${JSON.stringify(envelope)}\n`;
	const byteLength = Buffer.byteLength(serialized, "utf8");
	if (byteLength > MAX_PROTOCOL_LINE_BYTES) {
		const fallback = {
			protocol: ROO_RUNTIME_PROTOCOL,
			version: ROO_RUNTIME_PROTOCOL_VERSION,
			id: nextId(),
			msgType: "event.error",
			correlationId,
			payload: {
				code: "OVERSIZED_MESSAGE",
				message: `Outbound ${msgType} message exceeded ${MAX_PROTOCOL_LINE_BYTES} bytes (${byteLength} bytes).`,
			},
		};
		process.stdout.write(`${JSON.stringify(fallback)}\n`);
		return;
	}
	process.stdout.write(serialized);
}

function failAllPendingRequests(code, message) {
	for (const [, resolve] of pendingSecretRequests) {
		resolve({ ok: false, error: code });
	}
	pendingSecretRequests.clear();
	for (const [, resolve] of pendingToolRequests) {
		resolve({
			ok: false,
			error: { code, message },
		});
	}
	pendingToolRequests.clear();
}

function writeDiagnostic(message) {
	const text = String(message);
	const lower = text.toLowerCase();
	if (
		lower.includes("api_key=") ||
		lower.includes("apikey=") ||
		lower.includes("authorization: bearer") ||
		lower.includes("sk-ant-") ||
		lower.includes("sk-proj-") ||
		lower.includes("sk-or-")
	) {
		process.stderr.write("[kairo-ai-host] [redacted sensitive diagnostic]\n");
		return;
	}
	process.stderr.write(`[kairo-ai-host] ${text}\n`);
}

function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requestSecretFromSupervisor(op, key, value) {
	return new Promise((resolve) => {
		const reqId = `sec-${Date.now()}-${outboundSeq + 1}`;
		const timer = setTimeout(() => {
			pendingSecretRequests.delete(reqId);
			resolve({ ok: false, error: "SECRET_TIMEOUT: Timed out waiting for Rust secret store." });
		}, SECRET_REQUEST_TIMEOUT_MS);

		pendingSecretRequests.set(reqId, (res) => {
			clearTimeout(timer);
			resolve(res);
		});

		const payload = { op, key };
		if (op === "store") {
			payload.value = value;
		}

		const envelope = {
			protocol: ROO_RUNTIME_PROTOCOL,
			version: ROO_RUNTIME_PROTOCOL_VERSION,
			id: reqId,
			msgType: `secret.${op}`,
			correlationId: null,
			payload,
		};
		outboundSeq += 1;
		process.stdout.write(`${JSON.stringify(envelope)}\n`);
	});
}

function requestToolFromSupervisor(tool, args, meta = {}) {
	return new Promise((resolve) => {
		const reqId = `tool-${Date.now()}-${outboundSeq + 1}`;
		const timer = setTimeout(() => {
			pendingToolRequests.delete(reqId);
			resolve({
				ok: false,
				error: { code: "TIMEOUT", message: `Timed out waiting for Rust tool '${tool}'.` },
			});
		}, TOOL_REQUEST_TIMEOUT_MS);

		pendingToolRequests.set(reqId, (res) => {
			clearTimeout(timer);
			resolve(res);
		});

		const envelope = {
			protocol: ROO_RUNTIME_PROTOCOL,
			version: ROO_RUNTIME_PROTOCOL_VERSION,
			id: reqId,
			msgType: "tool.request",
			correlationId: null,
			payload: {
				tool,
				args,
				approved: Boolean(meta.approved),
				sessionId: meta.sessionId ?? sessionId,
				workspaceGeneration:
					typeof meta.workspaceGeneration === "number"
						? meta.workspaceGeneration
						: activeWorkspaceGeneration,
			},
		};
		outboundSeq += 1;
		process.stdout.write(`${JSON.stringify(envelope)}\n`);
	});
}

const kairoTools = createKairoToolAdapter({
	requestTool: requestToolFromSupervisor,
	getSessionId: () => sessionId,
	getWorkspaceGeneration: () => activeWorkspaceGeneration,
});
globalThis.__kairoTools = kairoTools;

let lastCapabilitiesJson = null;

function emitCapabilities(force = false) {
	const capabilities = getCapabilities();
	const snapshotKey = JSON.stringify({ capabilities, error: lastHostError });
	if (!force && snapshotKey === lastCapabilitiesJson) {
		return;
	}
	lastCapabilitiesJson = snapshotKey;
	writeProtocol("runtime.capabilities", {
		sessionId,
		capabilities,
		error: lastHostError,
	});
}

function resolveValidatedStorageDir(rawStorageDir) {
	if (rawStorageDir === undefined || rawStorageDir === null) {
		return null;
	}
	if (typeof rawStorageDir !== "string" || rawStorageDir.trim().length === 0) {
		const err = new Error("STORAGE_DIR_INVALID: storageDir must be a non-empty absolute path.");
		err.code = "STORAGE_DIR_INVALID";
		throw err;
	}
	const trimmed = rawStorageDir.trim();
	if (!path.isAbsolute(trimmed)) {
		const err = new Error(`STORAGE_DIR_INVALID: storageDir must be absolute (received "${trimmed}").`);
		err.code = "STORAGE_DIR_INVALID";
		throw err;
	}
	const resolved = path.resolve(trimmed);
	try {
		fs.mkdirSync(resolved, { recursive: true });
		const probe = path.join(resolved, `.kairo-write-probe-${process.pid}-${Date.now()}`);
		fs.writeFileSync(probe, "", "utf8");
		fs.unlinkSync(probe);
	} catch (cause) {
		const err = new Error(
			`STORAGE_DIR_UNWRITABLE: Storage directory "${resolved}" is not writable (${cause instanceof Error ? cause.message : String(cause)}).`,
		);
		err.code = "STORAGE_DIR_UNWRITABLE";
		throw err;
	}
	return resolved;
}

async function initializeExtensionHost() {
	if (extensionHost?.isAgentHostReady) return;

	const host = new KairoRooExtensionHost({
		sessionId,
		workspacePath: activeWorkspace,
		storageDir: activeStorageDir,
		requestSecret: requestSecretFromSupervisor,
		kairoTools,
		onExtensionMessage: (message, emittedSessionId) => {
			// Guard against stale messages from a disposed session.
			if (isShuttingDown || emittedSessionId !== sessionId) return;
			writeProtocol("event.forward", { ...message, __kairoSessionId: emittedSessionId });
			emitCapabilities();
		},
		onDiagnostic: (msg) => writeDiagnostic(msg),
	});

	try {
		await host.activate();
		extensionHost = host;
		lastHostError = null;
	} catch (err) {
		await host.dispose().catch(() => {});
		extensionHost = null;
		lastHostError = {
			code: err?.code || "EXTENSION_HOST_INIT_FAILED",
			message: err instanceof Error ? err.message : String(err),
		};
		writeDiagnostic(`Extension host not activated: ${lastHostError.message}`);
	}
}

async function handleMessage(rawLine) {
	const byteLength = Buffer.byteLength(rawLine, "utf8");
	if (byteLength === 0) return;

	if (byteLength > MAX_PROTOCOL_LINE_BYTES) {
		writeProtocol("event.error", {
			code: "OVERSIZED_MESSAGE",
			message: `Protocol line exceeded ${MAX_PROTOCOL_LINE_BYTES} bytes.`,
		});
		return;
	}

	let msg;
	try {
		msg = JSON.parse(rawLine);
	} catch {
		writeProtocol("event.error", {
			code: "INVALID_JSON",
			message: "Failed to parse JSON-Lines protocol message.",
		});
		return;
	}

	if (!isRecord(msg) || msg.protocol !== ROO_RUNTIME_PROTOCOL) {
		writeProtocol("event.error", {
			code: "INVALID_PROTOCOL",
			message: `Expected protocol "${ROO_RUNTIME_PROTOCOL}".`,
		});
		return;
	}

	if (msg.version !== ROO_RUNTIME_PROTOCOL_VERSION) {
		writeProtocol(
			"event.error",
			{
				code: "PROTOCOL_VERSION_MISMATCH",
				message: `Expected protocol version ${ROO_RUNTIME_PROTOCOL_VERSION}, received ${String(msg.version)}.`,
			},
			typeof msg.id === "string" ? msg.id : null,
		);
		return;
	}

	const correlationId = typeof msg.id === "string" ? msg.id : null;
	const msgType = typeof msg.msgType === "string" ? msg.msgType : "";
	const payload = isRecord(msg.payload) ? msg.payload : {};

	// Route correlated responses to pending secret-store or tool requests first.
	if (msgType === "secret.response" && typeof msg.correlationId === "string") {
		const resolver = pendingSecretRequests.get(msg.correlationId);
		if (resolver) {
			pendingSecretRequests.delete(msg.correlationId);
			resolver(payload);
		}
		return;
	}

	if (msgType === "tool.response" && typeof msg.correlationId === "string") {
		const resolver = pendingToolRequests.get(msg.correlationId);
		if (resolver) {
			pendingToolRequests.delete(msg.correlationId);
			resolver(payload);
		}
		return;
	}

	switch (msgType) {
		case "runtime.hello": {
			// Apply initial workspace & persistent storageDir BEFORE activating the
			// Roo extension bundle so workspaceFolders/name/state are accurate on boot.
			if (Object.prototype.hasOwnProperty.call(payload, "workspacePath")) {
				const wsPath =
					typeof payload.workspacePath === "string" && payload.workspacePath.trim().length > 0
						? payload.workspacePath.trim()
						: null;
				activeWorkspace = wsPath;
			}
			if (typeof payload.workspaceGeneration === "number") {
				activeWorkspaceGeneration = payload.workspaceGeneration;
			}
			if (payload.storageDir !== undefined) {
				try {
					activeStorageDir = resolveValidatedStorageDir(payload.storageDir);
				} catch (err) {
					lastHostError = {
						code: err?.code || "STORAGE_DIR_UNWRITABLE",
						message: err instanceof Error ? err.message : String(err),
					};
					writeDiagnostic(lastHostError.message);
					writeProtocol(
						"runtime.ready",
						{
							sessionId,
							runtimeVersion: RUNTIME_VERSION,
							protocolVersion: ROO_RUNTIME_PROTOCOL_VERSION,
							nodeVersion: process.version,
							workspacePath: activeWorkspace,
							workspaceGeneration: activeWorkspaceGeneration,
							storageDir: activeStorageDir,
							capabilities: getCapabilities(),
							extensionHostError: lastHostError,
						},
						correlationId,
					);
					emitCapabilities();
					return;
				}
			}

			await initializeExtensionHost();
			const capabilities = getCapabilities();
			writeProtocol(
				"runtime.ready",
				{
					sessionId,
					runtimeVersion: RUNTIME_VERSION,
					protocolVersion: ROO_RUNTIME_PROTOCOL_VERSION,
					nodeVersion: process.version,
					workspacePath: activeWorkspace,
					workspaceGeneration: activeWorkspaceGeneration,
					storageDir: activeStorageDir,
					capabilities,
					extensionHostError: lastHostError,
				},
				correlationId,
			);
			emitCapabilities(true);
			return;
		}

		case "health.ping": {
			writeProtocol(
				"health.pong",
				{
					sessionId,
					timestamp: Date.now(),
					activeWorkspace,
					capabilities: getCapabilities(),
				},
				correlationId,
			);
			return;
		}

		case "provider.validate": {
			const provider = typeof payload.provider === "string" ? payload.provider : "";
			const baseUrl = typeof payload.baseUrl === "string" ? payload.baseUrl : null;
			if (!extensionHost) {
				writeProtocol(
					"provider.validation_result",
					{
						reachable: false,
						provider,
						error: lastHostError?.message || "Kairo AI extension host is not activated.",
					},
					correlationId,
				);
				return;
			}
			const result = await extensionHost.validateLocalProvider(provider, baseUrl);
			writeProtocol("provider.validation_result", result, correlationId);
			emitCapabilities();
			return;
		}

		case "workspace.initialize":
		case "workspace.updated": {
			const wsPath =
				typeof payload.path === "string" && payload.path.trim().length > 0
					? payload.path.trim()
					: null;
			activeWorkspace = wsPath;
			activeWorkspaceGeneration = typeof payload.generation === "number" ? payload.generation : 0;
			extensionHost?.setWorkspace(wsPath);
			writeProtocol(
				"workspace.ready",
				{
					path: activeWorkspace,
					generation: activeWorkspaceGeneration,
				},
				correlationId,
			);
			return;
		}

		case "message.send": {
			const rooMessage = payload.message;
			if (!isRecord(rooMessage) || typeof rooMessage.type !== "string" || rooMessage.type.length === 0) {
				writeProtocol(
					"message.error",
					{
						code: "INVALID_MESSAGE",
						message: "Expected a Kairo AI WebviewMessage object with a non-empty string type.",
					},
					correlationId,
				);
				return;
			}

			// If real Roo extension host is activated, dispatch directly to it.
			if (extensionHost?.isAgentHostReady) {
				try {
					extensionHost.sendToExtension(rooMessage);
					writeProtocol(
						"message.accepted",
						{
							rooType: rooMessage.type,
							handled: true,
							agentReady: extensionHost.isAgentExecutionReady,
							providerReady: extensionHost.isProviderReady,
						},
						correlationId,
					);
				} catch (err) {
					writeProtocol(
						"message.error",
						{
							code: err?.code || "EXTENSION_DISPATCH_ERROR",
							rooType: rooMessage.type,
							message: err instanceof Error ? err.message : String(err),
						},
						correlationId,
					);
				}
				return;
			}

			// Honest lifecycle acknowledgement for non-execution handshake messages.
			if (rooMessage.type === "webviewDidLaunch" || rooMessage.type === "didShowAnnouncement") {
				writeProtocol(
					"message.accepted",
					{
						rooType: rooMessage.type,
						handled: true,
						agentReady: false,
						providerReady: false,
					},
					correlationId,
				);
				return;
			}

			// Truthful error when the compiled Roo extension bundle is absent or failed to activate.
			writeProtocol(
				"message.error",
				{
					code: lastHostError?.code || "CAPABILITY_UNAVAILABLE",
					rooType: rooMessage.type,
					message:
						lastHostError?.message ||
						"Kairo AI extension host is not initialized.",
				},
				correlationId,
			);
			return;
		}

		case "operation.cancel": {
			const opId = typeof payload.operationId === "string" ? payload.operationId : null;
			if (extensionHost?.isAgentExecutionReady) {
				try {
					extensionHost.sendToExtension({ type: "cancelTask" });
					writeProtocol(
						"operation.cancelled",
						{
							operationId: opId,
							reason: "Dispatched cancelTask to Kairo AI extension host.",
						},
						correlationId,
					);
				} catch (err) {
					writeProtocol(
						"event.error",
						{
							code: "CANCEL_FAILED",
							message: err instanceof Error ? err.message : String(err),
						},
						correlationId,
					);
				}
				return;
			}
			writeProtocol(
				"operation.cancelled",
				{
					operationId: opId,
					reason: "No active Kairo AI agent task running.",
				},
				correlationId,
			);
			return;
		}

		case "runtime.shutdown": {
			if (isShuttingDown) return;
			isShuttingDown = true;
			failAllPendingRequests("RUNTIME_SHUTTING_DOWN", "Runtime host is shutting down.");
			if (extensionHost) {
				await extensionHost.dispose().catch(() => {});
				extensionHost = null;
			}
			writeProtocol("runtime.shutdown_ack", { status: "stopping", sessionId }, correlationId);
			setImmediate(() => process.exit(0));
			return;
		}

		default: {
			writeProtocol(
				"event.error",
				{
					code: "UNKNOWN_MESSAGE_TYPE",
					message: `Unsupported protocol message type: "${msgType}".`,
				},
				correlationId,
			);
		}
	}
}

// Bounded stdin JSON-Lines reader: never allocates beyond MAX_PROTOCOL_LINE_BYTES
// and cleanly recovers newline framing after an oversized line.
let lineChunks = [];
let bufferedBytes = 0;
let discardingOversized = false;
let oversizedTotalBytes = 0;

function dispatchLineBuffer(buf) {
	if (buf.length === 0) return;
	let text;
	try {
		text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
	} catch {
		writeProtocol("event.error", {
			code: "INVALID_UTF8",
			message: "Failed to decode UTF-8 JSON-Lines protocol message.",
		});
		return;
	}
	if (text.endsWith("\r")) {
		text = text.slice(0, -1);
	}
	void handleMessage(text).catch((err) => {
		writeDiagnostic(err instanceof Error ? err.message : String(err));
	});
}

function handleStdinChunk(chunk) {
	let offset = 0;
	while (offset < chunk.length) {
		const nlIndex = chunk.indexOf(0x0a, offset);
		if (nlIndex === -1) {
			const remaining = chunk.subarray(offset);
			if (discardingOversized) {
				oversizedTotalBytes += remaining.length;
			} else if (bufferedBytes + remaining.length > MAX_PROTOCOL_LINE_BYTES) {
				discardingOversized = true;
				oversizedTotalBytes = bufferedBytes + remaining.length;
				lineChunks = [];
				bufferedBytes = 0;
			} else {
				lineChunks.push(remaining);
				bufferedBytes += remaining.length;
			}
			return;
		}

		const segment = chunk.subarray(offset, nlIndex);
		offset = nlIndex + 1;

		if (discardingOversized) {
			oversizedTotalBytes += segment.length;
			writeProtocol("event.error", {
				code: "OVERSIZED_MESSAGE",
				message: `Protocol line exceeded ${MAX_PROTOCOL_LINE_BYTES} bytes (${oversizedTotalBytes} bytes received).`,
			});
			discardingOversized = false;
			oversizedTotalBytes = 0;
			continue;
		}

		// Strip trailing CR when checking the byte cap so CRLF lines at the exact cap pass.
		const effectiveLen =
			segment.length > 0 && segment[segment.length - 1] === 0x0d
				? segment.length - 1
				: segment.length;
		if (bufferedBytes + effectiveLen > MAX_PROTOCOL_LINE_BYTES) {
			const total = bufferedBytes + effectiveLen;
			lineChunks = [];
			bufferedBytes = 0;
			writeProtocol("event.error", {
				code: "OVERSIZED_MESSAGE",
				message: `Protocol line exceeded ${MAX_PROTOCOL_LINE_BYTES} bytes (${total} bytes received).`,
			});
			continue;
		}

		const fullLine =
			lineChunks.length === 0
				? segment
				: Buffer.concat([...lineChunks, segment], bufferedBytes + segment.length);
		lineChunks = [];
		bufferedBytes = 0;
		dispatchLineBuffer(fullLine);
	}
}

function handleStdinClosed() {
	if (discardingOversized) {
		writeProtocol("event.error", {
			code: "OVERSIZED_MESSAGE",
			message: `Protocol line exceeded ${MAX_PROTOCOL_LINE_BYTES} bytes (${oversizedTotalBytes} bytes received).`,
		});
		discardingOversized = false;
		oversizedTotalBytes = 0;
	} else if (bufferedBytes > 0) {
		const fullLine = Buffer.concat(lineChunks, bufferedBytes);
		lineChunks = [];
		bufferedBytes = 0;
		dispatchLineBuffer(fullLine);
	}

	if (!isShuttingDown) {
		isShuttingDown = true;
		failAllPendingRequests("RUNTIME_STDIN_CLOSED", "Runtime stdin closed.");
		void (extensionHost?.dispose().catch(() => {}) ?? Promise.resolve()).finally(() => {
			writeDiagnostic("stdin closed; exiting.");
			process.exit(0);
		});
	}
}

process.stdin.on("data", (chunk) => {
	handleStdinChunk(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
});

process.stdin.on("end", handleStdinClosed);
process.stdin.on("close", handleStdinClosed);

process.on("SIGTERM", () => {
	isShuttingDown = true;
	failAllPendingRequests("RUNTIME_SHUTTING_DOWN", "Runtime received SIGTERM.");
	void (extensionHost?.dispose().catch(() => {}) ?? Promise.resolve()).finally(() => process.exit(0));
});

process.on("SIGINT", () => {
	isShuttingDown = true;
	failAllPendingRequests("RUNTIME_SHUTTING_DOWN", "Runtime received SIGINT.");
	void (extensionHost?.dispose().catch(() => {}) ?? Promise.resolve()).finally(() => process.exit(0));
});

// Prevent non-fatal async rejections or uncaught errors inside the upstream
// Roo bundle from abruptly terminating the sidecar process.
process.on("unhandledRejection", (reason) => {
	const message = reason instanceof Error ? reason.message : String(reason);
	writeDiagnostic(`Unhandled promise rejection: ${message}`);
	if (!isShuttingDown) {
		writeProtocol("event.error", {
			code: "UNHANDLED_REJECTION",
			message,
		});
	}
});

process.on("uncaughtException", (err) => {
	const message = err instanceof Error ? err.message : String(err);
	writeDiagnostic(`Uncaught exception: ${message}`);
	if (!isShuttingDown) {
		writeProtocol("event.error", {
			code: "UNCAUGHT_EXCEPTION",
			message,
		});
	}
});
