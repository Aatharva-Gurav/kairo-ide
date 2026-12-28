/**
 * Structured tool error codes matching Kairo's Rust supervisor (src-tauri/src/ai_runtime/tools.rs).
 * License: Apache-2.0
 */
export class KairoToolError extends Error {
	constructor(code, message) {
		super(`${code}: ${message}`);
		this.name = "KairoToolError";
		this.code = code;
	}
}

export function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function assertNonEmptyString(args, key) {
	const val = args?.[key];
	if (typeof val !== "string" || val.trim().length === 0) {
		throw new KairoToolError("INVALID_TOOL_ARGS", `Missing or empty string argument '${key}'.`);
	}
	return val;
}

export function assertSafePathString(args, key) {
	const raw = assertNonEmptyString(args, key).trim();
	const segments = raw.split(/[\\/]+/);
	if (segments.includes("..")) {
		throw new KairoToolError("PATH_TRAVERSAL", `Directory traversal ('..') is not permitted in '${raw}'.`);
	}
	return raw;
}
