/**
 * Unified Kairo IDE native tool adapter for the Roo runtime host.
 * Validates schemas, session IDs, workspace generation, and explicit approval
 * before forwarding to Kairo's authoritative Rust supervisor.
 */
import { KairoToolError } from "./errors.mjs";
import { enforceToolPermissions } from "./permissions.mjs";
import { createWorkspaceTools } from "./workspace.mjs";
import { createFilesystemTools, validateFilesystemArgs } from "./filesystem.mjs";
import { createEditorTools, validateEditorArgs } from "./editor.mjs";
import { createTerminalTools, validateTerminalArgs } from "./terminal.mjs";

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export function validateExternalUrl(rawUrl) {
	if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
		throw new KairoToolError("INVALID_URL", "URL must be a non-empty string.");
	}
	if (/[\u0000-\u001f\u007f]/.test(rawUrl)) {
		throw new KairoToolError("INVALID_URL", "URL must not contain control characters.");
	}
	let parsed;
	try {
		parsed = new URL(rawUrl.trim());
	} catch {
		throw new KairoToolError("INVALID_URL", `Malformed URL '${rawUrl}'.`);
	}
	if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
		throw new KairoToolError("UNSUPPORTED_URL_SCHEME", `URL scheme '${parsed.protocol}' is not allowed.`);
	}
	return parsed.toString();
}

function validateEnvOrUiArgs(toolName, args) {
	const safeArgs = args && typeof args === "object" && !Array.isArray(args) ? args : {};
	switch (toolName) {
		case "env.open_external":
			return { url: validateExternalUrl(safeArgs.url) };
		case "env.clipboard_read":
			return {};
		case "env.clipboard_write":
			if (typeof safeArgs.text !== "string") {
				throw new KairoToolError("INVALID_TOOL_ARGS", "env.clipboard_write requires string 'text'.");
			}
			return { text: safeArgs.text };
		case "ui.show_message":
			return {
				level: ["info", "warning", "error"].includes(safeArgs.level) ? safeArgs.level : "info",
				message: String(safeArgs.message ?? ""),
				modal: Boolean(safeArgs.modal),
				detail: typeof safeArgs.detail === "string" ? safeArgs.detail : undefined,
				items: Array.isArray(safeArgs.items) ? safeArgs.items.map(String) : [],
			};
		case "ui.show_input_box":
			return {
				title: typeof safeArgs.title === "string" ? safeArgs.title : undefined,
				prompt: typeof safeArgs.prompt === "string" ? safeArgs.prompt : undefined,
				placeHolder: typeof safeArgs.placeHolder === "string" ? safeArgs.placeHolder : undefined,
				value: typeof safeArgs.value === "string" ? safeArgs.value : "",
				password: Boolean(safeArgs.password),
			};
		case "ui.show_quick_pick":
			return {
				title: typeof safeArgs.title === "string" ? safeArgs.title : undefined,
				placeHolder: typeof safeArgs.placeHolder === "string" ? safeArgs.placeHolder : undefined,
				canPickMany: Boolean(safeArgs.canPickMany),
				items: Array.isArray(safeArgs.items) ? safeArgs.items : [],
			};
		case "ui.show_open_dialog":
		case "ui.show_save_dialog":
			return { ...safeArgs };
		default:
			throw new KairoToolError("UNSUPPORTED_TOOL", `Unsupported tool '${toolName}'.`);
	}
}

function validateArgsForTool(toolName, args) {
	if (toolName === "workspace.info") return {};
	if (toolName.startsWith("fs.")) return validateFilesystemArgs(toolName, args);
	if (toolName.startsWith("editor.")) return validateEditorArgs(toolName, args);
	if (toolName.startsWith("terminal.")) return validateTerminalArgs(toolName, args);
	if (toolName.startsWith("env.") || toolName.startsWith("ui.")) return validateEnvOrUiArgs(toolName, args);
	throw new KairoToolError("UNSUPPORTED_TOOL", `Unsupported tool '${toolName}'.`);
}

export function createKairoToolAdapter({
	requestTool,
	getSessionId,
	getWorkspaceGeneration,
}) {
	async function invokeTool(toolName, args = {}, meta = {}) {
		const expectedSessionId = getSessionId?.() ?? null;
		const expectedWorkspaceGeneration = getWorkspaceGeneration?.() ?? null;

		enforceToolPermissions({
			toolName,
			approved: Boolean(meta.approved),
			sessionId: meta.sessionId ?? expectedSessionId,
			expectedSessionId,
			workspaceGeneration: meta.workspaceGeneration ?? expectedWorkspaceGeneration,
			expectedWorkspaceGeneration,
		});

		const validatedArgs = validateArgsForTool(toolName, args);

		const response = await requestTool(toolName, validatedArgs, {
			approved: Boolean(meta.approved),
			sessionId: expectedSessionId,
			workspaceGeneration: expectedWorkspaceGeneration,
		});

		if (!response || !response.ok) {
			const code = response?.error?.code || "TOOL_EXECUTION_FAILED";
			const message = response?.error?.message || `Tool '${toolName}' failed.`;
			throw new KairoToolError(code, message);
		}

		return response.result;
	}

	return {
		invokeTool,
		workspace: createWorkspaceTools(invokeTool),
		fs: createFilesystemTools(invokeTool),
		editor: createEditorTools(invokeTool),
		terminal: createTerminalTools(invokeTool),
		env: {
			openExternal: (url, meta) => invokeTool("env.open_external", { url }, meta),
			clipboardRead: (meta) => invokeTool("env.clipboard_read", {}, meta),
			clipboardWrite: (text, meta) => invokeTool("env.clipboard_write", { text }, meta),
		},
		ui: {
			showMessage: (payload, meta) => invokeTool("ui.show_message", payload, meta),
			showInputBox: (options, meta) => invokeTool("ui.show_input_box", options, meta),
			showQuickPick: (options, meta) => invokeTool("ui.show_quick_pick", options, meta),
			showOpenDialog: (options, meta) => invokeTool("ui.show_open_dialog", options, meta),
			showSaveDialog: (options, meta) => invokeTool("ui.show_save_dialog", options, meta),
		},
	};
}

export { KairoToolError } from "./errors.mjs";
export { TOOL_CATEGORIES, requiresApproval } from "./permissions.mjs";
