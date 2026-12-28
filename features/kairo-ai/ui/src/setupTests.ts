/**
 * Kairo IDE Vitest setup for Kairo AI webview UI tests.
 * Provides jsdom polyfills and default vscode API mock.
 * License: Apache-2.0
 */
import "@testing-library/jest-dom/vitest"
import { vi } from "vitest"

if (typeof window !== "undefined") {
	if (!window.matchMedia) {
		Object.defineProperty(window, "matchMedia", {
			writable: true,
			value: vi.fn().mockImplementation((query: string) => ({
				matches: false,
				media: query,
				onchange: null,
				addListener: vi.fn(),
				removeListener: vi.fn(),
				addEventListener: vi.fn(),
				removeEventListener: vi.fn(),
				dispatchEvent: vi.fn(),
			})),
		})
	}

	if (!("ResizeObserver" in window)) {
		class ResizeObserverMock {
			observe = vi.fn()
			unobserve = vi.fn()
			disconnect = vi.fn()
		}
		Object.defineProperty(window, "ResizeObserver", {
			writable: true,
			value: ResizeObserverMock,
		})
	}

	if (!Element.prototype.scrollIntoView) {
		Element.prototype.scrollIntoView = vi.fn()
	}

	if (!Element.prototype.scrollTo) {
		Element.prototype.scrollTo = vi.fn()
	}

	if (!("acquireVsCodeApi" in window)) {
		Object.defineProperty(window, "acquireVsCodeApi", {
			writable: true,
			value: () => ({
				postMessage: vi.fn(),
				getState: vi.fn(() => undefined),
				setState: vi.fn(),
			}),
		})
	}
}
