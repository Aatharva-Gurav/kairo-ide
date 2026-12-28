"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, RefreshCw } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import { useSettings } from "@/features/settings/store";
import { useEditor } from "@/features/editor/store";
import { useFileExplorer } from "@/features/file-explorer/store";
import { isDarkTheme } from "@/features/theme";
import { isTauriEnvironment } from "@/lib/tauri-ipc";
import {
  createEmptyIdleBootstrapState,
  parseKairoAiMessageEvent,
  postToKairoAiIframe,
  sanitizeExternalAiUrl,
  shouldPostEmptyBootstrapState,
  shouldSendWebviewLaunch,
  syncKairoAiTheme,
} from "../services/kairo-ai-bridge";
import { handleEditorToolRequest } from "../services/kairo-ai-editor-bridge";
import {
  KairoAiInteractionHost,
  handleClipboardToolRequest,
  isUiBridgeTool,
  type PendingUiInteraction,
} from "./kairo-ai-interaction-host";
import {
  kairoAiSendMessage,
  kairoAiSendToolResult,
  listenKairoAiEditorRequests,
  listenKairoAiFsChanged,
  listenKairoAiMessages,
  parseKairoAiInvokeError,
} from "../services/kairo-ai-runtime.service";
import { useKairoAiPanel } from "../store";

export function KairoAiIframeHost() {
  const { settings } = useSettings();
  const { isResizing: sidebarResizing } = useSidebar();
  const editor = useEditor();
  const fileExplorer = useFileExplorer();
  const { runtimeStatus, setRuntimeNotice } = useKairoAiPanel();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const editorRef = useRef(editor);
  const fileExplorerRef = useRef(fileExplorer);
  const runtimeStatusRef = useRef(runtimeStatus);
  const launchedGenerationRef = useRef<string | null>(null);
  const launchInFlightRef = useRef(false);
  const iframeWantsLaunchRef = useRef(false);
  const hasReceivedRealStateRef = useRef(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [uiQueue, setUiQueue] = useState<PendingUiInteraction[]>([]);

  useEffect(() => {
    runtimeStatusRef.current = runtimeStatus;
  }, [runtimeStatus]);

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    fileExplorerRef.current = fileExplorer;
  }, [fileExplorer]);

  const sendWebviewLaunchIfReady = useCallback(async () => {
    const decision = shouldSendWebviewLaunch({
      isTauri: isTauriEnvironment(),
      iframeReady: isLoaded || iframeWantsLaunchRef.current,
      status: runtimeStatusRef.current,
      launchedGeneration: launchedGenerationRef.current,
      launchInFlight: launchInFlightRef.current,
    });
    if (!decision.shouldSend || !decision.generationKey) return;

    launchInFlightRef.current = true;
    try {
      await kairoAiSendMessage({ type: "webviewDidLaunch" });
      launchedGenerationRef.current = decision.generationKey;
    } catch (err) {
      const parsed = parseKairoAiInvokeError(err);
      console.error("[KairoAiIframeHost] Failed to deliver webviewDidLaunch:", parsed);
      setRuntimeNotice({
        code: parsed.code,
        actionType: "webviewDidLaunch",
        message: parsed.message,
      });
    } finally {
      launchInFlightRef.current = false;
    }
  }, [isLoaded, setRuntimeNotice]);

  // Reset launch tracking when runtime stops/restarts so a new generation re-launches cleanly.
  useEffect(() => {
    if (
      runtimeStatus.state === "stopped" ||
      runtimeStatus.state === "starting" ||
      runtimeStatus.state === "handshaking"
    ) {
      launchedGenerationRef.current = null;
      return;
    }
    void sendWebviewLaunchIfReady();
  }, [
    runtimeStatus.state,
    runtimeStatus.pid,
    runtimeStatus.startedAt,
    runtimeStatus.capabilities.agentExecution,
    isLoaded,
    sendWebviewLaunchIfReady,
  ]);

  const currentTheme: "dark" | "light" = isDarkTheme(settings.appearance.theme) ? "dark" : "light";
  const [initialTheme] = useState<"dark" | "light">(() => currentTheme);

  const currentThemeRef = useRef<"dark" | "light">(currentTheme);
  useEffect(() => {
    currentThemeRef.current = currentTheme;
    if (isLoaded) {
      syncKairoAiTheme(iframeRef.current, currentTheme);
    }
  }, [currentTheme, isLoaded]);

  // Subscribe once to genuine backend ExtensionMessage events from Rust (`kairo-ai://message`).
  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    void (async () => {
      const fn = await listenKairoAiMessages((payload) => {
        if (payload.type === "state") {
          hasReceivedRealStateRef.current = true;
        }
        if (active && iframeRef.current) {
          postToKairoAiIframe(iframeRef.current, payload);
        }
      });
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    })();

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  // Subscribe once to validated Monaco editor tool requests from Rust (`kairo-ai://editor-request`).
  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    void (async () => {
      const fn = await listenKairoAiEditorRequests((request) => {
        if (!active) return;

        // Route clipboard and interactive UI dialogs through Kairo's trusted frontend.
        if (isUiBridgeTool(request.tool)) {
          if (request.tool === "env.clipboard_read" || request.tool === "env.clipboard_write") {
            void handleClipboardToolRequest(request).then((response) => {
              if (active) {
                void kairoAiSendToolResult(request.requestId, response).catch(() => {});
              }
            });
            return;
          }
          setUiQueue((prev) => [
            ...prev,
            {
              requestId: request.requestId,
              tool: request.tool as PendingUiInteraction["tool"],
              args: request.args,
              resolve: (response) => {
                if (active) {
                  void kairoAiSendToolResult(request.requestId, response).catch(() => {});
                }
              },
            },
          ]);
          return;
        }

        const current = editorRef.current;
        void handleEditorToolRequest(request, {
          activeDocument: current.activeDocument,
          documents: current.documents,
          openDocument: (filePath) => current.openDocument(filePath),
          updateContent: (filePath, content) => current.updateContent(filePath, content),
          saveDocument: (filePath) => current.saveDocument(filePath),
        }).then((response) => {
          if (active) {
            void kairoAiSendToolResult(request.requestId, response).catch(() => {});
          }
        });
      });
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    })();

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  // Refresh Kairo's Explorer whenever a native AI filesystem mutation succeeds (`kairo-ai://fs-changed`).
  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    void (async () => {
      const fn = await listenKairoAiFsChanged(() => {
        if (active) {
          void fileExplorerRef.current.refresh();
        }
      });
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    })();

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  // Forward validated outbound AI UI WebviewMessage envelopes through Tauri IPC.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const iframe = iframeRef.current;
      if (!iframe || typeof window === "undefined") return;

      const envelope = parseKairoAiMessageEvent(
        event,
        iframe.contentWindow,
        window.location.origin
      );
      if (!envelope) return;

      const rawPayload = envelope.payload;
      const payload =
        rawPayload.type === "openExternal" && typeof rawPayload.url === "string"
          ? { ...rawPayload, url: sanitizeExternalAiUrl(rawPayload.url) }
          : rawPayload;

      if (payload.type === "webviewDidLaunch") {
        // Hydrate a brand-new iframe with empty idle state only before real
        // backend state has arrived (never overwrite live backend state).
        syncKairoAiTheme(iframe, currentThemeRef.current);
        if (shouldPostEmptyBootstrapState(hasReceivedRealStateRef.current)) {
          postToKairoAiIframe(iframe, createEmptyIdleBootstrapState());
        }

        iframeWantsLaunchRef.current = true;
        if (isTauriEnvironment()) {
          void sendWebviewLaunchIfReady();
        }
        return;
      }

      if (!isTauriEnvironment()) {
        setRuntimeNotice({
          code: "BROWSER_MODE",
          actionType: payload.type,
          message: "Desktop runtime host is unavailable in standalone browser mode.",
        });
        return;
      }

      void kairoAiSendMessage(payload).catch((err) => {
        const parsed = parseKairoAiInvokeError(err);
        setRuntimeNotice({
          code: parsed.code,
          actionType: payload.type,
          message: parsed.message,
        });
      });
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [setRuntimeNotice, sendWebviewLaunchIfReady]);

  const handleLoad = useCallback(() => {
    setIsLoaded(true);
    setHasError(false);
    syncKairoAiTheme(iframeRef.current, currentThemeRef.current);
  }, []);

  const handleError = useCallback(() => {
    setHasError(true);
    setIsLoaded(false);
  }, []);

  const handleRetry = useCallback(() => {
    setHasError(false);
    setIsLoaded(false);
    iframeWantsLaunchRef.current = false;
    hasReceivedRealStateRef.current = false;
    launchedGenerationRef.current = null;
    setReloadKey((k) => k + 1);
  }, []);

  if (hasError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center text-xs text-muted-foreground">
        <AlertCircle className="size-6 text-destructive" />
        <p className="font-medium text-foreground">Unable to load Kairo AI UI</p>
        <p>Ensure static assets exist at <code>/kairo-ai/index.html</code>.</p>
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent cursor-pointer"
        >
          <RefreshCw className="size-3.5" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full flex-1 min-h-0 overflow-hidden">
      {!isLoaded && (
        <div
          className="absolute inset-0 z-10 flex items-center justify-center text-xs text-muted-foreground"
          style={{
            backgroundColor: currentTheme === "dark" ? "#18181b" : "#f4f4f5",
          }}
        >
          Loading Kairo AI…
        </div>
      )}
      <iframe
        key={reloadKey}
        ref={iframeRef}
        src={`/kairo-ai/index.html?theme=${initialTheme}`}
        title="Kairo AI Assistant"
        onLoad={handleLoad}
        onError={handleError}
        className="h-full w-full border-0 block"
        style={{
          pointerEvents: sidebarResizing ? "none" : "auto",
          backgroundColor: currentTheme === "dark" ? "#18181b" : "#f4f4f5",
        }}
      />
      {typeof document !== "undefined" &&
        uiQueue.length > 0 &&
        createPortal(
          <KairoAiInteractionHost
            pending={uiQueue[0] ?? null}
            onDone={() => setUiQueue((prev) => prev.slice(1))}
          />,
          document.body
        )}
    </div>
  );
}
