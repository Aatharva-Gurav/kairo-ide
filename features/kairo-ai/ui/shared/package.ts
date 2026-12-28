/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 */
import { name, version } from "../package.json"

export const Package = {
	publisher: "KairoIDE",
	name: process.env.PKG_NAME || name,
	version: process.env.PKG_VERSION || version,
	outputChannel: process.env.PKG_OUTPUT_CHANNEL || "Kairo-AI",
	sha: process.env.PKG_SHA,
} as const
