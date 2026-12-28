/**
 * Filesystem tool adapter validating schemas before forwarding to Kairo's
 * Rust WorkspaceGuard + fs_*_impl functions.
 */
import { KairoToolError, assertNonEmptyString, assertSafePathString, isRecord } from "./errors.mjs";

export function validateFilesystemArgs(toolName, args) {
	if (!isRecord(args)) {
		throw new KairoToolError("INVALID_TOOL_ARGS", "Tool args must be an object.");
	}

	switch (toolName) {
		case "fs.read_file":
		case "fs.create_file":
		case "fs.create_directory":
		case "fs.exists":
		case "fs.metadata":
			return { path: assertSafePathString(args, "path") };

		case "fs.write_file": {
			const path = assertSafePathString(args, "path");
			if (typeof args.content !== "string") {
				throw new KairoToolError("INVALID_TOOL_ARGS", "Missing string argument 'content'.");
			}
			return { path, content: args.content };
		}

		case "fs.rename":
			return {
				oldPath: assertSafePathString(args, "oldPath"),
				newPath: assertSafePathString(args, "newPath"),
			};

		case "fs.copy":
			return {
				srcPath: assertSafePathString(args, "srcPath"),
				destPath: assertSafePathString(args, "destPath"),
				overwrite: Boolean(args.overwrite),
			};

		case "fs.delete":
			return {
				path: assertSafePathString(args, "path"),
				isDir: Boolean(args.isDir),
			};

		case "fs.read_directory": {
			const out = {};
			if (args.path !== undefined) {
				out.path = assertSafePathString(args, "path");
			}
			if (args.showHidden !== undefined) {
				out.showHidden = Boolean(args.showHidden);
			}
			return out;
		}

		case "fs.list_files": {
			const out = {};
			if (args.rootPath !== undefined) {
				out.rootPath = assertSafePathString(args, "rootPath");
			}
			if (typeof args.maxFiles === "number" && Number.isFinite(args.maxFiles)) {
				out.maxFiles = Math.max(1, Math.min(5000, Math.floor(args.maxFiles)));
			}
			return out;
		}

		case "fs.search": {
			const query = assertNonEmptyString(args, "query");
			const out = { query };
			if (args.rootPath !== undefined) {
				out.rootPath = assertSafePathString(args, "rootPath");
			}
			if (args.caseSensitive !== undefined) out.caseSensitive = Boolean(args.caseSensitive);
			if (args.wholeWord !== undefined) out.wholeWord = Boolean(args.wholeWord);
			if (args.isRegex !== undefined) out.isRegex = Boolean(args.isRegex);
			if (Array.isArray(args.includePatterns)) out.includePatterns = args.includePatterns.map(String);
			if (Array.isArray(args.excludePatterns)) out.excludePatterns = args.excludePatterns.map(String);
			if (typeof args.maxResults === "number" && Number.isFinite(args.maxResults)) {
				out.maxResults = Math.max(1, Math.min(500, Math.floor(args.maxResults)));
			}
			return out;
		}

		default:
			throw new KairoToolError("UNSUPPORTED_TOOL", `Unsupported filesystem tool '${toolName}'.`);
	}
}

export function createFilesystemTools(invokeTool) {
	return {
		readFile: (path, meta) => invokeTool("fs.read_file", { path }, meta),
		writeFile: (path, content, meta) => invokeTool("fs.write_file", { path, content }, meta),
		createFile: (path, meta) => invokeTool("fs.create_file", { path }, meta),
		createDirectory: (path, meta) => invokeTool("fs.create_directory", { path }, meta),
		rename: (oldPath, newPath, meta) => invokeTool("fs.rename", { oldPath, newPath }, meta),
		copy: (srcPath, destPath, options = {}, meta) =>
			invokeTool("fs.copy", { srcPath, destPath, overwrite: Boolean(options?.overwrite) }, meta),
		delete: (path, isDir = false, meta) => invokeTool("fs.delete", { path, isDir }, meta),
		readDirectory: (path, showHidden, meta) =>
			invokeTool("fs.read_directory", { ...(path ? { path } : {}), ...(showHidden !== undefined ? { showHidden } : {}) }, meta),
		listFiles: (rootPath, maxFiles, meta) =>
			invokeTool("fs.list_files", { ...(rootPath ? { rootPath } : {}), ...(maxFiles !== undefined ? { maxFiles } : {}) }, meta),
		search: (query, options = {}, meta) => invokeTool("fs.search", { query, ...options }, meta),
		exists: (path, meta) => invokeTool("fs.exists", { path }, meta),
		metadata: (path, meta) => invokeTool("fs.metadata", { path }, meta),
	};
}
