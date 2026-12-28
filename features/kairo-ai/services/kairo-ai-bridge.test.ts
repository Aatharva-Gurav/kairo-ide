import { describe, expect, it } from "vitest";
import {
  createEmptyIdleBootstrapState,
  createKairoToAiEnvelope,
  getRuntimeGenerationKey,
  isValidKairoAiEnvelope,
  parseKairoAiMessageEvent,
  sanitizeExternalAiUrl,
  shouldPostEmptyBootstrapState,
  shouldSendWebviewLaunch,
} from "./kairo-ai-bridge";
import { INITIAL_KAIRO_AI_RUNTIME_STATUS, type KairoAiRuntimeStatus } from "../types/runtime";
import {
  KAIRO_AI_BRIDGE_PROTOCOL,
  KAIRO_AI_BRIDGE_VERSION,
} from "../types/bridge";
import { parseKairoAiInvokeError } from "./kairo-ai-runtime.service";
import { handleEditorToolRequest, type EditorBridgeTarget } from "./kairo-ai-editor-bridge";
import type { EditorDocument } from "@/features/editor/types";

describe("kairo-ai-bridge validation", () => {
  it("accepts a valid ai-to-kairo envelope", () => {
    const envelope = {
      protocol: KAIRO_AI_BRIDGE_PROTOCOL,
      version: KAIRO_AI_BRIDGE_VERSION,
      direction: "ai-to-kairo",
      payload: { type: "webviewDidLaunch" },
    };
    expect(isValidKairoAiEnvelope(envelope, "ai-to-kairo")).toBe(true);
  });

  it("rejects envelopes with wrong protocol, version, direction, or payload", () => {
    expect(isValidKairoAiEnvelope(null)).toBe(false);
    expect(
      isValidKairoAiEnvelope({
        protocol: "other",
        version: 1,
        direction: "ai-to-kairo",
        payload: { type: "x" },
      })
    ).toBe(false);
    expect(
      isValidKairoAiEnvelope({
        protocol: KAIRO_AI_BRIDGE_PROTOCOL,
        version: 2,
        direction: "ai-to-kairo",
        payload: { type: "x" },
      })
    ).toBe(false);
    expect(
      isValidKairoAiEnvelope({
        protocol: KAIRO_AI_BRIDGE_PROTOCOL,
        version: 1,
        direction: "kairo-to-ai",
        payload: { type: "x" },
      })
    ).toBe(false);
    expect(
      isValidKairoAiEnvelope({
        protocol: KAIRO_AI_BRIDGE_PROTOCOL,
        version: 1,
        direction: "ai-to-kairo",
        payload: { notType: 123 },
      })
    ).toBe(false);
  });

  it("rejects MessageEvents from unexpected source or origin", () => {
    const mockSource = {} as Window;
    const otherSource = {} as Window;
    const validData = {
      protocol: KAIRO_AI_BRIDGE_PROTOCOL,
      version: KAIRO_AI_BRIDGE_VERSION,
      direction: "ai-to-kairo",
      payload: { type: "webviewDidLaunch" },
    };

    expect(
      parseKairoAiMessageEvent(
        { source: otherSource, origin: "http://localhost:3000", data: validData } as MessageEvent,
        mockSource,
        "http://localhost:3000"
      )
    ).toBeNull();

    expect(
      parseKairoAiMessageEvent(
        { source: mockSource, origin: "https://evil.example", data: validData } as MessageEvent,
        mockSource,
        "http://localhost:3000"
      )
    ).toBeNull();

    const parsed = parseKairoAiMessageEvent(
      { source: mockSource, origin: "http://localhost:3000", data: validData } as MessageEvent,
      mockSource,
      "http://localhost:3000"
    );
    expect(parsed?.payload.type).toBe("webviewDidLaunch");
  });

  it("creates valid kairo-to-ai envelopes and empty non-fabricated bootstrap state", () => {
    const env = createKairoToAiEnvelope({ type: "kairo:theme", theme: "dark" });
    expect(isValidKairoAiEnvelope(env, "kairo-to-ai")).toBe(true);

    const bootstrap = createEmptyIdleBootstrapState();
    expect(bootstrap.type).toBe("state");
    const state = bootstrap.state as Record<string, unknown>;
    expect(state.didHydrateState).toBe(true);
    expect(state.clineMessages).toEqual([]);
    expect(state.taskHistory).toEqual([]);
    expect(state.mcpServers).toEqual([]);
  });

  it("sanitizes legacy upstream URLs to Kairo repository", () => {
    expect(sanitizeExternalAiUrl("https://github.com/RooCodeInc/Roo-Code/issues/new")).toBe(
      "https://github.com/Aatharva-Gurav/kairo-ide"
    );
    expect(sanitizeExternalAiUrl("https://docs.roocode.com/getting-started")).toBe(
      "https://github.com/Aatharva-Gurav/kairo-ide"
    );
    expect(sanitizeExternalAiUrl("https://example.com/docs")).toBe("https://example.com/docs");
  });

  it("parses structured JSON and plain-text Tauri invoke errors truthfully", () => {
    const structured = parseKairoAiInvokeError(
      JSON.stringify({
        code: "CAPABILITY_UNAVAILABLE",
        message: "Kairo AI agent runtime is unavailable.",
      })
    );
    expect(structured.code).toBe("CAPABILITY_UNAVAILABLE");
    expect(structured.message).toContain("Kairo AI");

    const plain = parseKairoAiInvokeError(new Error("Connection closed"));
    expect(plain.code).toBe("RUNTIME_ERROR");
    expect(plain.message).toBe("Connection closed");
  });

  it("handles webviewDidLaunch gating, dedup, restart re-launch, and real-state protection", () => {
    const readyStatus: KairoAiRuntimeStatus = {
      ...INITIAL_KAIRO_AI_RUNTIME_STATUS,
      state: "ready",
      pid: 1001,
      startedAt: 5000,
      capabilities: {
        ...INITIAL_KAIRO_AI_RUNTIME_STATUS.capabilities,
        protocolHost: true,
        agentHostReady: true,
        agentExecution: true,
      },
    };
    const restartedStatus: KairoAiRuntimeStatus = {
      ...readyStatus,
      pid: 2002,
      startedAt: 9000,
    };

    expect(getRuntimeGenerationKey(INITIAL_KAIRO_AI_RUNTIME_STATUS)).toBeNull();
    expect(
      shouldSendWebviewLaunch({
        isTauri: true,
        iframeReady: true,
        status: INITIAL_KAIRO_AI_RUNTIME_STATUS,
        launchedGeneration: null,
        launchInFlight: false,
      }).shouldSend
    ).toBe(false);

    const first = shouldSendWebviewLaunch({
      isTauri: true,
      iframeReady: true,
      status: readyStatus,
      launchedGeneration: null,
      launchInFlight: false,
    });
    expect(first.shouldSend).toBe(true);
    expect(first.generationKey).toBe("1001:5000");

    expect(
      shouldSendWebviewLaunch({
        isTauri: true,
        iframeReady: true,
        status: readyStatus,
        launchedGeneration: null,
        launchInFlight: true,
      }).shouldSend
    ).toBe(false);
    expect(
      shouldSendWebviewLaunch({
        isTauri: true,
        iframeReady: true,
        status: readyStatus,
        launchedGeneration: "1001:5000",
        launchInFlight: false,
      }).shouldSend
    ).toBe(false);

    const restarted = shouldSendWebviewLaunch({
      isTauri: true,
      iframeReady: true,
      status: restartedStatus,
      launchedGeneration: "1001:5000",
      launchInFlight: false,
    });
    expect(restarted.shouldSend).toBe(true);
    expect(restarted.generationKey).toBe("2002:9000");

    expect(shouldPostEmptyBootstrapState(false)).toBe(true);
    expect(shouldPostEmptyBootstrapState(true)).toBe(false);
  });
});

describe("kairo-ai-editor-bridge", () => {
  function makeDoc(overrides: Partial<EditorDocument> = {}): EditorDocument {
    return {
      id: "C:/ws/src/index.ts",
      path: "C:/ws/src/index.ts",
      title: "index.ts",
      language: "typescript",
      content: "const a = 1;",
      savedContent: "const a = 1;",
      isDirty: false,
      readonly: false,
      ...overrides,
    };
  }

  function makeEditor(doc: EditorDocument | null): EditorBridgeTarget & {
    updates: Array<{ path: string; content: string }>;
    saves: string[];
  } {
    const updates: Array<{ path: string; content: string }> = [];
    const saves: string[] = [];
    return {
      activeDocument: doc,
      documents: doc ? [doc] : [],
      updates,
      saves,
      openDocument: async (filePath) => makeDoc({ id: filePath, path: filePath }),
      updateContent: (path, content) => {
        updates.push({ path, content });
      },
      saveDocument: async (filePath) => {
        if (filePath) saves.push(filePath);
        return true;
      },
    };
  }

  it("reads active document and opens files", async () => {
    const editor = makeEditor(makeDoc());
    const active = await handleEditorToolRequest(
      { requestId: "r1", tool: "editor.get_active", args: {} },
      editor
    );
    expect(active.ok).toBe(true);
    expect((active.result as { activeDocument: { path: string } }).activeDocument.path).toBe(
      "C:/ws/src/index.ts"
    );

    const opened = await handleEditorToolRequest(
      { requestId: "r2", tool: "editor.open_file", args: { path: "C:/ws/src/new.ts" } },
      editor
    );
    expect(opened.ok).toBe(true);
  });

  it("protects dirty and closed documents on editor.update_content", async () => {
    const emptyEditor = makeEditor(null);
    const missing = await handleEditorToolRequest(
      {
        requestId: "r3",
        tool: "editor.update_content",
        args: { path: "C:/ws/src/index.ts", content: "new" },
      },
      emptyEditor
    );
    expect(missing.ok).toBe(false);
    expect(missing.error?.code).toBe("DOCUMENT_NOT_OPEN");

    const dirtyEditor = makeEditor(makeDoc({ isDirty: true }));
    const conflict = await handleEditorToolRequest(
      {
        requestId: "r4",
        tool: "editor.update_content",
        args: { path: "C:/ws/src/index.ts", content: "new" },
      },
      dirtyEditor
    );
    expect(conflict.ok).toBe(false);
    expect(conflict.error?.code).toBe("DIRTY_DOCUMENT_CONFLICT");

    const forced = await handleEditorToolRequest(
      {
        requestId: "r5",
        tool: "editor.update_content",
        args: { path: "C:/ws/src/index.ts", content: "new", allowOverwriteDirty: true },
      },
      dirtyEditor
    );
    expect(forced.ok).toBe(true);
    expect(dirtyEditor.updates).toEqual([{ path: "C:/ws/src/index.ts", content: "new" }]);
  });

  it("saves open document and rejects unknown editor tools", async () => {
    const editor = makeEditor(makeDoc());
    const saved = await handleEditorToolRequest(
      { requestId: "r6", tool: "editor.save_document", args: {} },
      editor
    );
    expect(saved.ok).toBe(true);
    expect(editor.saves).toEqual(["C:/ws/src/index.ts"]);

    const unknown = await handleEditorToolRequest(
      { requestId: "r7", tool: "editor.delete_everything", args: {} },
      editor
    );
    expect(unknown.ok).toBe(false);
    expect(unknown.error?.code).toBe("UNSUPPORTED_TOOL");
  });
});
