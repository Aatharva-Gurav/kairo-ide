export type KairoAiProcessState =
  | "stopped"
  | "starting"
  | "handshaking"
  | "ready"
  | "busy"
  | "stopping"
  | "error";

export interface KairoAiCapabilities {
  protocolHost: boolean;
  agentHostReady: boolean;
  agentExecution: boolean;
  providerConfigured: boolean;
  providerReady: boolean;
  taskExecuting: boolean;
  nativeTools: boolean;
  workspaceSync: boolean;
  cancellation: boolean;
  healthCheck: boolean;
}

export interface KairoAiEditorToolRequest {
  requestId: string;
  tool: string;
  args: Record<string, unknown>;
  sessionId?: string | null;
}

export interface KairoAiToolResponsePayload {
  ok: boolean;
  result?: unknown;
  error?: KairoAiErrorPayload;
}

export interface KairoAiRuntimeStatus {
  state: KairoAiProcessState;
  pid: number | null;
  runtimeVersion: string | null;
  protocolVersion: number | null;
  startedAt: number | null;
  activeWorkspace: string | null;
  workspaceGeneration: number;
  lastHeartbeat: number | null;
  error: string | null;
  capabilities: KairoAiCapabilities;
}

export interface KairoAiCommandAck {
  accepted: boolean;
  messageId: string;
  messageType: string | null;
  agentReady: boolean;
}

export interface KairoAiCancelAck {
  cancelled: boolean;
  operationId: string | null;
  reason: string;
}

export interface KairoAiErrorPayload {
  code: string;
  message: string;
}

export interface KairoAiHealthPong {
  sessionId: string | null;
  timestamp: number;
  activeWorkspace: string | null;
  capabilities: KairoAiCapabilities;
}

export interface KairoAiProviderValidationResult {
  reachable: boolean;
  provider: string | null;
  modelsCount?: number | null;
  error?: string | null;
}

export const INITIAL_KAIRO_AI_RUNTIME_STATUS: KairoAiRuntimeStatus = {
  state: "stopped",
  pid: null,
  runtimeVersion: null,
  protocolVersion: null,
  startedAt: null,
  activeWorkspace: null,
  workspaceGeneration: 0,
  lastHeartbeat: null,
  error: null,
  capabilities: {
    protocolHost: false,
    agentHostReady: false,
    agentExecution: false,
    providerConfigured: false,
    providerReady: false,
    taskExecuting: false,
    nativeTools: false,
    workspaceSync: false,
    cancellation: false,
    healthCheck: false,
  },
};
