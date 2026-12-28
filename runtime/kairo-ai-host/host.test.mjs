import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOST_SCRIPT = path.join(__dirname, "host.mjs");

function startHost() {
	const child = spawn(process.execPath, [HOST_SCRIPT], {
		stdio: ["pipe", "pipe", "pipe"],
		env: {
			...process.env,
			// Keep protocol-host unit tests isolated from the 14.8 MB real bundle
			// (which is verified independently in real-bundle.test.mjs).
			ROO_EXTENSION_PATH: path.join(__dirname, "__nonexistent_protocol_test_bundle__.js"),
		},
	});
	const rl = readline.createInterface({ input: child.stdout });
	const queue = [];
	const waiters = [];

	rl.on("line", (line) => {
		const parsed = JSON.parse(line);
		if (waiters.length > 0) {
			waiters.shift()(parsed);
		} else {
			queue.push(parsed);
		}
	});

	const nextMessage = (timeoutMs = 3000) =>
		new Promise((resolve, reject) => {
			if (queue.length > 0) {
				resolve(queue.shift());
				return;
			}
			const timer = setTimeout(() => {
				reject(new Error(`Timed out after ${timeoutMs}ms waiting for host message`));
			}, timeoutMs);
			waiters.push((msg) => {
				clearTimeout(timer);
				resolve(msg);
			});
		});

	const send = (msgType, payload = {}, id = `req-${Date.now()}-${Math.random()}`, version = 1) => {
		const line = JSON.stringify({
			protocol: "kairo-ai-runtime",
			version,
			id,
			msgType,
			correlationId: null,
			payload,
		});
		child.stdin.write(`${line}\n`);
		return id;
	};

	const close = () =>
		new Promise((resolve) => {
			child.once("exit", (code) => resolve(code));
			send("runtime.shutdown");
		});

	return { child, send, nextMessage, close };
}

describe("kairo-ai-host JSON-Lines protocol", () => {
	it("completes handshake and reports agentExecution: false truthfully", async () => {
		const host = startHost();
		const id = host.send("runtime.hello");

		const ready = await host.nextMessage();
		assert.equal(ready.msgType, "runtime.ready");
		assert.equal(ready.correlationId, id);
		assert.equal(ready.payload.capabilities.protocolHost, true);
		assert.equal(ready.payload.capabilities.agentExecution, false);

		const caps = await host.nextMessage();
		assert.equal(caps.msgType, "runtime.capabilities");
		assert.equal(caps.payload.capabilities.agentExecution, false);

		const exitCode = await host.close();
		assert.equal(exitCode, 0);
	});

	it("handles workspace sync, ping/pong, cancellation, and CAPABILITY_UNAVAILABLE", async () => {
		const host = startHost();

		const wsId = host.send("workspace.initialize", { path: "C:/projects/demo", generation: 2 });
		const wsReady = await host.nextMessage();
		assert.equal(wsReady.msgType, "workspace.ready");
		assert.equal(wsReady.correlationId, wsId);
		assert.equal(wsReady.payload.path, "C:/projects/demo");

		const pingId = host.send("health.ping");
		const pong = await host.nextMessage();
		assert.equal(pong.msgType, "health.pong");
		assert.equal(pong.correlationId, pingId);
		assert.equal(pong.payload.activeWorkspace, "C:/projects/demo");

		const launchId = host.send("message.send", { message: { type: "webviewDidLaunch" } });
		const accepted = await host.nextMessage();
		assert.equal(accepted.msgType, "message.accepted");
		assert.equal(accepted.correlationId, launchId);
		assert.equal(accepted.payload.agentReady, false);

		const taskId = host.send("message.send", { message: { type: "newTask", text: "hi" } });
		const err = await host.nextMessage();
		assert.equal(err.msgType, "message.error");
		assert.equal(err.correlationId, taskId);
		assert.ok(
			err.payload.code === "MISSING_EXTENSION_BUNDLE" || err.payload.code === "CAPABILITY_UNAVAILABLE",
			`Unexpected error code: ${err.payload.code}`,
		);

		const cancelId = host.send("operation.cancel", { operationId: "op-1" });
		const cancelled = await host.nextMessage();
		assert.equal(cancelled.msgType, "operation.cancelled");
		assert.equal(cancelled.correlationId, cancelId);

		await host.close();
	});

	it("rejects malformed JSON, version mismatch, and unknown message types", async () => {
		const host = startHost();

		host.child.stdin.write("not-json\n");
		const badJson = await host.nextMessage();
		assert.equal(badJson.msgType, "event.error");
		assert.equal(badJson.payload.code, "INVALID_JSON");

		host.send("runtime.hello", {}, "bad-ver", 99);
		const badVer = await host.nextMessage();
		assert.equal(badVer.msgType, "event.error");
		assert.equal(badVer.payload.code, "PROTOCOL_VERSION_MISMATCH");

		host.send("does.not.exist", {}, "unk-1");
		const unk = await host.nextMessage();
		assert.equal(unk.msgType, "event.error");
		assert.equal(unk.payload.code, "UNKNOWN_MESSAGE_TYPE");

		const exitCode = await host.close();
		assert.equal(exitCode, 0);
	});

	it("accepts payloads larger than 1 MiB and recovers cleanly from oversized (>32 MiB) and invalid UTF-8 lines", async () => {
		const host = startHost();

		// 1.5 MiB payload (exceeds old 1 MiB limit, well below 32 MiB limit).
		const bigText = "a".repeat(1_500_000);
		const bigId = host.send("message.send", { message: { type: "newTask", text: bigText } });
		const bigReply = await host.nextMessage(5000);
		assert.equal(bigReply.msgType, "message.error");
		assert.equal(bigReply.correlationId, bigId);
		assert.notEqual(bigReply.payload.code, "OVERSIZED_MESSAGE");

		// Invalid UTF-8 bytes must produce INVALID_UTF8 without desyncing the stream.
		host.child.stdin.write(Buffer.from([0xff, 0xfe, 0x0a]));
		const utf8Err = await host.nextMessage();
		assert.equal(utf8Err.msgType, "event.error");
		assert.equal(utf8Err.payload.code, "INVALID_UTF8");

		// Stream an oversized (>32 MiB) line in 1 MiB chunks without breaking framing.
		const chunk = Buffer.alloc(1024 * 1024, 0x61); // 'a'
		for (let i = 0; i < 33; i += 1) {
			if (!host.child.stdin.write(chunk)) {
				await new Promise((resolve) => host.child.stdin.once("drain", resolve));
			}
		}
		host.child.stdin.write("\n");

		const oversizedErr = await host.nextMessage(10_000);
		assert.equal(oversizedErr.msgType, "event.error");
		assert.equal(oversizedErr.payload.code, "OVERSIZED_MESSAGE");

		// Next valid message must parse normally after overflow recovery.
		const pingId = host.send("health.ping");
		const pong = await host.nextMessage();
		assert.equal(pong.msgType, "health.pong");
		assert.equal(pong.correlationId, pingId);

		const exitCode = await host.close();
		assert.equal(exitCode, 0);
	});

	it("accepts and echoes storageDir and initial workspacePath during runtime.hello, and rejects invalid storageDir", async () => {
		const fs = await import("node:fs");
		const os = await import("node:os");
		const tmpStorage = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-host-storage-"));
		try {
			const host = startHost();
			const id = host.send("runtime.hello", {
				storageDir: tmpStorage,
				workspacePath: "C:/projects/alpha",
				workspaceGeneration: 7,
			});
			const ready = await host.nextMessage();
			assert.equal(ready.msgType, "runtime.ready");
			assert.equal(ready.correlationId, id);
			assert.equal(ready.payload.storageDir, path.resolve(tmpStorage));
			assert.equal(ready.payload.workspacePath, "C:/projects/alpha");
			assert.equal(ready.payload.workspaceGeneration, 7);
			await host.close();

			// Relative storageDir must fail explicitly instead of falling back to os.tmpdir().
			const hostBad = startHost();
			const badId = hostBad.send("runtime.hello", { storageDir: "relative/not-allowed" });
			const badReady = await hostBad.nextMessage();
			assert.equal(badReady.msgType, "runtime.ready");
			assert.equal(badReady.correlationId, badId);
			assert.equal(badReady.payload.extensionHostError?.code, "STORAGE_DIR_INVALID");
			assert.equal(badReady.payload.capabilities.agentHostReady, false);
			await hostBad.close();
		} finally {
			fs.rmSync(tmpStorage, { recursive: true, force: true });
		}
	});
});
