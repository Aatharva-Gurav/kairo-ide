/**
 * Permission classification and context validation for Kairo native tools.
 * Rust remains the final security authority regardless of frontend approval.
 */
import { KairoToolError } from "./errors.mjs";

export const TOOL_CATEGORIES = Object.freeze({
	"workspace.info": "read",
	"fs.read_file": "read",
	"fs.read_directory": "read",
	"fs.list_files": "read",
	"fs.search": "read",
	"fs.exists": "read",
	"fs.metadata": "read",
	"fs.write_file": "write",
	"fs.create_file": "write",
	"fs.create_directory": "write",
	"fs.rename": "write",
	"fs.copy": "write",
	"fs.delete": "destructive",
	"editor.get_active": "editor",
	"editor.open_file": "editor",
	"editor.update_content": "editor",
	"editor.save_document": "editor",
	"terminal.list_sessions": "read",
	"terminal.read_output": "read",
	"terminal.create": "terminal",
	"terminal.write": "terminal",
	"terminal.kill": "terminal",
	"env.open_external": "env",
	"env.clipboard_read": "env",
	"env.clipboard_write": "env",
	"ui.show_message": "ui",
	"ui.show_input_box": "ui",
	"ui.show_quick_pick": "ui",
	"ui.show_open_dialog": "ui",
	"ui.show_save_dialog": "ui",
});

export function getToolCategory(toolName) {
	return TOOL_CATEGORIES[toolName] ?? null;
}

export function requiresApproval(toolName) {
	return toolName === "fs.delete" || toolName === "terminal.create" || toolName === "terminal.write";
}

export function enforceToolPermissions({
	toolName,
	approved,
	sessionId,
	expectedSessionId,
	workspaceGeneration,
	expectedWorkspaceGeneration,
}) {
	if (!getToolCategory(toolName)) {
		throw new KairoToolError("UNSUPPORTED_TOOL", `Unsupported tool '${toolName}'.`);
	}

	if (expectedSessionId && sessionId && sessionId !== expectedSessionId) {
		throw new KairoToolError("STALE_SESSION", "Tool request originated from an obsolete runtime session.");
	}

	if (
		typeof expectedWorkspaceGeneration === "number" &&
		typeof workspaceGeneration === "number" &&
		workspaceGeneration !== expectedWorkspaceGeneration
	) {
		throw new KairoToolError("STALE_WORKSPACE", "Active workspace changed before tool execution.");
	}

	if (requiresApproval(toolName) && approved !== true) {
		throw new KairoToolError("APPROVAL_REQUIRED", `Tool '${toolName}' requires explicit user approval.`);
	}
}
