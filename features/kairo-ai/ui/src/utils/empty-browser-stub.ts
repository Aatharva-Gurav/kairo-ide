/**
 * Browser-safe empty stub for dead extension-host imports in shared/*.ts
 * that are never executed in the isolated frontend UI.
 * License: Apache-2.0
 */
export async function addCustomInstructions(
	_modeCustomInstructions?: string,
	_globalCustomInstructions?: string,
	_cwd?: string,
	_mode?: string,
	_options?: { language?: string },
): Promise<string> {
	return ""
}

export default {}
