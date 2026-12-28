/**
 * Kairo IDE Vitest configuration for Kairo AI webview UI tests.
 * Mirrors path aliases from vite.config.ts and tsconfig.json.
 * License: Apache-2.0
 */
import { resolve } from "path"
import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"

export default defineConfig({
	plugins: [react()],
	resolve: {
		alias: {
			"@": resolve(__dirname, "./src"),
			"@src": resolve(__dirname, "./src"),
			"@kairo-shared": resolve(__dirname, "./shared"),
			"@kairo-ai/types": resolve(__dirname, "./packages/types/src/index.ts"),
			"@kairo-ai/core/browser": resolve(__dirname, "./packages/core/src/browser.ts"),
		},
	},
	test: {
		globals: true,
		environment: "jsdom",
		setupFiles: ["./src/setupTests.ts"],
		css: false,
		include: ["src/**/*.{test,spec}.{ts,tsx}"],
	},
})
