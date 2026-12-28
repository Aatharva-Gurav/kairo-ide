/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 */
import { resolve } from "path"
import { defineConfig, type PluginOption, type Plugin } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

const wasmPlugin = (): Plugin => ({
	name: "wasm",
	async load(id) {
		if (id.endsWith(".wasm")) {
			const wasmBinary = await import(id)
			return `
				const wasmModule = new WebAssembly.Module(${wasmBinary.default});
				export default wasmModule;
			`
		}
	},
})

export default defineConfig(({ mode }) => {
	const define: Record<string, string> = {
		"process.platform": JSON.stringify(process.platform),
		"process.env.NODE_ENV": JSON.stringify(mode === "production" ? "production" : "development"),
		"process.env.PKG_NAME": JSON.stringify("kairo-ai"),
		"process.env.PKG_VERSION": JSON.stringify("0.1.0"),
		"process.env.PKG_OUTPUT_CHANNEL": JSON.stringify("Kairo-AI"),
	}

	const plugins: PluginOption[] = [react(), tailwindcss(), wasmPlugin()]

	return {
		base: "./",
		plugins,
		resolve: {
			alias: {
				"@": resolve(__dirname, "./src"),
				"@src": resolve(__dirname, "./src"),
				"@kairo-shared": resolve(__dirname, "./shared"),
				"@kairo-ai/types": resolve(__dirname, "./packages/types/src/index.ts"),
				"@kairo-ai/core/browser": resolve(__dirname, "./packages/core/src/browser.ts"),
			},
		},
		build: {
			outDir: "../../../public/kairo-ai",
			emptyOutDir: true,
			reportCompressedSize: false,
			sourcemap: false,
			minify: mode === "production" ? "esbuild" : false,
			cssCodeSplit: false,
			rollupOptions: {
				external: ["vscode"],
				input: {
					index: resolve(__dirname, "index.html"),
				},
				output: {
					entryFileNames: `assets/[name].js`,
					chunkFileNames: (chunkInfo) => {
						if (chunkInfo.name === "mermaid-bundle") {
							return `assets/mermaid-bundle.js`
						}
						return `assets/chunk-[hash].js`
					},
					assetFileNames: (assetInfo) => {
						const name = assetInfo.name || ""
						if (name.endsWith(".css")) {
							return "assets/index.css"
						}
						if (name.endsWith(".woff2") || name.endsWith(".woff") || name.endsWith(".ttf")) {
							return "assets/fonts/[name][extname]"
						}
						return "assets/[name][extname]"
					},
					manualChunks: (id, { getModuleInfo }) => {
						if (
							id.includes("node_modules/mermaid") ||
							id.includes("node_modules/dagre") ||
							id.includes("node_modules/cytoscape")
						) {
							return "mermaid-bundle"
						}
						const moduleInfo = getModuleInfo(id)
						if (moduleInfo?.importers.some((importer) => importer.includes("node_modules/mermaid"))) {
							return "mermaid-bundle"
						}
						if (
							moduleInfo?.dynamicImporters.some((importer) => importer.includes("node_modules/mermaid"))
						) {
							return "mermaid-bundle"
						}
					},
				},
			},
		},
		define,
		optimizeDeps: {
			include: ["mermaid", "dagre"],
			exclude: ["@vscode/codicons", "vscode-oniguruma", "shiki"],
		},
		assetsInclude: ["**/*.wasm", "**/*.wav"],
	}
})
