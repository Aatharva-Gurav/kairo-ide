"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { isTauriEnvironment } from "@/lib/tauri-ipc";
import { getSafeLocalStorage } from "@/lib/storage";
import { ideEvents } from "@/lib/events";
import { useWorkspaceOptional } from "@/features/workspace/store";
import { TerminalIpcService } from "@/features/terminal/services/terminal-ipc.service";
import { UpdaterService } from "./services/updater.service";
import type { UpdateInfo, UpdaterState } from "./types";

export type UpdateCheckMode = "manual" | "background";

export interface UpdaterContextValue {
  state: UpdaterState;
  isDismissed: boolean;
  lastCheckMode: UpdateCheckMode;
  checkForUpdates: () => Promise<UpdateInfo | null>;
  downloadUpdate: () => Promise<boolean>;
  installAndRestart: () => Promise<boolean>;
  registerBeforeRestartHook: (hook: () => Promise<boolean>) => () => void;
  dismissNotification: () => void;
  showNotification: () => void;
}

const UpdaterContext = createContext<UpdaterContextValue | null>(null);

export function UpdaterProvider({ children }: { children: React.ReactNode }) {
  const workspace = useWorkspaceOptional();
  const workspaceRef = useRef(workspace);
  useEffect(() => {
    workspaceRef.current = workspace;
  }, [workspace]);

  const [state, setState] = useState<UpdaterState>(() => UpdaterService.getState());
  const [isDismissed, setIsDismissed] = useState(false);
  const [lastCheckMode, setLastCheckMode] = useState<UpdateCheckMode>("background");
  const beforeRestartHooksRef = useRef<Set<() => Promise<boolean>>>(new Set());

  const registerBeforeRestartHook = useCallback((hook: () => Promise<boolean>) => {
    beforeRestartHooksRef.current.add(hook);
    return () => {
      beforeRestartHooksRef.current.delete(hook);
    };
  }, []);

  useEffect(() => {
    const unsubscribe = UpdaterService.subscribe((nextState) => {
      setState(nextState);
    });

    const unsubCheckEvent = ideEvents.on("updater:check", () => {
      setLastCheckMode("manual");
      setIsDismissed(false);
      void UpdaterService.checkForUpdates();
    });

    void UpdaterService.getCurrentVersion();

    let timer: ReturnType<typeof setTimeout> | null = null;
    if (isTauriEnvironment() && process.env.NODE_ENV !== "development") {
      timer = setTimeout(() => {
        setLastCheckMode("background");
        void UpdaterService.checkForUpdates();
      }, 3000);
    }

    return () => {
      unsubscribe();
      unsubCheckEvent();
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, []);

  const checkForUpdates = useCallback(async () => {
    setLastCheckMode("manual");
    setIsDismissed(false);
    return await UpdaterService.checkForUpdates();
  }, []);

  const downloadUpdate = useCallback(async () => {
    setLastCheckMode("manual");
    setIsDismissed(false);
    return await UpdaterService.downloadUpdate();
  }, []);

  const installAndRestart = useCallback(async () => {
    setLastCheckMode("manual");
    setIsDismissed(false);

    // 1. Run pre-restart hooks (e.g. persist editor tabs/split state)
    for (const hook of beforeRestartHooksRef.current) {
      try {
        const canProceed = await hook();
        if (!canProceed) {
          return false;
        }
      } catch (err) {
        console.error("[UpdaterProvider] Error in beforeRestartHook:", err);
        return false;
      }
    }

    // 2. Close active workspace using existing lifecycle (dirty-file check + cleanup)
    //    while preserving kairo:last_active_workspace for automatic restore on relaunch.
    const currentWorkspace = workspaceRef.current;
    if (currentWorkspace?.activeWorkspace) {
      const closed = await currentWorkspace.closeWorkspaceForUpdate();
      if (!closed) {
        getSafeLocalStorage()?.removeItem("kairo:updater_restore_session");
        return false;
      }
    }

    // 3. Stop app-owned terminal PTY processes on Windows (or before relaunch)
    //    so child shells do not hold file locks during installer execution.
    const isWindows =
      typeof navigator !== "undefined" && navigator.userAgent.toLowerCase().includes("windows");
    if (isWindows) {
      await TerminalIpcService.killAll().catch((err: unknown) => {
        console.warn("[UpdaterProvider] Failed to stop terminal sessions before install:", err);
      });
    }

    // On Windows, update.install({ restartAfterInstall: true }) launches the NSIS/MSI installer
    // which handles exiting and restarting the app directly.
    const installed = await UpdaterService.installUpdate(isWindows);
    if (!installed) {
      getSafeLocalStorage()?.removeItem("kairo:updater_restore_session");
      return false;
    }
    if (!isWindows) {
      await TerminalIpcService.killAll().catch(() => {});
      await UpdaterService.relaunchApp();
    }
    return installed;
  }, []);

  const dismissNotification = useCallback(() => {
    setIsDismissed(true);
  }, []);

  const showNotification = useCallback(() => {
    setIsDismissed(false);
  }, []);

  const value = useMemo<UpdaterContextValue>(
    () => ({
      state,
      isDismissed,
      lastCheckMode,
      checkForUpdates,
      downloadUpdate,
      installAndRestart,
      registerBeforeRestartHook,
      dismissNotification,
      showNotification,
    }),
    [
      state,
      isDismissed,
      lastCheckMode,
      checkForUpdates,
      downloadUpdate,
      installAndRestart,
      registerBeforeRestartHook,
      dismissNotification,
      showNotification,
    ]
  );

  return <UpdaterContext.Provider value={value}>{children}</UpdaterContext.Provider>;
}

export function useUpdater(): UpdaterContextValue {
  const ctx = useContext(UpdaterContext);
  if (!ctx) {
    throw new Error("useUpdater must be used within an UpdaterProvider");
  }
  return ctx;
}

export function useUpdaterOptional(): UpdaterContextValue | null {
  return useContext(UpdaterContext);
}
