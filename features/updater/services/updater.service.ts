import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import {
  check,
  type CheckOptions,
  type DownloadEvent,
  type DownloadOptions,
  type Update,
} from "@tauri-apps/plugin-updater";
import { getAppVersion } from "@/lib/app-metadata";
import { isTauriEnvironment } from "@/lib/tauri-ipc";
import type {
  UpdateDownloadProgress,
  UpdateError,
  UpdateErrorCode,
  UpdateInfo,
  UpdaterListener,
  UpdaterState,
  UpdateStatus,
} from "../types";

const INITIAL_PROGRESS: UpdateDownloadProgress = {
  downloadedBytes: 0,
  totalBytes: null,
  percentage: null,
  isIndeterminate: false,
  isComplete: false,
};

const VALID_TRANSITIONS: Record<UpdateStatus, readonly UpdateStatus[]> = {
  idle: ["checking", "error"],
  checking: ["up-to-date", "update-available", "error", "idle"],
  "up-to-date": ["checking", "idle"],
  "update-available": ["checking", "downloading", "error", "idle"],
  downloading: ["downloaded", "error"],
  downloaded: ["checking", "installing", "error", "idle"],
  installing: ["restarting", "error"],
  restarting: ["error"],
  error: ["checking", "downloading", "idle"],
};

function createInitialState(): UpdaterState {
  return {
    status: "idle",
    currentVersion: getAppVersion(),
    availableUpdate: null,
    progress: { ...INITIAL_PROGRESS },
    error: null,
    lastCheckedAt: null,
  };
}

/**
 * Maps raw updater/process exceptions into structured, user-safe UpdateError values.
 */
export function classifyUpdaterError(
  err: unknown,
  fallbackCode: UpdateErrorCode = "UNKNOWN"
): UpdateError {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      code: "OFFLINE",
      message: "You appear to be offline. Connect to the internet and try again.",
    };
  }

  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "An unexpected updater error occurred.";

  const lower = rawMessage.toLowerCase();
  // Strip URLs (e.g. ".../latest.json") so filename or host segments do not trigger metadata/platform rules.
  const textWithoutUrls = lower.replace(/https?:\/\/[^\s)"']+/g, " ");
  const isTlsError =
    textWithoutUrls.includes("tls") ||
    textWithoutUrls.includes("ssl") ||
    textWithoutUrls.includes("certificate") ||
    textWithoutUrls.includes("handshake");

  if (
    !isTlsError &&
    (textWithoutUrls.includes("signature") ||
      textWithoutUrls.includes("minisign") ||
      textWithoutUrls.includes("pubkey") ||
      textWithoutUrls.includes("key id") ||
      textWithoutUrls.includes("verify"))
  ) {
    return {
      code: "INVALID_SIGNATURE",
      message: "Update signature verification failed. The package was rejected for security.",
    };
  }

  if (
    textWithoutUrls.includes("unsupported") ||
    textWithoutUrls.includes("platform") ||
    textWithoutUrls.includes("target") ||
    textWithoutUrls.includes("not running inside tauri")
  ) {
    return {
      code: "UNSUPPORTED_PLATFORM",
      message: "In-app updates are not supported on this platform or runtime.",
    };
  }

  if (
    textWithoutUrls.includes("interrupt") ||
    textWithoutUrls.includes("aborted") ||
    textWithoutUrls.includes("broken pipe") ||
    textWithoutUrls.includes("unexpected eof") ||
    textWithoutUrls.includes("connection reset")
  ) {
    return {
      code: "DOWNLOAD_INTERRUPTED",
      message: "The update download was interrupted before completion.",
    };
  }

  if (
    textWithoutUrls.includes("could not fetch a valid release json") ||
    textWithoutUrls.includes("error sending request") ||
    textWithoutUrls.includes("network") ||
    textWithoutUrls.includes("timeout") ||
    textWithoutUrls.includes("timed out") ||
    textWithoutUrls.includes("dns") ||
    textWithoutUrls.includes("connect") ||
    textWithoutUrls.includes("reqwest") ||
    textWithoutUrls.includes("http") ||
    textWithoutUrls.includes("404") ||
    textWithoutUrls.includes("403") ||
    textWithoutUrls.includes("500") ||
    textWithoutUrls.includes("502") ||
    textWithoutUrls.includes("503") ||
    textWithoutUrls.includes("504") ||
    textWithoutUrls.includes("tls") ||
    textWithoutUrls.includes("ssl") ||
    textWithoutUrls.includes("certificate") ||
    textWithoutUrls.includes("handshake") ||
    textWithoutUrls.includes("proxy") ||
    textWithoutUrls.includes("unreachable") ||
    textWithoutUrls.includes("refused") ||
    textWithoutUrls.includes("offline") ||
    textWithoutUrls.includes("download request failed with status")
  ) {
    return {
      code: "NETWORK_ERROR",
      message: "Unable to reach the update server. Check your network connection and try again.",
    };
  }

  if (
    textWithoutUrls.includes("json") ||
    textWithoutUrls.includes("manifest") ||
    textWithoutUrls.includes("metadata") ||
    textWithoutUrls.includes("semver") ||
    textWithoutUrls.includes("deserialize") ||
    textWithoutUrls.includes("invalid version") ||
    textWithoutUrls.includes("error decoding response body") ||
    textWithoutUrls.includes("expected value") ||
    textWithoutUrls.includes("missing field") ||
    textWithoutUrls.includes("invalid type") ||
    textWithoutUrls.includes("unknown variant") ||
    textWithoutUrls.includes("unknown field") ||
    textWithoutUrls.includes("pub_date") ||
    textWithoutUrls.includes("field was not set") ||
    textWithoutUrls.includes("trailing characters") ||
    textWithoutUrls.includes("eof while parsing")
  ) {
    return {
      code: "INVALID_METADATA",
      message: "The update manifest from the release server is invalid.",
    };
  }

  if (fallbackCode === "INSTALL_FAILED" || lower.includes("install")) {
    return {
      code: "INSTALL_FAILED",
      message: "Failed to install the downloaded update.",
    };
  }

  if (fallbackCode === "RELAUNCH_FAILED") {
    return {
      code: "RELAUNCH_FAILED",
      message: "Update was installed, but the application could not restart automatically.",
    };
  }

  return {
    code: fallbackCode,
    message: rawMessage || "An unexpected updater error occurred.",
  };
}

/**
 * Reusable, UI-agnostic service wrapping @tauri-apps/plugin-updater and @tauri-apps/plugin-process.
 * Enforces safe state transitions and prevents concurrent checks, downloads, or installs.
 */
export class UpdaterService {
  private static state: UpdaterState = createInitialState();
  private static listeners = new Set<UpdaterListener>();
  private static activeUpdate: Update | null = null;
  private static checkPromise: Promise<UpdateInfo | null> | null = null;
  private static downloadPromise: Promise<boolean> | null = null;
  private static installPromise: Promise<boolean> | null = null;

  static getState(): UpdaterState {
    return {
      ...this.state,
      progress: { ...this.state.progress },
      availableUpdate: this.state.availableUpdate ? { ...this.state.availableUpdate } : null,
      error: this.state.error ? { ...this.state.error } : null,
    };
  }

  static subscribe(listener: UpdaterListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private static notify(): void {
    const snapshot = this.getState();
    this.listeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch (err) {
        console.error("[UpdaterService] Error in subscriber:", err);
      }
    });
  }

  private static canTransition(to: UpdateStatus): boolean {
    if (this.state.status === to) return true;
    return VALID_TRANSITIONS[this.state.status].includes(to);
  }

  private static setState(partial: Partial<UpdaterState>): void {
    if (partial.status && !this.canTransition(partial.status)) {
      console.warn(
        `[UpdaterService] Blocked invalid state transition: ${this.state.status} -> ${partial.status}`
      );
      return;
    }
    this.state = {
      ...this.state,
      ...partial,
    };
    this.notify();
  }

  private static async releaseActiveUpdate(): Promise<void> {
    if (this.activeUpdate) {
      const handle = this.activeUpdate;
      this.activeUpdate = null;
      await handle.close().catch((err) => {
        console.warn("[UpdaterService] Failed to close previous update resource:", err);
      });
    }
  }

  /**
   * Returns the running application version from Tauri in desktop mode,
   * or falls back to build metadata in non-Tauri environments.
   */
  static async getCurrentVersion(): Promise<string> {
    if (!isTauriEnvironment()) {
      return getAppVersion();
    }
    try {
      const version = await getVersion();
      if (version && version !== this.state.currentVersion) {
        this.state = { ...this.state, currentVersion: version };
        this.notify();
      }
      return version || getAppVersion();
    } catch (err) {
      console.warn("[UpdaterService] Failed to read Tauri app version, using fallback:", err);
      return getAppVersion();
    }
  }

  /**
   * Checks the configured GitHub Releases endpoint for a newer signed release.
   * Coalesces concurrent calls while a check is already in progress.
   */
  static async checkForUpdates(options?: CheckOptions): Promise<UpdateInfo | null> {
    if (this.checkPromise) {
      return this.checkPromise;
    }

    if (
      this.state.status === "downloading" ||
      this.state.status === "installing" ||
      this.state.status === "restarting"
    ) {
      console.info(`[UpdaterService] Ignoring update check while status is "${this.state.status}".`);
      return this.state.availableUpdate;
    }

    if (!isTauriEnvironment()) {
      const err: UpdateError = {
        code: "UNSUPPORTED_PLATFORM",
        message: "In-app updates are only available in the desktop application.",
      };
      this.setState({
        status: "error",
        error: err,
        lastCheckedAt: Date.now(),
      });
      return null;
    }

    this.checkPromise = (async () => {
      const currentVersion = await this.getCurrentVersion();
      this.setState({
        status: "checking",
        currentVersion,
        error: null,
        progress: { ...INITIAL_PROGRESS },
      });

      try {
        await this.releaseActiveUpdate();
        const update = await check(options);
        const now = Date.now();

        if (!update) {
          this.setState({
            status: "up-to-date",
            availableUpdate: null,
            error: null,
            lastCheckedAt: now,
          });
          return null;
        }

        this.activeUpdate = update;
        const info: UpdateInfo = {
          currentVersion: update.currentVersion || currentVersion,
          version: update.version,
          date: update.date,
          body: update.body,
        };

        this.setState({
          status: "update-available",
          currentVersion: info.currentVersion,
          availableUpdate: info,
          error: null,
          lastCheckedAt: now,
        });
        return info;
      } catch (err) {
        const classified = classifyUpdaterError(err);
        console.warn("[UpdaterService] Update check failed:", classified.code, err);
        this.setState({
          status: "error",
          error: classified,
          lastCheckedAt: Date.now(),
        });
        return null;
      } finally {
        this.checkPromise = null;
      }
    })();

    return this.checkPromise;
  }

  /**
   * Downloads the currently available update and tracks byte/percentage progress.
   */
  static async downloadUpdate(options?: DownloadOptions): Promise<boolean> {
    if (this.downloadPromise) {
      return this.downloadPromise;
    }

    if (!this.activeUpdate) {
      console.warn("[UpdaterService] Cannot download: no available update handle.");
      return false;
    }

    if (this.state.status !== "update-available" && this.state.status !== "error") {
      console.info(`[UpdaterService] Ignoring download while status is "${this.state.status}".`);
      return this.state.status === "downloaded";
    }

    const updateHandle = this.activeUpdate;

    this.downloadPromise = (async () => {
      let totalBytes: number | null = null;
      let downloadedBytes = 0;

      this.setState({
        status: "downloading",
        error: null,
        progress: {
          downloadedBytes: 0,
          totalBytes: null,
          percentage: null,
          isIndeterminate: true,
          isComplete: false,
        },
      });

      try {
        await updateHandle.download((event: DownloadEvent) => {
          if (event.event === "Started") {
            const len = event.data.contentLength;
            totalBytes = typeof len === "number" && len > 0 ? len : null;
            downloadedBytes = 0;
            this.setState({
              progress: {
                downloadedBytes: 0,
                totalBytes,
                percentage: totalBytes !== null ? 0 : null,
                isIndeterminate: totalBytes === null,
                isComplete: false,
              },
            });
          } else if (event.event === "Progress") {
            downloadedBytes += event.data.chunkLength;
            const percentage =
              totalBytes !== null && totalBytes > 0
                ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
                : null;
            this.setState({
              progress: {
                downloadedBytes,
                totalBytes,
                percentage,
                isIndeterminate: totalBytes === null,
                isComplete: false,
              },
            });
          } else if (event.event === "Finished") {
            this.setState({
              progress: {
                downloadedBytes,
                totalBytes,
                percentage: totalBytes !== null ? 100 : null,
                isIndeterminate: false,
                isComplete: true,
              },
            });
          }
        }, options);

        this.setState({
          status: "downloaded",
          error: null,
          progress: {
            downloadedBytes,
            totalBytes,
            percentage: totalBytes !== null ? 100 : this.state.progress.percentage,
            isIndeterminate: false,
            isComplete: true,
          },
        });
        return true;
      } catch (err) {
        const classified = classifyUpdaterError(err, "DOWNLOAD_INTERRUPTED");
        console.error("[UpdaterService] Update download failed:", classified.code, err);
        this.setState({
          status: "error",
          error: classified,
        });
        return false;
      } finally {
        this.downloadPromise = null;
      }
    })();

    return this.downloadPromise;
  }

  /**
   * Installs a previously downloaded update.
   * On Windows, the NSIS/MSI installer may exit the application automatically.
   */
  static async installUpdate(restartAfterInstall = false): Promise<boolean> {
    if (this.installPromise) {
      return this.installPromise;
    }

    if (!this.activeUpdate || this.state.status !== "downloaded") {
      console.warn(
        `[UpdaterService] Cannot install update in status "${this.state.status}".`
      );
      return false;
    }

    const updateHandle = this.activeUpdate;

    this.installPromise = (async () => {
      this.setState({
        status: "installing",
        error: null,
      });

      try {
        await updateHandle.install({ restartAfterInstall });
        return true;
      } catch (err) {
        const classified = classifyUpdaterError(err, "INSTALL_FAILED");
        console.error("[UpdaterService] Update installation failed:", classified.code, err);
        this.setState({
          status: "error",
          error: classified,
        });
        return false;
      } finally {
        this.installPromise = null;
      }
    })();

    return this.installPromise;
  }

  /**
   * Relaunches the application using @tauri-apps/plugin-process.
   * Callers should flush dirty buffers and stop child processes beforehand.
   */
  static async relaunchApp(): Promise<void> {
    if (!isTauriEnvironment()) {
      return;
    }
    if (this.state.status === "restarting") {
      return;
    }

    this.setState({
      status: "restarting",
      error: null,
    });

    try {
      await this.releaseActiveUpdate();
      await relaunch();
    } catch (err) {
      const classified = classifyUpdaterError(err, "RELAUNCH_FAILED");
      console.error("[UpdaterService] Application relaunch failed:", err);
      this.setState({
        status: "error",
        error: classified,
      });
      throw err;
    }
  }

  /**
   * Resets updater state back to idle and releases any held native update resource.
   */
  static async reset(): Promise<void> {
    await this.releaseActiveUpdate();
    this.checkPromise = null;
    this.downloadPromise = null;
    this.installPromise = null;
    this.state = {
      ...createInitialState(),
      currentVersion: this.state.currentVersion,
    };
    this.notify();
  }
}
