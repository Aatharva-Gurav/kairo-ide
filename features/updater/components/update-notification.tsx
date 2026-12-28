"use client";

import React from "react";
import { Download, RefreshCw, RotateCw, Sparkles, X, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TextShimmer } from "@/components/ui/text-shimmer";
import { useUpdaterOptional } from "../store";

import type { UpdateErrorCode } from "../types";

export function getUpdateErrorTitle(code?: UpdateErrorCode): string {
  switch (code) {
    case "INVALID_SIGNATURE":
      return "Update Verification Failed";
    case "DOWNLOAD_INTERRUPTED":
      return "Update Download Failed";
    case "INSTALL_FAILED":
      return "Update Installation Failed";
    case "RELAUNCH_FAILED":
      return "Restart Failed";
    default:
      return "Update Check Failed";
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function UpdateNotification() {
  const updater = useUpdaterOptional();
  if (!updater) return null;

  const {
    state,
    isDismissed,
    lastCheckMode,
    downloadUpdate,
    installAndRestart,
    checkForUpdates,
    dismissNotification,
  } = updater;

  if (isDismissed) return null;

  const isVisible =
    state.status === "update-available" ||
    state.status === "downloading" ||
    state.status === "downloaded" ||
    state.status === "installing" ||
    state.status === "restarting" ||
    (state.status === "error" && lastCheckMode === "manual");

  if (!isVisible) return null;

  const { availableUpdate, progress, error, status } = state;

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="Application Update Notification"
      className="fixed bottom-9 right-4 z-40 w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border border-border/80 bg-card/95 backdrop-blur-md p-4 shadow-2xl ring-1 ring-black/5 dark:ring-white/10 text-card-foreground animate-in fade-in-0 slide-in-from-bottom-2 duration-180"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
          {status === "error" ? (
            <AlertTriangle className="size-4 text-destructive" />
          ) : status === "downloading" ? (
            <Download className="size-4 animate-pulse" />
          ) : status === "installing" || status === "restarting" ? (
            <RefreshCw className="size-4 animate-spin" />
          ) : (
            <Sparkles className="size-4" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-xs font-semibold text-foreground leading-snug">
              {status === "update-available" && availableUpdate ? (
                `Kairo IDE v${availableUpdate.version} Available`
              ) : status === "downloading" ? (
                <TextShimmer
                  as="span"
                  duration={1.6}
                  className="[--base-color:var(--muted-foreground)] [--base-gradient-color:var(--foreground)] dark:[--base-color:var(--muted-foreground)] dark:[--base-gradient-color:var(--foreground)]"
                >
                  Downloading Update...
                </TextShimmer>
              ) : status === "downloaded" ? (
                "Update Ready to Install"
              ) : status === "installing" ? (
                <TextShimmer
                  as="span"
                  duration={1.6}
                  className="[--base-color:var(--muted-foreground)] [--base-gradient-color:var(--foreground)] dark:[--base-color:var(--muted-foreground)] dark:[--base-gradient-color:var(--foreground)]"
                >
                  Installing Update...
                </TextShimmer>
              ) : status === "restarting" ? (
                <TextShimmer
                  as="span"
                  duration={1.6}
                  className="[--base-color:var(--muted-foreground)] [--base-gradient-color:var(--foreground)] dark:[--base-color:var(--muted-foreground)] dark:[--base-gradient-color:var(--foreground)]"
                >
                  Restarting Kairo IDE...
                </TextShimmer>
              ) : (
                getUpdateErrorTitle(error?.code)
              )}
            </h4>

            {status !== "installing" && status !== "restarting" && (
              <button
                type="button"
                onClick={dismissNotification}
                aria-label="Dismiss update notification"
                className="text-muted-foreground hover:text-foreground rounded-md p-0.5 transition-colors cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {status === "update-available" && availableUpdate && (
            <>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed line-clamp-3 whitespace-pre-line">
                {availableUpdate.body?.trim() ||
                  `A new release (v${availableUpdate.version}) is ready to download.`}
              </p>
              <div className="mt-3 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={dismissNotification}
                  className="rounded-lg cursor-pointer"
                >
                  Later
                </Button>
                <Button
                  type="button"
                  size="xs"
                  onClick={() => void downloadUpdate()}
                  className="rounded-lg cursor-pointer font-medium"
                >
                  <Download className="size-3 mr-1" />
                  Download Update
                </Button>
              </div>
            </>
          )}

          {status === "downloading" && (
            <div className="mt-2 space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                {progress.isIndeterminate || progress.percentage === null ? (
                  <div className="h-full w-1/3 rounded-full bg-primary animate-pulse" />
                ) : (
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-150"
                    style={{ width: `${progress.percentage}%` }}
                  />
                )}
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                <span>
                  {formatBytes(progress.downloadedBytes)}
                  {progress.totalBytes !== null ? ` / ${formatBytes(progress.totalBytes)}` : ""}
                </span>
                <span>
                  {progress.percentage !== null ? `${progress.percentage}%` : "Downloading"}
                </span>
              </div>
            </div>
          )}

          {status === "downloaded" && (
            <>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                {availableUpdate
                  ? `v${availableUpdate.version} has been downloaded and verified.`
                  : "The update has been downloaded and verified."}{" "}
                Restart Kairo IDE to apply it.
              </p>
              <div className="mt-3 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={dismissNotification}
                  className="rounded-lg cursor-pointer"
                >
                  Later
                </Button>
                <Button
                  type="button"
                  size="xs"
                  onClick={() => void installAndRestart()}
                  className="rounded-lg cursor-pointer font-medium"
                >
                  <RotateCw className="size-3 mr-1" />
                  Restart Now
                </Button>
              </div>
            </>
          )}

          {(status === "installing" || status === "restarting") && (
            <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
              Please wait while Kairo IDE completes the update.
            </p>
          )}

          {status === "error" && error && (
            <>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                {error.message}
              </p>
              <div className="mt-3 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={dismissNotification}
                  className="rounded-lg cursor-pointer"
                >
                  Dismiss
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => void checkForUpdates()}
                  className="rounded-lg cursor-pointer"
                >
                  Try Again
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
