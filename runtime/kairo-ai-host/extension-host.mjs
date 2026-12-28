/**
 * Modified for Kairo IDE from Roo Code apps/cli/src/agent/extension-host.ts (Apache-2.0)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 *
 * Loads and activates the compiled Kairo AI extension bundle using
 * Kairo's isolated VS Code shim. Keeps stdout reserved strictly for the
 * kairo-ai-runtime JSON-Lines protocol.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import { createKairoVSCodeShim } from "./vscode-shim/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BUNDLE_PATH = path.join(__dirname, "runtime", "dist", "extension.js");

const RETIRED_PROVIDERS = new Set([
	"cerebras",
	"chutes",
	"deepinfra",
	"doubao",
	"featherless",
	"groq",
	"huggingface",
	"io-intelligence",
	"roo",
]);

function hasNonEmptyString(value) {
	return typeof value === "string" && value.trim().length > 0;
}

/**
 * Evaluates provider configuration completeness against the runtime's
 * actual `provider-settings.ts` schemas. Never returns or logs secret values,
 * and never treats configuration presence as verified live connectivity.
 */
export function evaluateProviderConfiguration(cfg) {
	if (!cfg || typeof cfg !== "object") {
		return { provider: null, configured: false, authKind: "none", reason: "MISSING_CONFIG" };
	}
	const provider = hasNonEmptyString(cfg.apiProvider) ? cfg.apiProvider.trim() : null;
	if (!provider) {
		return { provider: null, configured: false, authKind: "none", reason: "MISSING_PROVIDER" };
	}
	if (provider === "fake-ai") {
		return { provider, configured: false, authKind: "none", reason: "FAUX_PROVIDER_DISABLED" };
	}
	if (RETIRED_PROVIDERS.has(provider)) {
		return { provider, configured: false, authKind: "none", reason: "RETIRED_PROVIDER" };
	}

	switch (provider) {
		case "anthropic":
			return hasNonEmptyString(cfg.apiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "openrouter":
			return hasNonEmptyString(cfg.openRouterApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "bedrock": {
			const hasKeys = hasNonEmptyString(cfg.awsAccessKey) && hasNonEmptyString(cfg.awsSecretKey);
			const hasProfile = Boolean(cfg.awsUseProfile) && hasNonEmptyString(cfg.awsProfile);
			const hasApiKey = Boolean(cfg.awsUseApiKey) && hasNonEmptyString(cfg.awsApiKey);
			return hasKeys || hasProfile || hasApiKey
				? { provider, configured: true, authKind: hasProfile ? "aws-profile" : "aws-credentials", reason: null }
				: { provider, configured: false, authKind: "aws-credentials", reason: "MISSING_AWS_CREDENTIALS" };
		}
		case "vertex": {
			const hasProject = hasNonEmptyString(cfg.vertexProjectId);
			const hasAuth =
				hasNonEmptyString(cfg.vertexKeyFile) ||
				hasNonEmptyString(cfg.vertexJsonCredentials) ||
				hasNonEmptyString(cfg.vertexRegion);
			return hasProject && hasAuth
				? { provider, configured: true, authKind: "gcp-vertex", reason: null }
				: { provider, configured: false, authKind: "gcp-vertex", reason: "MISSING_VERTEX_CONFIG" };
		}
		case "openai": {
			const hasBase = hasNonEmptyString(cfg.openAiBaseUrl);
			const hasCredOrModel = hasNonEmptyString(cfg.openAiApiKey) || hasNonEmptyString(cfg.openAiModelId);
			return hasBase && hasCredOrModel
				? { provider, configured: true, authKind: "openai-compatible", reason: null }
				: { provider, configured: false, authKind: "openai-compatible", reason: "MISSING_OPENAI_CONFIG" };
		}
		case "openai-native":
			return hasNonEmptyString(cfg.openAiNativeApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "gemini":
			return hasNonEmptyString(cfg.geminiApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "gemini-cli":
			return hasNonEmptyString(cfg.geminiCliOAuthPath) || hasNonEmptyString(cfg.geminiCliProjectId)
				? { provider, configured: true, authKind: "oauth", reason: null }
				: { provider, configured: false, authKind: "oauth", reason: "MISSING_OAUTH_CONFIG" };
		case "openai-codex":
			// Uses OAuth session managed outside ProviderSettings; requires verified session/model.
			return { provider, configured: false, authKind: "oauth", reason: "OAUTH_SESSION_UNVERIFIED" };
		case "qwen-code":
			return hasNonEmptyString(cfg.qwenCodeOauthPath)
				? { provider, configured: true, authKind: "oauth", reason: null }
				: { provider, configured: false, authKind: "oauth", reason: "MISSING_OAUTH_PATH" };
		case "deepseek":
			return hasNonEmptyString(cfg.deepSeekApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "mistral":
			return hasNonEmptyString(cfg.mistralApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "xai":
			return hasNonEmptyString(cfg.xaiApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "moonshot":
			return hasNonEmptyString(cfg.moonshotApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "minimax":
			return hasNonEmptyString(cfg.minimaxApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "requesty":
			return hasNonEmptyString(cfg.requestyApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "unbound":
			return hasNonEmptyString(cfg.unboundApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "poe":
			return hasNonEmptyString(cfg.poeApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "litellm":
			return hasNonEmptyString(cfg.litellmBaseUrl) &&
				(hasNonEmptyString(cfg.litellmApiKey) || hasNonEmptyString(cfg.litellmModelId))
				? { provider, configured: true, authKind: "gateway", reason: null }
				: { provider, configured: false, authKind: "gateway", reason: "MISSING_LITELLM_CONFIG" };
		case "sambanova":
			return hasNonEmptyString(cfg.sambaNovaApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "zai":
			return hasNonEmptyString(cfg.zaiApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "fireworks":
			return hasNonEmptyString(cfg.fireworksApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "vercel-ai-gateway":
			return hasNonEmptyString(cfg.vercelAiGatewayApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "baseten":
			return hasNonEmptyString(cfg.basetenApiKey)
				? { provider, configured: true, authKind: "api-key", reason: null }
				: { provider, configured: false, authKind: "api-key", reason: "MISSING_API_KEY" };
		case "ollama":
		case "lmstudio":
			return { provider, configured: true, authKind: "local", reason: null };
		case "vscode-lm": {
			const sel = cfg.vsCodeLmModelSelector;
			return Boolean(sel && hasNonEmptyString(sel.vendor) && hasNonEmptyString(sel.family))
				? { provider, configured: true, authKind: "internal-vscode-lm", reason: "INTERNAL_LM_UNAVAILABLE" }
				: { provider, configured: false, authKind: "internal-vscode-lm", reason: "MISSING_MODEL_SELECTOR" };
		}
		default:
			return { provider, configured: false, authKind: "unknown", reason: "UNKNOWN_PROVIDER" };
	}
}

export function resolveExtensionBundlePath(overridePath = null) {
	const candidate = overridePath || process.env.ROO_EXTENSION_PATH || DEFAULT_BUNDLE_PATH;
	const resolved = path.resolve(candidate);
	return {
		path: resolved,
		exists: fs.existsSync(resolved) && fs.statSync(resolved).isFile(),
	};
}

export class KairoRooExtensionHost extends EventEmitter {
	#vscode = null;
	#extensionModule = null;
	#webviewProvider = null;
	#messageHandler = null;
	#isActivated = false;
	#isWebviewReady = false;
	#providerConfigured = false;
	#providerReady = false;
	#activeProvider = null;
	#taskExecuting = false;
	#sessionId;
	#workspacePath;
	#storageDir;
	#requestSecret;
	#kairoTools;
	#onExtensionMessage;
	#onDiagnostic;
	#originalConsoleLog = null;

	constructor({
		sessionId,
		workspacePath = null,
		storageDir = null,
		requestSecret,
		kairoTools = null,
		onExtensionMessage,
		onDiagnostic,
	}) {
		super();
		this.#sessionId = sessionId;
		this.#workspacePath = workspacePath;
		this.#storageDir = storageDir;
		this.#requestSecret = requestSecret;
		this.#kairoTools = kairoTools;
		this.#onExtensionMessage = onExtensionMessage;
		this.#onDiagnostic = onDiagnostic;
	}

	get sessionId() {
		return this.#sessionId;
	}

	get isAgentHostReady() {
		return this.#isActivated;
	}

	get isAgentExecutionReady() {
		return this.#isActivated && this.#isWebviewReady;
	}

	get isProviderConfigured() {
		return this.#providerConfigured;
	}

	get isProviderReady() {
		return this.#providerReady;
	}

	get isTaskExecuting() {
		return this.#taskExecuting;
	}

	/**
	 * Performs a real, lightweight HTTP connectivity probe for local providers
	 * (Ollama / LM Studio). Cloud providers are never marked ready without a real
	 * verified API response.
	 */
	async validateLocalProvider(provider, baseUrlOverride = null) {
		const normalized = typeof provider === "string" ? provider.trim().toLowerCase() : "";
		let endpoint = null;

		if (normalized === "ollama") {
			const base = (baseUrlOverride || "http://127.0.0.1:11434").replace(/\/+$/, "");
			endpoint = `${base}/api/tags`;
		} else if (normalized === "lmstudio") {
			const base = (baseUrlOverride || "http://127.0.0.1:1234").replace(/\/+$/, "");
			endpoint = `${base}/v1/models`;
		} else {
			return {
				reachable: false,
				provider: normalized || null,
				error: "CLOUD_VALIDATION_NOT_PROBED: Cloud provider connectivity is verified on live API requests.",
			};
		}

		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), 2500);
		try {
			const res = await fetch(endpoint, { method: "GET", signal: controller.signal });
			if (!res.ok) {
				this.#providerReady = false;
				return {
					reachable: false,
					provider: normalized,
					error: `HTTP_${res.status}: Local provider endpoint returned status ${res.status}.`,
				};
			}
			const json = await res.json().catch(() => null);
			const modelsCount = Array.isArray(json?.models)
				? json.models.length
				: Array.isArray(json?.data)
					? json.data.length
					: null;
			this.#providerConfigured = true;
			this.#providerReady = true;
			return { reachable: true, provider: normalized, modelsCount };
		} catch (err) {
			this.#providerReady = false;
			return {
				reachable: false,
				provider: normalized,
				error: err instanceof Error ? err.message : String(err),
			};
		} finally {
			clearTimeout(timer);
		}
	}

	#redirectConsoleToStderr() {
		if (this.#originalConsoleLog) return;
		this.#originalConsoleLog = {
			log: console.log,
			info: console.info,
			debug: console.debug,
			warn: console.warn,
		};
		const forward = (...args) => {
			this.#onDiagnostic?.(args.map((a) => (typeof a === "string" ? a : String(a))).join(" "));
		};
		console.log = forward;
		console.info = forward;
		console.debug = forward;
		console.warn = forward;
	}

	#restoreConsole() {
		if (!this.#originalConsoleLog) return;
		console.log = this.#originalConsoleLog.log;
		console.info = this.#originalConsoleLog.info;
		console.debug = this.#originalConsoleLog.debug;
		console.warn = this.#originalConsoleLog.warn;
		this.#originalConsoleLog = null;
	}

	async activate(bundlePathOverride = null) {
		const bundle = resolveExtensionBundlePath(bundlePathOverride);
		if (!bundle.exists) {
			const err = new Error(
				`MISSING_EXTENSION_BUNDLE: Compiled AI extension bundle not found at "${bundle.path}". Set ROO_EXTENSION_PATH or build into runtime/kairo-ai-host/runtime/dist/extension.js.`
			);
			err.code = "MISSING_EXTENSION_BUNDLE";
			throw err;
		}

		const extensionPath = path.dirname(bundle.path);
		const runtimeRoot = path.dirname(extensionPath);
		const rgSource = path.join(runtimeRoot, "bin", process.platform === "win32" ? "rg.exe" : "rg");
		const rgExpected = path.join(
			runtimeRoot,
			"node_modules",
			"@vscode",
			"ripgrep",
			"bin",
			process.platform === "win32" ? "rg.exe" : "rg",
		);
		if (!fs.existsSync(rgExpected) && fs.existsSync(rgSource)) {
			try {
				fs.mkdirSync(path.dirname(rgExpected), { recursive: true });
				fs.copyFileSync(rgSource, rgExpected);
				if (process.platform !== "win32") {
					fs.chmodSync(rgExpected, 0o755);
				}
			} catch (err) {
				this.#onDiagnostic?.(`ripgrep stage warning: ${err instanceof Error ? err.message : String(err)}`);
			}
		}

		this.#redirectConsoleToStderr();

		const vscode = createKairoVSCodeShim({
			extensionPath,
			workspacePath: this.#workspacePath,
			storageDir: this.#storageDir,
			requestSecret: this.#requestSecret,
			kairoTools: this.#kairoTools,
			onLog: (msg) => this.#onDiagnostic?.(msg),
			onRegisterWebviewProvider: (viewId, provider) => {
				if (viewId === "roo-cline.SidebarProvider" || !this.#webviewProvider) {
					this.#webviewProvider = provider;
				}
			},
		});

		this.#vscode = vscode;
		globalThis.vscode = vscode;
		globalThis.__extensionHost = this;

		const require = createRequire(import.meta.url);
		const Module = require("node:module");
		const originalResolve = Module._resolveFilename;
		const shimId = "__kairo_vscode_shim__";

		Module._resolveFilename = function (request, parent, isMain, options) {
			if (request === "vscode") return shimId;
			return originalResolve.call(this, request, parent, isMain, options);
		};

		require.cache[shimId] = {
			id: shimId,
			filename: shimId,
			loaded: true,
			exports: vscode,
			children: [],
			paths: [],
			path: "",
			isPreloading: false,
			parent: null,
			require,
		};

		try {
			this.#extensionModule = require(bundle.path);
		} catch (error) {
			delete require.cache[shimId];
			Module._resolveFilename = originalResolve;
			this.#restoreConsole();
			const err = new Error(
				`EXTENSION_LOAD_FAILED: ${error instanceof Error ? error.message : String(error)}`
			);
			err.code = "EXTENSION_LOAD_FAILED";
			throw err;
		} finally {
			Module._resolveFilename = originalResolve;
		}

		if (typeof this.#extensionModule?.activate !== "function") {
			this.#restoreConsole();
			const err = new Error("EXTENSION_INVALID: Loaded bundle does not export an activate(context) function.");
			err.code = "EXTENSION_INVALID";
			throw err;
		}

		try {
			await this.#extensionModule.activate(vscode.context);
		} catch (error) {
			this.#restoreConsole();
			const err = new Error(
				`EXTENSION_ACTIVATE_FAILED: ${error instanceof Error ? error.message : String(error)}`
			);
			err.code = "EXTENSION_ACTIVATE_FAILED";
			throw err;
		}

		this.#isActivated = true;

		// Attach a virtual webview view if the extension registered a WebviewViewProvider.
		if (this.#webviewProvider && typeof this.#webviewProvider.resolveWebviewView === "function") {
			const onDidReceiveMessage = (listener) => {
				this.#messageHandler = listener;
				return {
					dispose: () => {
						if (this.#messageHandler === listener) {
							this.#messageHandler = null;
						}
					},
				};
			};

			const virtualWebviewView = {
				webview: {
					options: {},
					html: "",
					cspSource: "self",
					asWebviewUri: (uri) => uri,
					postMessage: async (message) => {
						this.#inspectProviderReadiness(message);
						this.#onExtensionMessage?.(message, this.#sessionId);
						return true;
					},
					onDidReceiveMessage,
				},
				visible: true,
				show: () => {},
				onDidDispose: () => ({ dispose: () => {} }),
				onDidChangeVisibility: () => ({ dispose: () => {} }),
			};

			await this.#webviewProvider.resolveWebviewView(
				virtualWebviewView,
				{ state: undefined },
				{ isCancellationRequested: false, onCancellationRequested: () => ({ dispose: () => {} }) }
			);
			this.#isWebviewReady = true;
		} else {
			// Also support the CLI-style extensionWebviewMessage event bridge.
			this.on("extensionWebviewMessage", (message) => {
				this.#inspectProviderReadiness(message);
				this.#onExtensionMessage?.(message, this.#sessionId);
			});
		}

		// Clean cache entry after load so restarts stay isolated.
		delete require.cache[shimId];
	}

	markWebviewReady() {
		this.#isWebviewReady = true;
	}

	setWorkspace(workspacePath) {
		this.#workspacePath = workspacePath || null;
		this.#vscode?.__kairoSetWorkspace?.(this.#workspacePath);
	}

	#inspectProviderReadiness(message) {
		if (!message || typeof message !== "object") return;
		if (message.type === "state" && message.state && typeof message.state === "object") {
			const cfg = message.state.apiConfiguration;
			if (cfg && typeof cfg === "object") {
				const evaluated = evaluateProviderConfiguration(cfg);
				if (evaluated.provider !== this.#activeProvider) {
					this.#activeProvider = evaluated.provider;
					this.#providerReady = false;
				}
				// Configuration presence is tracked separately from live verified connectivity.
				this.#providerConfigured = evaluated.configured;
				if (!this.#providerConfigured) {
					this.#providerReady = false;
				}
			}

			// Track real task execution state from Roo's clineMessages array.
			if (Array.isArray(message.state.clineMessages)) {
				const msgs = message.state.clineMessages;
				const last = msgs[msgs.length - 1];
				const isStreaming = Boolean(last && last.partial === true);
				const isCompletedOrIdle =
					!last ||
					(last.type === "ask" &&
						(last.ask === "completion_result" ||
							last.ask === "resume_task" ||
							last.ask === "api_req_failed"));
				this.#taskExecuting = Boolean(msgs.length > 0 && (isStreaming || !isCompletedOrIdle));
			}
		}

		// If a real non-error assistant completion arrives, connectivity was genuinely proven.
		if (
			message.type === "messageUpdated" &&
			message.clineMessage &&
			message.clineMessage.type === "say" &&
			message.clineMessage.say === "text" &&
			typeof message.clineMessage.text === "string" &&
			message.clineMessage.text.length > 0
		) {
			this.#providerReady = true;
			this.#taskExecuting = Boolean(message.clineMessage.partial);
		}
	}

	sendToExtension(message) {
		if (!this.#isActivated) {
			const err = new Error("AGENT_HOST_NOT_READY: Kairo AI extension host is not activated.");
			err.code = "AGENT_HOST_NOT_READY";
			throw err;
		}

		if (typeof this.#messageHandler === "function") {
			const maybePromise = this.#messageHandler(message);
			if (maybePromise && typeof maybePromise.catch === "function") {
				maybePromise.catch((err) => {
					const detail = err instanceof Error ? err.message : String(err);
					this.#onDiagnostic?.(`webviewMessage async error (${message?.type ?? "unknown"}): ${detail}`);
				});
			}
			return;
		}

		if (this.listenerCount("webviewMessage") > 0) {
			this.emit("webviewMessage", message);
			return;
		}

		const err = new Error("WEBVIEW_HANDLER_MISSING: No Kairo AI webviewMessage handler registered.");
		err.code = "WEBVIEW_HANDLER_MISSING";
		throw err;
	}

	async dispose() {
		this.#isWebviewReady = false;
		this.#isActivated = false;
		this.#providerConfigured = false;
		this.#providerReady = false;
		this.#taskExecuting = false;
		this.#messageHandler = null;
		this.#webviewProvider = null;

		try {
			if (typeof this.#extensionModule?.deactivate === "function") {
				await this.#extensionModule.deactivate();
			}
		} catch (err) {
			this.#onDiagnostic?.(`deactivate error: ${err instanceof Error ? err.message : String(err)}`);
		}

		this.#vscode?.__kairoDispose?.();
		this.#vscode = null;
		this.#extensionModule = null;
		this.removeAllListeners();
		if (globalThis.__extensionHost === this) {
			delete globalThis.__extensionHost;
		}
		this.#restoreConsole();
	}
}
