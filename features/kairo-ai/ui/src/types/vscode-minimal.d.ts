/**
 * Minimal ambient type declaration for the single VS Code type imported by
 * Roo UI (`LanguageModelChatSelector`). Avoids installing `@types/vscode` or
 * pulling VS Code runtime code into the isolated React 18 browser bundle.
 */
declare module "vscode" {
	export interface LanguageModelChatSelector {
		readonly vendor?: string
		readonly id?: string
		readonly family?: string
		readonly version?: string
	}
}
