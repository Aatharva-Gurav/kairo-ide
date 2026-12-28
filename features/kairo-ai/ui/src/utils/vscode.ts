/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Replaces acquireVsCodeApi() transport with Kairo's versioned parent/iframe
 * postMessage boundary (kairo-ai-bridge v1) and normalizes legacy URLs.
 */
import type { WebviewMessage } from "@kairo-shared/WebviewMessage"

export const KAIRO_AI_BRIDGE_PROTOCOL = "kairo-ai-bridge" as const
export const KAIRO_AI_BRIDGE_VERSION = 1 as const

export interface KairoAiBridgeEnvelope<TPayload = unknown> {
	protocol: typeof KAIRO_AI_BRIDGE_PROTOCOL
	version: typeof KAIRO_AI_BRIDGE_VERSION
	direction: "ai-to-kairo" | "kairo-to-ai"
	payload: TPayload
}

interface KairoControlMessage {
	type: "kairo:theme"
	theme: "light" | "dark"
}

const STATE_STORAGE_KEY = "kairo:ai-ui-state"
const KAIRO_REPO_URL = "https://github.com/Aatharva-Gurav/kairo-ide"

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isValidInboundEnvelope(data: unknown): data is KairoAiBridgeEnvelope {
	if (!isRecord(data)) return false
	return (
		data.protocol === KAIRO_AI_BRIDGE_PROTOCOL &&
		data.version === KAIRO_AI_BRIDGE_VERSION &&
		data.direction === "kairo-to-ai" &&
		isRecord(data.payload) &&
		typeof data.payload.type === "string"
	)
}

function sanitizeExternalUrl(url: string): string {
	const trimmed = url.trim()
	if (
		/^https?:\/\/(?:www\.)?(?:github\.com\/RooCodeInc\/Roo-Code|roocode\.com|docs\.roocode\.com|roomote\.dev)(?:\/|$|\?|#)/i.test(
			trimmed,
		)
	) {
		return KAIRO_REPO_URL
	}
	return trimmed
}

function applyKairoTheme(theme: "light" | "dark") {
	const root = document.documentElement
	root.dataset.kairoTheme = theme
	root.classList.toggle("dark", theme === "dark")
	root.classList.toggle("light", theme === "light")
	document.body.classList.toggle("vscode-dark", theme === "dark")
	document.body.classList.toggle("vscode-light", theme === "light")
}

function isEmbeddedInParent(): boolean {
	try {
		return typeof window !== "undefined" && window.parent !== window
	} catch {
		return false
	}
}

class KairoIframeBridge {
	private listenerInstalled = false

	constructor() {
		this.installInboundListener()
	}

	private installInboundListener() {
		if (this.listenerInstalled || typeof window === "undefined") return
		this.listenerInstalled = true

		window.addEventListener("message", (event: MessageEvent) => {
			// Only accept messages from our direct parent frame on the same origin.
			if (!isEmbeddedInParent()) return
			if (event.source !== window.parent) return
			if (event.origin !== window.location.origin) return

			const data = event.data
			if (!isValidInboundEnvelope(data)) return

			const payload = data.payload as Record<string, unknown>
			if (payload.type === "kairo:theme") {
				const themeMsg = payload as unknown as KairoControlMessage
				if (themeMsg.theme === "light" || themeMsg.theme === "dark") {
					applyKairoTheme(themeMsg.theme)
				}
				return
			}

			// Re-dispatch as a bare ExtensionMessage MessageEvent so internal
			// window message listeners (App.tsx, ExtensionStateContext.tsx, etc.)
			// work without modification.
			window.dispatchEvent(new MessageEvent("message", { data: payload, origin: window.location.origin }))
		})
	}

	public postMessage(message: WebviewMessage) {
		if (!isRecord(message) || typeof message.type !== "string") {
			return
		}

		const normalizedMessage =
			message.type === "openExternal" && typeof message.url === "string"
				? ({ ...message, url: sanitizeExternalUrl(message.url) } as WebviewMessage)
				: message

		const envelope: KairoAiBridgeEnvelope<WebviewMessage> = {
			protocol: KAIRO_AI_BRIDGE_PROTOCOL,
			version: KAIRO_AI_BRIDGE_VERSION,
			direction: "ai-to-kairo",
			payload: normalizedMessage,
		}

		if (isEmbeddedInParent()) {
			window.parent.postMessage(envelope, window.location.origin)
		} else {
			console.debug("[kairo-ai-bridge] standalone postMessage:", normalizedMessage.type)
		}
	}

	public getState(): unknown | undefined {
		try {
			const state = localStorage.getItem(STATE_STORAGE_KEY)
			return state ? JSON.parse(state) : undefined
		} catch {
			return undefined
		}
	}

	public setState<T extends unknown | undefined>(newState: T): T {
		try {
			if (newState === undefined) {
				localStorage.removeItem(STATE_STORAGE_KEY)
			} else {
				localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(newState))
			}
		} catch {
			// Ignore storage quota errors in idle preview mode
		}
		return newState
	}
}

export const vscode = new KairoIframeBridge()
