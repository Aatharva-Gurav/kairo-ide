/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 */
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./kairo-theme.css"
import "./index.css"
import App from "./App"
import "../node_modules/@vscode/codicons/dist/codicon.css"

import { getHighlighter } from "./utils/highlighter"

// Apply initial theme from query parameter before first render to avoid flash.
const params = new URLSearchParams(window.location.search)
const initialTheme = params.get("theme") === "light" ? "light" : "dark"
document.documentElement.dataset.kairoTheme = initialTheme
document.documentElement.classList.toggle("dark", initialTheme === "dark")
document.documentElement.classList.toggle("light", initialTheme === "light")
document.body.classList.toggle("vscode-dark", initialTheme === "dark")
document.body.classList.toggle("vscode-light", initialTheme === "light")

// Initialize Shiki early to hide initialization latency (async)
getHighlighter().catch((error: Error) => console.error("Failed to initialize Shiki highlighter:", error))

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<App />
	</StrictMode>,
)
