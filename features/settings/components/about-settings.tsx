"use client";

import React from "react";
import { KairoBrandIcon } from "@/components/kairo-brand-icon";
import { Button } from "@/components/ui/button";
import { useSettings } from "../store";
import { getAppVersion, getMonacoVersion } from "@/lib/app-metadata";
import { ideEvents } from "@/lib/events";
import { useUpdaterOptional } from "@/features/updater/store";
import { formatBytes, getUpdateErrorTitle } from "@/features/updater/components/update-notification";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  RefreshCw,
  RotateCw,
  Sparkles,
} from "lucide-react";

export function AboutSettings() {
  const { settings, closeSettings } = useSettings();
  const updater = useUpdaterOptional();
  const appVersion = updater?.state.currentVersion || getAppVersion();
  const monacoVersion = getMonacoVersion();

  const status = updater?.state.status ?? "idle";
  const availableUpdate = updater?.state.availableUpdate ?? null;
  const progress = updater?.state.progress;
  const error = updater?.state.error;
  const isBusy =
    status === "checking" ||
    status === "downloading" ||
    status === "installing" ||
    status === "restarting";

  const handleCheckUpdates = () => {
    void updater?.checkForUpdates();
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="pb-3.5 border-b border-border/60">
        <h2 className="text-base font-semibold tracking-tight text-foreground">About Kairo IDE</h2>
        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
          Application version, runtime environment details, and update checks.
        </p>
      </div>

      {/* Identity Card */}
      <div className="rounded-2xl border border-border/60 bg-card/60 dark:bg-[#202020]/40 p-6 flex flex-col sm:flex-row items-center sm:items-start gap-5 shadow-xs">
        <div className="shrink-0">
          <KairoBrandIcon size={56} className="rounded-2xl shadow-lg" />
        </div>
        <div className="flex-1 text-center sm:text-left">
          <h3 className="text-base font-bold tracking-tight text-foreground">Kairo IDE</h3>
          <p className="text-xs text-primary font-mono font-medium mt-0.5">
            Version {appVersion} (Release Build)
          </p>
          <p className="text-xs text-muted-foreground mt-2.5 leading-relaxed max-w-lg">
            A high-performance, desktop code editor built with Next.js, React 19, Monaco Editor, and Tauri 2.
          </p>
        </div>
      </div>

      {/* Environment Details */}
      <div className="rounded-2xl border border-border/60 bg-muted/20 p-4 text-xs text-muted-foreground font-mono space-y-2">
        <div className="flex items-center justify-between py-0.5">
          <span>Architecture</span>
          <span className="text-foreground">Desktop Native (x86_64)</span>
        </div>
        <div className="flex items-center justify-between py-0.5 border-t border-border/40 pt-2">
          <span>UI Shell</span>
          <span className="text-foreground">Next.js 16 + Tailwind 4</span>
        </div>
        <div className="flex items-center justify-between py-0.5 border-t border-border/40 pt-2">
          <span>Editor Engine</span>
          <span className="text-foreground">Monaco Editor {monacoVersion}</span>
        </div>
        <div className="flex items-center justify-between py-0.5 border-t border-border/40 pt-2">
          <span>Active Theme</span>
          <span className="text-foreground capitalize">{settings.appearance.theme}</span>
        </div>
      </div>

      {/* Updates Section */}
      <div className="rounded-2xl border border-border/60 bg-card/60 dark:bg-[#202020]/40 p-5 flex flex-col gap-3 shadow-xs">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-xs font-semibold text-foreground">Updates</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Check if a newer release of Kairo IDE is available.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={isBusy || !updater}
            onClick={handleCheckUpdates}
            className="rounded-xl h-8 px-3 text-xs font-medium cursor-pointer shrink-0"
          >
            <RefreshCw className={`size-3.5 mr-1.5 ${status === "checking" ? "animate-spin" : ""}`} />
            {status === "checking" ? "Checking..." : "Check for Updates"}
          </Button>
        </div>

        {status === "up-to-date" && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/30 p-3 text-xs text-muted-foreground">
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 className="size-4 text-primary shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed min-w-0">
                <p className="font-medium text-foreground">Kairo IDE is Up to Date</p>
                <p className="mt-0.5">
                  You are running the latest version (v{appVersion}).
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                closeSettings();
                ideEvents.emit("docs:open", { sectionId: "release-notes" });
              }}
              className="rounded-xl h-8 px-3 text-xs font-medium cursor-pointer shrink-0"
            >
              <BookOpen className="size-3.5 mr-1.5" />
              Release Notes
            </Button>
          </div>
        )}

        {status === "update-available" && availableUpdate && (
          <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Sparkles className="size-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-foreground">
                    Version {availableUpdate.version} Available
                  </p>
                  {availableUpdate.body?.trim() && (
                    <p className="mt-1 text-muted-foreground whitespace-pre-line leading-relaxed max-h-32 overflow-y-auto">
                      {availableUpdate.body}
                    </p>
                  )}
                </div>
              </div>
              <Button
                size="sm"
                onClick={() => void updater?.downloadUpdate()}
                className="rounded-xl h-8 px-3 text-xs font-medium cursor-pointer shrink-0"
              >
                <Download className="size-3.5 mr-1.5" />
                Download Update
              </Button>
            </div>
          </div>
        )}

        {status === "downloading" && progress && (
          <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5 text-xs space-y-2">
            <div className="flex items-center justify-between text-foreground font-medium">
              <span>Downloading v{availableUpdate?.version ?? ""}...</span>
              <span className="font-mono text-muted-foreground">
                {progress.percentage !== null ? `${progress.percentage}%` : "Downloading"}
              </span>
            </div>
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
            <p className="text-[11px] font-mono text-muted-foreground">
              {formatBytes(progress.downloadedBytes)}
              {progress.totalBytes !== null ? ` / ${formatBytes(progress.totalBytes)}` : ""}
            </p>
          </div>
        )}

        {(status === "downloaded" || status === "installing" || status === "restarting") && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-xs">
            <div>
              <p className="font-semibold text-foreground">
                {status === "installing"
                  ? "Installing Update..."
                  : status === "restarting"
                    ? "Restarting Kairo IDE..."
                    : `Update v${availableUpdate?.version ?? ""} Ready`}
              </p>
              <p className="text-muted-foreground mt-0.5">
                Restart Kairo IDE to finish applying the update.
              </p>
            </div>
            <Button
              size="sm"
              disabled={status !== "downloaded"}
              onClick={() => void updater?.installAndRestart()}
              className="rounded-xl h-8 px-3 text-xs font-medium cursor-pointer shrink-0"
            >
              <RotateCw className="size-3.5 mr-1.5" />
              Restart to Update
            </Button>
          </div>
        )}

        {status === "error" && error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-muted-foreground">
            <AlertTriangle className="size-4 text-destructive shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">
              <p className="font-medium text-foreground">{getUpdateErrorTitle(error.code)}</p>
              <p className="mt-0.5">{error.message}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
