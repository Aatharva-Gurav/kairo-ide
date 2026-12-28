import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { isTauriEnvironment } from "@/lib/tauri-ipc";
import type { KairoAiMessagePayload } from "../types/bridge";
import type {
  KairoAiCancelAck,
  KairoAiCommandAck,
  KairoAiEditorToolRequest,
  KairoAiErrorPayload,
  KairoAiHealthPong,
  KairoAiProviderValidationResult,
  KairoAiRuntimeStatus,
  KairoAiToolResponsePayload,
} from "../types/runtime";
import { INITIAL_KAIRO_AI_RUNTIME_STATUS } from "../types/runtime";

export const KAIRO_AI_MESSAGE_EVENT = "kairo-ai://message";
export const KAIRO_AI_STATUS_EVENT = "kairo-ai://status";
export const KAIRO_AI_EDITOR_REQUEST_EVENT = "kairo-ai://editor-request";
export const KAIRO_AI_FS_CHANGED_EVENT = "kairo-ai://fs-changed";

export function parseKairoAiInvokeError(err: unknown): KairoAiErrorPayload {
  if (typeof err === "string") {
    try {
      const parsed = JSON.parse(err) as Partial<KairoAiErrorPayload>;
      if (typeof parsed?.code === "string" && typeof parsed?.message === "string") {
        return { code: parsed.code, message: parsed.message };
      }
    } catch {
      // plain string error
    }
    return { code: "RUNTIME_ERROR", message: err };
  }
  if (err instanceof Error) {
    return parseKairoAiInvokeError(err.message);
  }
  return { code: "RUNTIME_ERROR", message: "Unknown Kairo AI runtime error." };
}

export async function kairoAiStart(workspacePath?: string | null): Promise<KairoAiRuntimeStatus> {
  if (!isTauriEnvironment()) {
    throw new Error(
      JSON.stringify({
        code: "BROWSER_MODE",
        message: "Desktop runtime is unavailable in standalone browser mode.",
      })
    );
  }
  return invoke<KairoAiRuntimeStatus>("kairo_ai_start", {
    workspacePath: workspacePath ?? null,
  });
}

export async function kairoAiStop(): Promise<KairoAiRuntimeStatus> {
  if (!isTauriEnvironment()) {
    return INITIAL_KAIRO_AI_RUNTIME_STATUS;
  }
  return invoke<KairoAiRuntimeStatus>("kairo_ai_stop");
}

export async function kairoAiGetStatus(): Promise<KairoAiRuntimeStatus> {
  if (!isTauriEnvironment()) {
    return INITIAL_KAIRO_AI_RUNTIME_STATUS;
  }
  return invoke<KairoAiRuntimeStatus>("kairo_ai_get_status");
}

export async function kairoAiSetWorkspace(workspacePath?: string | null): Promise<KairoAiRuntimeStatus> {
  if (!isTauriEnvironment()) {
    return INITIAL_KAIRO_AI_RUNTIME_STATUS;
  }
  return invoke<KairoAiRuntimeStatus>("kairo_ai_set_workspace", {
    workspacePath: workspacePath ?? null,
  });
}

export async function kairoAiSendMessage(message: KairoAiMessagePayload): Promise<KairoAiCommandAck> {
  if (!isTauriEnvironment()) {
    throw new Error(
      JSON.stringify({
        code: "BROWSER_MODE",
        message: "Desktop runtime is unavailable in standalone browser mode.",
      })
    );
  }
  return invoke<KairoAiCommandAck>("kairo_ai_send_message", { message });
}

export async function kairoAiCancelOperation(operationId?: string | null): Promise<KairoAiCancelAck> {
  if (!isTauriEnvironment()) {
    return {
      cancelled: false,
      operationId: operationId ?? null,
      reason: "Desktop runtime is unavailable in standalone browser mode.",
    };
  }
  return invoke<KairoAiCancelAck>("kairo_ai_cancel_operation", {
    operationId: operationId ?? null,
  });
}

export async function kairoAiHealthPing(): Promise<KairoAiHealthPong> {
  if (!isTauriEnvironment()) {
    throw new Error(
      JSON.stringify({
        code: "BROWSER_MODE",
        message: "Desktop runtime is unavailable in standalone browser mode.",
      })
    );
  }
  return invoke<KairoAiHealthPong>("kairo_ai_health_ping");
}

export async function kairoAiValidateProvider(
  provider: string,
  baseUrl?: string | null
): Promise<KairoAiProviderValidationResult> {
  if (!isTauriEnvironment()) {
    return {
      reachable: false,
      provider: provider.trim() || null,
      error: "Desktop runtime is unavailable in standalone browser mode.",
    };
  }
  return invoke<KairoAiProviderValidationResult>("kairo_ai_validate_provider", {
    provider,
    baseUrl: baseUrl ?? null,
  });
}

export async function listenKairoAiMessages(
  handler: (payload: KairoAiMessagePayload) => void
): Promise<UnlistenFn> {
  if (!isTauriEnvironment()) {
    return () => {};
  }
  return listen<KairoAiMessagePayload>(KAIRO_AI_MESSAGE_EVENT, (event) => {
    if (event.payload && typeof event.payload.type === "string") {
      handler(event.payload);
    }
  });
}

export async function listenKairoAiStatus(
  handler: (status: KairoAiRuntimeStatus) => void
): Promise<UnlistenFn> {
  if (!isTauriEnvironment()) {
    return () => {};
  }
  return listen<KairoAiRuntimeStatus>(KAIRO_AI_STATUS_EVENT, (event) => {
    if (event.payload && typeof event.payload.state === "string") {
      handler(event.payload);
    }
  });
}

export async function kairoAiSendToolResult(
  requestId: string,
  response: KairoAiToolResponsePayload
): Promise<void> {
  if (!isTauriEnvironment()) return;
  await invoke<void>("kairo_ai_tool_result", { requestId, response });
}

export async function listenKairoAiEditorRequests(
  handler: (request: KairoAiEditorToolRequest) => void
): Promise<UnlistenFn> {
  if (!isTauriEnvironment()) {
    return () => {};
  }
  return listen<KairoAiEditorToolRequest>(KAIRO_AI_EDITOR_REQUEST_EVENT, (event) => {
    if (
      event.payload &&
      typeof event.payload.requestId === "string" &&
      typeof event.payload.tool === "string"
    ) {
      handler(event.payload);
    }
  });
}

export async function listenKairoAiFsChanged(
  handler: (payload: { path: string }) => void
): Promise<UnlistenFn> {
  if (!isTauriEnvironment()) {
    return () => {};
  }
  return listen<{ path: string }>(KAIRO_AI_FS_CHANGED_EVENT, (event) => {
    if (event.payload && typeof event.payload.path === "string") {
      handler(event.payload);
    }
  });
}
