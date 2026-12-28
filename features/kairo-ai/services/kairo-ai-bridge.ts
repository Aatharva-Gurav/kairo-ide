import {
  KAIRO_AI_BRIDGE_PROTOCOL,
  KAIRO_AI_BRIDGE_VERSION,
  type KairoAiBridgeEnvelope,
  type KairoAiMessagePayload,
  type KairoAiThemeMode,
} from "../types/bridge";
import type { KairoAiRuntimeStatus } from "../types/runtime";

export const KAIRO_REPO_URL = "https://github.com/Aatharva-Gurav/kairo-ide";

/**
 * Rewrites upstream Roo Code links to Kairo IDE's support URL without touching
 * code blocks, arbitrary user text, or internal backend schema fields.
 */
export function sanitizeExternalAiUrl(url: string): string {
  const trimmed = url.trim();
  if (/^https?:\/\/(?:www\.)?(?:github\.com\/RooCodeInc\/Roo-Code|roocode\.com|docs\.roocode\.com|roomote\.dev)(?:\/|$|\?|#)/i.test(trimmed)) {
    return KAIRO_REPO_URL;
  }
  return trimmed;
}

/**
 * Stable identifier for a single managed sidecar runtime generation so
 * `webviewDidLaunch` is deduplicated within a generation and re-sent cleanly
 * after a restart.
 */
export function getRuntimeGenerationKey(status: KairoAiRuntimeStatus): string | null {
  if (status.state !== "ready" && status.state !== "busy") {
    return null;
  }
  if (!status.capabilities.agentExecution) {
    return null;
  }
  return `${status.pid ?? "none"}:${status.startedAt ?? 0}`;
}

/**
 * Determines whether the host bridge should dispatch `webviewDidLaunch` to the
 * Kairo AI extension host.
 */
export function shouldSendWebviewLaunch(params: {
  isTauri: boolean;
  iframeReady: boolean;
  status: KairoAiRuntimeStatus;
  launchedGeneration: string | null;
  launchInFlight: boolean;
}): { shouldSend: boolean; generationKey: string | null } {
  const generationKey = getRuntimeGenerationKey(params.status);
  if (!params.isTauri || !params.iframeReady || !generationKey || params.launchInFlight) {
    return { shouldSend: false, generationKey };
  }
  if (params.launchedGeneration === generationKey) {
    return { shouldSend: false, generationKey };
  }
  return { shouldSend: true, generationKey };
}

/**
 * Empty idle bootstrap state may only hydrate a brand-new iframe before
 * genuine backend provider state has arrived.
 */
export function shouldPostEmptyBootstrapState(hasReceivedRealState: boolean): boolean {
  return !hasReceivedRealState;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates an inbound message coming from the isolated Kairo AI iframe.
 * Checks protocol identifier, version, direction, and payload shape.
 */
export function isValidKairoAiEnvelope(
  data: unknown,
  expectedDirection: "ai-to-kairo" | "kairo-to-ai" = "ai-to-kairo"
): data is KairoAiBridgeEnvelope<KairoAiMessagePayload> {
  if (!isRecord(data)) return false;
  if (data.protocol !== KAIRO_AI_BRIDGE_PROTOCOL) return false;
  if (data.version !== KAIRO_AI_BRIDGE_VERSION) return false;
  if (data.direction !== expectedDirection) return false;
  if (!isRecord(data.payload)) return false;
  return typeof data.payload.type === "string" && data.payload.type.length > 0;
}

/**
 * Validates both the DOM MessageEvent metadata (source + origin) and the
 * versioned bridge envelope.
 */
export function parseKairoAiMessageEvent(
  event: MessageEvent,
  expectedSource: Window | null,
  expectedOrigin: string
): KairoAiBridgeEnvelope<KairoAiMessagePayload> | null {
  if (!expectedSource || event.source !== expectedSource) return null;
  if (event.origin !== expectedOrigin) return null;
  if (!isValidKairoAiEnvelope(event.data, "ai-to-kairo")) return null;
  return event.data;
}

/**
 * Creates a versioned outbound envelope destined for the Kairo AI iframe.
 */
export function createKairoToAiEnvelope<TPayload extends KairoAiMessagePayload>(
  payload: TPayload
): KairoAiBridgeEnvelope<TPayload> {
  return {
    protocol: KAIRO_AI_BRIDGE_PROTOCOL,
    version: KAIRO_AI_BRIDGE_VERSION,
    direction: "kairo-to-ai",
    payload,
  };
}

/**
 * Sends a validated message to the Kairo AI iframe window using an explicit origin.
 */
export function postToKairoAiIframe(
  iframe: HTMLIFrameElement | null,
  payload: KairoAiMessagePayload
): void {
  const target = iframe?.contentWindow;
  if (!target || typeof window === "undefined") return;
  target.postMessage(createKairoToAiEnvelope(payload), window.location.origin);
}

/**
 * Syncs Kairo's current light/dark theme to the isolated Kairo AI iframe.
 */
export function syncKairoAiTheme(
  iframe: HTMLIFrameElement | null,
  theme: KairoAiThemeMode
): void {
  postToKairoAiIframe(iframe, { type: "kairo:theme", theme });
}

/**
 * Minimum valid, empty, non-persisted idle bootstrap state so the Chat, History,
 * Modes, MCP, and Settings views can hydrate cleanly without fabricated data.
 *
 * NOTE: Internal field names (`clineMessages`, `dismissedUpsells`, etc.) match
 * the compiled agent runtime schema and must not be renamed here.
 */
export function createEmptyIdleBootstrapState(): KairoAiMessagePayload {
  return {
    type: "state",
    state: {
      version: "0.1.0",
      clineMessages: [],
      taskHistory: [],
      shouldShowAnnouncement: false,
      allowedCommands: [],
      soundEnabled: false,
      ttsEnabled: false,
      ttsSpeed: 1,
      diffEnabled: true,
      fuzzyMatchThreshold: 1,
      didHydrateState: true,
      renderContext: "sidebar",
      telemetrySetting: "disabled",
      mode: "code",
      customModes: [],
      mcpEnabled: false,
      enableMcpServerCreation: false,
      alwaysAllowReadOnly: false,
      alwaysAllowWrite: false,
      alwaysAllowExecute: false,
      alwaysAllowMcp: false,
      alwaysAllowModeSwitch: false,
      alwaysAllowSubtasks: false,
      autoApprovalEnabled: false,
      apiConfiguration: {
        apiProvider: "anthropic",
      },
      currentApiConfigName: "default",
      listApiConfigMeta: [],
      experiments: {},
      customInstructions: "",
      language: "en",
      cwd: "",
      theme: "dark",
      hasOpenedModeSelector: false,
      mcpServers: [],
      dismissedUpsells: ["roo-cloud"],
      autoCondenseContext: true,
      autoCondenseContextPercent: 100,
    },
  };
}
