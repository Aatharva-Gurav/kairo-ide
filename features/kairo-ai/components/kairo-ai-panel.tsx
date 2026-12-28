"use client";

import React from "react";
import { Info, RefreshCw, Square, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useKairoAiPanel } from "../store";
import { KairoAiIframeHost } from "./kairo-ai-iframe-host";
import type { KairoAiRuntimeStatus } from "../types/runtime";

function getRuntimeStatusLabel(status: KairoAiRuntimeStatus): {
  label: string;
  tone: "ready" | "pending" | "error" | "idle";
} {
  switch (status.state) {
    case "starting":
      return { label: "Starting…", tone: "pending" };
    case "handshaking":
      return { label: "Handshaking…", tone: "pending" };
    case "stopping":
      return { label: "Stopping…", tone: "pending" };
    case "ready":
      if (status.capabilities.taskExecuting) {
        return { label: "Task executing", tone: "ready" };
      }
      if (status.capabilities.agentExecution && status.capabilities.providerReady) {
        return { label: "Provider connected", tone: "ready" };
      }
      if (status.capabilities.agentExecution && status.capabilities.providerConfigured) {
        return { label: "Provider unverified", tone: "pending" };
      }
      if (status.capabilities.agentExecution) {
        return { label: "Agent ready · No provider", tone: "pending" };
      }
      if (status.capabilities.agentHostReady) {
        return { label: "Host active · Init pending", tone: "pending" };
      }
      return { label: "Host ready · Agent unavailable", tone: "pending" };
    case "busy":
      return { label: "Busy", tone: "ready" };
    case "error":
      return { label: "Runtime error", tone: "error" };
    case "stopped":
    default:
      return { label: "Runtime stopped", tone: "idle" };
  }
}

/**
 * Compact Kairo AI view embedded inside Kairo's right-side AppSidebar.
 * Renders a minimal runtime status strip above the isolated React 18 AI UI iframe.
 */
export function KairoAiSidebarView() {
  const {
    runtimeStatus,
    runtimeNotice,
    restartRuntime,
    stopRuntime,
    setRuntimeNotice,
  } = useKairoAiPanel();

  const statusInfo = getRuntimeStatusLabel(runtimeStatus);
  const canStop =
    runtimeStatus.state === "ready" ||
    runtimeStatus.state === "busy" ||
    runtimeStatus.state === "starting" ||
    runtimeStatus.state === "handshaking";

  return (
    <div className="flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-sidebar">
      {/* Compact runtime status strip */}
      <div className="flex h-7 shrink-0 items-center justify-between border-b border-sidebar-border/80 bg-sidebar/90 px-2.5 select-none">
        <span
          title={runtimeStatus.error ?? statusInfo.label}
          className={cn(
            "inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium truncate min-w-0",
            statusInfo.tone === "ready" && "bg-emerald-500/15 text-emerald-500",
            statusInfo.tone === "pending" && "bg-amber-500/15 text-amber-500",
            statusInfo.tone === "error" && "bg-destructive/15 text-destructive",
            statusInfo.tone === "idle" && "bg-muted text-muted-foreground"
          )}
        >
          <span
            className={cn(
              "size-1.5 rounded-full shrink-0",
              statusInfo.tone === "ready" && "bg-emerald-500",
              statusInfo.tone === "pending" && "bg-amber-500",
              statusInfo.tone === "error" && "bg-destructive",
              statusInfo.tone === "idle" && "bg-muted-foreground"
            )}
          />
          <span className="truncate">{statusInfo.label}</span>
        </span>

        <div className="flex items-center gap-0.5 shrink-0">
          {canStop && (
            <button
              type="button"
              onClick={() => void stopRuntime()}
              aria-label="Stop AI Runtime"
              title="Stop AI Runtime"
              className="flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground cursor-pointer transition-colors"
            >
              <Square className="size-2.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void restartRuntime()}
            aria-label="Restart AI Runtime"
            title="Restart AI Runtime"
            className="flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground cursor-pointer transition-colors"
          >
            <RefreshCw className="size-3" />
          </button>
        </div>
      </div>

      {/* Truthful runtime error / capability notice */}
      {runtimeNotice && (
        <div className="flex shrink-0 items-start gap-1.5 border-b border-sidebar-border/80 bg-muted/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
          <Info className="mt-0.5 size-3 shrink-0 text-primary" />
          <div className="flex-1 min-w-0">
            <span className="font-medium text-foreground">{runtimeNotice.code}</span>
            {runtimeNotice.actionType && (
              <>
                {" "}
                <code className="rounded bg-background px-1 py-0.5 text-[10px]">
                  {runtimeNotice.actionType}
                </code>
              </>
            )}
            <span className="block mt-0.5 break-words">{runtimeNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setRuntimeNotice(null)}
            aria-label="Dismiss notice"
            className="shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="size-3" />
          </button>
        </div>
      )}

      {/* Isolated Kairo AI React 18 frontend */}
      <KairoAiIframeHost />
    </div>
  );
}
