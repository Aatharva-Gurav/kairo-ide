/**
 * Workspace tool adapter delegating to Rust WorkspaceGuard via protocol.
 */
export function createWorkspaceTools(invokeTool) {
	return {
		info: () => invokeTool("workspace.info", {}),
	};
}
