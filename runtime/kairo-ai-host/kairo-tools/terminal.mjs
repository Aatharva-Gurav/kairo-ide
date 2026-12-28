/**
 * Terminal tool adapter validating arguments before forwarding to Kairo's
 * Rust TerminalManager (portable-pty).
 */
import { KairoToolError, assertNonEmptyString, assertSafePathString, isRecord } from "./errors.mjs";

const MAX_TERMINAL_WRITE_BYTES = 65_536;

export function validateTerminalArgs(toolName, args) {
	if (!isRecord(args)) {
		throw new KairoToolError("INVALID_TOOL_ARGS", "Terminal tool args must be an object.");
	}

	switch (toolName) {
		case "terminal.list_sessions":
			return {};

		case "terminal.read_output": {
			const sessionId = assertNonEmptyString(args, "sessionId");
			const out = { sessionId };
			if (typeof args.maxBytes === "number" && Number.isFinite(args.maxBytes)) {
				out.maxBytes = Math.max(1, Math.min(262_144, Math.floor(args.maxBytes)));
			}
			return out;
		}

		case "terminal.create": {
			const out = {};
			if (args.shellId !== undefined) out.shellId = assertNonEmptyString(args, "shellId");
			if (args.executable !== undefined) out.executable = assertNonEmptyString(args, "executable");
			if (args.args !== undefined) {
				if (!Array.isArray(args.args) || args.args.some((a) => typeof a !== "string")) {
					throw new KairoToolError("INVALID_TOOL_ARGS", "terminal.create 'args' must be an array of strings.");
				}
				out.args = args.args;
			}
			if (args.cwd !== undefined) out.cwd = assertSafePathString(args, "cwd");
			if (typeof args.cols === "number" && Number.isFinite(args.cols)) out.cols = Math.max(10, Math.floor(args.cols));
			if (typeof args.rows === "number" && Number.isFinite(args.rows)) out.rows = Math.max(5, Math.floor(args.rows));
			return out;
		}

		case "terminal.write": {
			const sessionId = assertNonEmptyString(args, "sessionId");
			if (typeof args.data !== "string") {
				throw new KairoToolError("INVALID_TOOL_ARGS", "Missing string argument 'data'.");
			}
			if (Buffer.byteLength(args.data, "utf8") > MAX_TERMINAL_WRITE_BYTES) {
				throw new KairoToolError("INVALID_TOOL_ARGS", `terminal.write exceeds ${MAX_TERMINAL_WRITE_BYTES} bytes.`);
			}
			return { sessionId, data: args.data };
		}

		case "terminal.kill":
			return { sessionId: assertNonEmptyString(args, "sessionId") };

		default:
			throw new KairoToolError("UNSUPPORTED_TOOL", `Unsupported terminal tool '${toolName}'.`);
	}
}

export function createTerminalTools(invokeTool) {
	return {
		listSessions: (meta) => invokeTool("terminal.list_sessions", {}, meta),
		readOutput: (sessionId, maxBytes, meta) =>
			invokeTool("terminal.read_output", { sessionId, ...(maxBytes !== undefined ? { maxBytes } : {}) }, meta),
		create: (options = {}, meta) => invokeTool("terminal.create", options, meta),
		write: (sessionId, data, meta) => invokeTool("terminal.write", { sessionId, data }, meta),
		kill: (sessionId, meta) => invokeTool("terminal.kill", { sessionId }, meta),
	};
}
