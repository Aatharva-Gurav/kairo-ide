export const KAIRO_AI_BRIDGE_PROTOCOL = "kairo-ai-bridge" as const;
export const KAIRO_AI_BRIDGE_VERSION = 1 as const;

export type KairoAiBridgeDirection = "ai-to-kairo" | "kairo-to-ai";
export type KairoAiThemeMode = "light" | "dark";

export interface KairoAiBridgeEnvelope<TPayload = unknown> {
  protocol: typeof KAIRO_AI_BRIDGE_PROTOCOL;
  version: typeof KAIRO_AI_BRIDGE_VERSION;
  direction: KairoAiBridgeDirection;
  payload: TPayload;
}

export interface KairoAiMessagePayload {
  type: string;
  [key: string]: unknown;
}
