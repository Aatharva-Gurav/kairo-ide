/**
 * Editor tool adapter validating arguments before forwarding via Rust to
 * Kairo's frontend Monaco editor bridge (features/kairo-ai/services/kairo-ai-editor-bridge.ts).
 */
import { KairoToolError, assertSafePathString, isRecord } from "./errors.mjs";

export function validateEditorArgs(toolName, args) {
	if (!isRecord(args)) {
		throw new KairoToolError("INVALID_TOOL_ARGS", "Editor tool args must be an object.");
	}

	switch (toolName) {
		case "editor.get_active":
			return {};

		case "editor.open_file":
			return { path: assertSafePathString(args, "path") };

		case "editor.update_content": {
			const path = assertSafePathString(args, "path");
			if (typeof args.content !== "string") {
				throw new KairoToolError("INVALID_TOOL_ARGS", "Missing string argument 'content'.");
			}
			return {
				path,
				content: args.content,
				allowOverwriteDirty: Boolean(args.allowOverwriteDirty),
			};
		}

		case "editor.save_document":
			return args.path !== undefined ? { path: assertSafePathString(args, "path") } : {};

		default:
			throw new KairoToolError("UNSUPPORTED_TOOL", `Unsupported editor tool '${toolName}'.`);
	}
}

export function createEditorTools(invokeTool) {
	return {
		getActive: (meta) => invokeTool("editor.get_active", {}, meta),
		openFile: (path, meta) => invokeTool("editor.open_file", { path }, meta),
		updateContent: (path, content, allowOverwriteDirty = false, meta) =>
			invokeTool("editor.update_content", { path, content, allowOverwriteDirty }, meta),
		saveDocument: (path, meta) => invokeTool("editor.save_document", path ? { path } : {}, meta),
	};
}
