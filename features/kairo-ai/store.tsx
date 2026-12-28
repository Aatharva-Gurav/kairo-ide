"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useSidebar } from "@/components/ui/sidebar";
import { useWorkspace } from "@/features/workspace/store";
import { ideEvents } from "@/lib/events";
import { isTauriEnvironment } from "@/lib/tauri-ipc";
import {
  kairoAiGetStatus,
  kairoAiSetWorkspace,
  kairoAiStart,
  kairoAiStop,
  listenKairoAiStatus,
  parseKairoAiInvokeError,
} from "./services/kairo-ai-runtime.service";
import {
  INITIAL_KAIRO_AI_RUNTIME_STATUS,
  type KairoAiRuntimeStatus,
} from "./types/runtime";

export interface RuntimeNotice {
  code: string;
  message: string;
  actionType?: string;
}

interface KairoAiPanelContextValue {
  isOpen: boolean;
  hasEverOpened: boolean;
  isAiTabActive: boolean;
  runtimeStatus: KairoAiRuntimeStatus;
  runtimeNotice: RuntimeNotice | null;
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  markAiOpened: () => void;
  setAiTabActive: (active: boolean) => void;
  startRuntime: () => Promise<void>;
  stopRuntime: () => Promise<void>;
  restartRuntime: () => Promise<void>;
  setRuntimeNotice: (notice: RuntimeNotice | null) => void;
}

const KairoAiPanelContext = createContext<KairoAiPanelContextValue | null>(null);

export function KairoAiPanelProvider({ children }: { children: React.ReactNode }) {
  const { open: sidebarOpen, setOpen: setSidebarOpen } = useSidebar();
  const { activeWorkspace } = useWorkspace();
  const activeWorkspacePath = activeWorkspace?.rootPath ?? null;

  const [isAiTabActive, setIsAiTabActive] = useState(false);
  const [hasEverOpened, setHasEverOpened] = useState(false);
  const [runtimeStatus, setRuntimeStatus] = useState<KairoAiRuntimeStatus>(
    INITIAL_KAIRO_AI_RUNTIME_STATUS
  );
  const [runtimeNotice, setRuntimeNotice] = useState<RuntimeNotice | null>(null);

  const sidebarOpenRef = useRef(sidebarOpen);
  const aiTabActiveRef = useRef(isAiTabActive);
  const workspacePathRef = useRef<string | null>(activeWorkspacePath);
  const startAttemptedRef = useRef(false);
  const startingRef = useRef(false);
  const workspaceSyncSeqRef = useRef(0);
  const lastSyncedWorkspaceRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    sidebarOpenRef.current = sidebarOpen;
  }, [sidebarOpen]);

  useEffect(() => {
    aiTabActiveRef.current = isAiTabActive;
  }, [isAiTabActive]);

  useEffect(() => {
    workspacePathRef.current = activeWorkspacePath;
  }, [activeWorkspacePath]);

  const effectiveIsOpen = sidebarOpen && isAiTabActive;

  const markAiOpened = useCallback(() => {
    setHasEverOpened(true);
  }, []);

  const setAiTabActive = useCallback((active: boolean) => {
    setIsAiTabActive(active);
    if (active) {
      setHasEverOpened(true);
    }
  }, []);

  const syncWorkspaceToRuntime = useCallback(async (targetPath: string | null) => {
    if (!isTauriEnvironment()) return;
    const seq = ++workspaceSyncSeqRef.current;
    try {
      const updated = await kairoAiSetWorkspace(targetPath);
      if (seq !== workspaceSyncSeqRef.current) return;
      lastSyncedWorkspaceRef.current = updated.activeWorkspace ?? targetPath;
      setRuntimeStatus(updated);
    } catch (err) {
      if (seq !== workspaceSyncSeqRef.current) return;
      const parsed = parseKairoAiInvokeError(err);
      setRuntimeNotice({ code: parsed.code, message: parsed.message });
    }
  }, []);

  const startRuntime = useCallback(async () => {
    if (!isTauriEnvironment()) {
      setRuntimeNotice({
        code: "BROWSER_MODE",
        message: "Desktop runtime host requires Tauri. Showing idle UI preview.",
      });
      return;
    }
    if (startingRef.current) return;
    startingRef.current = true;
    const initialWorkspace = workspacePathRef.current;
    try {
      const next = await kairoAiStart(initialWorkspace);
      lastSyncedWorkspaceRef.current = next.activeWorkspace ?? initialWorkspace;
      setRuntimeStatus(next);
      setRuntimeNotice(null);

      // If the user switched workspaces while startup was in flight, perform
      // a single trailing workspace sync now that the sidecar is ready.
      const latestWorkspace = workspacePathRef.current;
      if (latestWorkspace !== (next.activeWorkspace ?? null)) {
        await syncWorkspaceToRuntime(latestWorkspace);
      }
    } catch (err) {
      const parsed = parseKairoAiInvokeError(err);
      setRuntimeStatus((prev) => ({
        ...prev,
        state: "error",
        error: parsed.message,
      }));
      setRuntimeNotice({ code: parsed.code, message: parsed.message });
    } finally {
      startingRef.current = false;
    }
  }, [syncWorkspaceToRuntime]);

  const stopRuntime = useCallback(async () => {
    // Invalidate any in-flight workspace sync results from before stop.
    workspaceSyncSeqRef.current += 1;
    lastSyncedWorkspaceRef.current = undefined;
    try {
      const next = await kairoAiStop();
      setRuntimeStatus(next);
    } catch (err) {
      const parsed = parseKairoAiInvokeError(err);
      setRuntimeNotice({ code: parsed.code, message: parsed.message });
    }
  }, []);

  const restartRuntime = useCallback(async () => {
    await stopRuntime();
    await startRuntime();
  }, [startRuntime, stopRuntime]);

  // Subscribe once to authoritative Rust runtime status events.
  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    void (async () => {
      try {
        const current = await kairoAiGetStatus();
        if (active) setRuntimeStatus(current);
      } catch {
        // ignore initial status fetch errors
      }
      const fn = await listenKairoAiStatus((status) => {
        if (active) setRuntimeStatus(status);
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

  // Lazy startup: start the managed runtime host when the AI tab first opens.
  useEffect(() => {
    if (hasEverOpened && !startAttemptedRef.current && isTauriEnvironment()) {
      startAttemptedRef.current = true;
      void startRuntime();
    }
  }, [hasEverOpened, startRuntime]);

  // Keep the Rust supervisor / sidecar synchronized with Kairo's authoritative workspace,
  // gated behind settled startup so we never race `startRuntime()` or duplicate initial sync.
  useEffect(() => {
    if (!isTauriEnvironment() || !hasEverOpened || startingRef.current) return;
    if (runtimeStatus.state !== "ready" && runtimeStatus.state !== "busy") return;
    if (
      lastSyncedWorkspaceRef.current === activeWorkspacePath &&
      (runtimeStatus.activeWorkspace ?? null) === activeWorkspacePath
    ) {
      return;
    }
    void syncWorkspaceToRuntime(activeWorkspacePath);
  }, [
    activeWorkspacePath,
    hasEverOpened,
    runtimeStatus.state,
    runtimeStatus.activeWorkspace,
    syncWorkspaceToRuntime,
  ]);

  const openPanel = useCallback(() => {
    setHasEverOpened(true);
    setIsAiTabActive(true);
    ideEvents.emit("sidebar:switch-tab", "ai");
    if (!sidebarOpenRef.current) {
      setSidebarOpen(true);
    }
  }, [setSidebarOpen]);

  const closePanel = useCallback(() => {
    if (sidebarOpenRef.current && aiTabActiveRef.current) {
      setSidebarOpen(false);
    }
  }, [setSidebarOpen]);

  const togglePanel = useCallback(() => {
    if (sidebarOpenRef.current && aiTabActiveRef.current) {
      setSidebarOpen(false);
    } else {
      setHasEverOpened(true);
      setIsAiTabActive(true);
      ideEvents.emit("sidebar:switch-tab", "ai");
      if (!sidebarOpenRef.current) {
        setSidebarOpen(true);
      }
    }
  }, [setSidebarOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        togglePanel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePanel]);

  return (
    <KairoAiPanelContext.Provider
      value={{
        isOpen: effectiveIsOpen,
        hasEverOpened,
        isAiTabActive,
        runtimeStatus,
        runtimeNotice,
        openPanel,
        closePanel,
        togglePanel,
        markAiOpened,
        setAiTabActive,
        startRuntime,
        stopRuntime,
        restartRuntime,
        setRuntimeNotice,
      }}
    >
      {children}
    </KairoAiPanelContext.Provider>
  );
}

export function useKairoAiPanel(): KairoAiPanelContextValue {
  const ctx = useContext(KairoAiPanelContext);
  if (!ctx) {
    throw new Error("useKairoAiPanel must be used within a KairoAiPanelProvider");
  }
  return ctx;
}

export function useKairoAiPanelOptional(): KairoAiPanelContextValue | null {
  return useContext(KairoAiPanelContext);
}
