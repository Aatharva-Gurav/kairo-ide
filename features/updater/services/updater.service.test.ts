import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DownloadEvent } from "@tauri-apps/plugin-updater";

const mockCheck = vi.fn();
const mockRelaunch = vi.fn();
const mockGetVersion = vi.fn();
const mockIsTauri = vi.fn();

vi.mock("@tauri-apps/plugin-updater", () => ({
  check: (...args: unknown[]) => mockCheck(...args),
}));

vi.mock("@tauri-apps/plugin-process", () => ({
  relaunch: (...args: unknown[]) => mockRelaunch(...args),
}));

vi.mock("@tauri-apps/api/app", () => ({
  getVersion: (...args: unknown[]) => mockGetVersion(...args),
}));

vi.mock("@/lib/tauri-ipc", () => ({
  isTauriEnvironment: () => mockIsTauri(),
}));

import { UpdaterService, classifyUpdaterError } from "./updater.service";

function createMockUpdate(overrides?: {
  version?: string;
  currentVersion?: string;
  date?: string;
  body?: string;
  events?: DownloadEvent[];
  downloadError?: Error;
  installError?: Error;
}) {
  return {
    available: true,
    currentVersion: overrides?.currentVersion ?? "0.1.0",
    version: overrides?.version ?? "0.2.0",
    date: overrides?.date ?? "2026-11-30T00:00:00Z",
    body: overrides?.body ?? "Bug fixes and performance improvements",
    rawJson: {},
    download: vi.fn(async (onEvent?: (event: DownloadEvent) => void) => {
      if (overrides?.events && onEvent) {
        for (const ev of overrides.events) {
          onEvent(ev);
        }
      }
      if (overrides?.downloadError) {
        throw overrides.downloadError;
      }
    }),
    install: vi.fn(async () => {
      if (overrides?.installError) {
        throw overrides.installError;
      }
    }),
    downloadAndInstall: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
}

describe("UpdaterService", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockIsTauri.mockReturnValue(true);
    mockGetVersion.mockResolvedValue("0.1.0");
    await UpdaterService.reset();
  });

  it("reports UNSUPPORTED_PLATFORM when not running in Tauri", async () => {
    mockIsTauri.mockReturnValue(false);

    const result = await UpdaterService.checkForUpdates();

    expect(result).toBeNull();
    expect(UpdaterService.getState().status).toBe("error");
    expect(UpdaterService.getState().error?.code).toBe("UNSUPPORTED_PLATFORM");
    expect(mockCheck).not.toHaveBeenCalled();
  });

  it("transitions to up-to-date when no update is returned", async () => {
    mockCheck.mockResolvedValue(null);

    const result = await UpdaterService.checkForUpdates();

    expect(result).toBeNull();
    expect(UpdaterService.getState().status).toBe("up-to-date");
    expect(UpdaterService.getState().availableUpdate).toBeNull();
  });

  it("coalesces simultaneous checkForUpdates calls", async () => {
    const update = createMockUpdate();
    mockCheck.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(update), 15))
    );

    const [first, second] = await Promise.all([
      UpdaterService.checkForUpdates(),
      UpdaterService.checkForUpdates(),
    ]);

    expect(mockCheck).toHaveBeenCalledTimes(1);
    expect(first?.version).toBe("0.2.0");
    expect(second?.version).toBe("0.2.0");
    expect(UpdaterService.getState().status).toBe("update-available");
  });

  it("tracks determinate download progress and installs downloaded update", async () => {
    const update = createMockUpdate({
      events: [
        { event: "Started", data: { contentLength: 1000 } },
        { event: "Progress", data: { chunkLength: 250 } },
        { event: "Progress", data: { chunkLength: 750 } },
        { event: "Finished" },
      ],
    });
    mockCheck.mockResolvedValue(update);

    const observedPercentages: Array<number | null> = [];
    const unsub = UpdaterService.subscribe((s) => {
      if (s.status === "downloading") {
        observedPercentages.push(s.progress.percentage);
      }
    });

    await UpdaterService.checkForUpdates();
    const downloaded = await UpdaterService.downloadUpdate();
    unsub();

    expect(downloaded).toBe(true);
    expect(observedPercentages).toEqual([null, 0, 25, 100, 100]);
    expect(UpdaterService.getState().status).toBe("downloaded");
    expect(UpdaterService.getState().progress.isComplete).toBe(true);

    const installed = await UpdaterService.installUpdate(false);
    expect(installed).toBe(true);
    expect(update.install).toHaveBeenCalledWith({ restartAfterInstall: false });
    expect(UpdaterService.getState().status).toBe("installing");
  });

  it("supports indeterminate progress when contentLength is omitted", async () => {
    const update = createMockUpdate({
      events: [
        { event: "Started", data: {} },
        { event: "Progress", data: { chunkLength: 512 } },
        { event: "Finished" },
      ],
    });
    mockCheck.mockResolvedValue(update);

    await UpdaterService.checkForUpdates();
    const downloaded = await UpdaterService.downloadUpdate();

    expect(downloaded).toBe(true);
    const state = UpdaterService.getState();
    expect(state.progress.totalBytes).toBeNull();
    expect(state.progress.downloadedBytes).toBe(512);
    expect(state.progress.percentage).toBeNull();
    expect(state.progress.isComplete).toBe(true);
  });

  it("prevents installing before an update is downloaded", async () => {
    const update = createMockUpdate();
    mockCheck.mockResolvedValue(update);
    await UpdaterService.checkForUpdates();

    const installed = await UpdaterService.installUpdate();
    expect(installed).toBe(false);
    expect(update.install).not.toHaveBeenCalled();
  });

  it("releases active update resource and calls relaunchApp", async () => {
    const update = createMockUpdate({
      events: [{ event: "Started", data: { contentLength: 10 } }, { event: "Finished" }],
    });
    mockCheck.mockResolvedValue(update);
    mockRelaunch.mockResolvedValue(undefined);

    await UpdaterService.checkForUpdates();
    await UpdaterService.downloadUpdate();
    await UpdaterService.installUpdate(false);
    await UpdaterService.relaunchApp();

    expect(update.close).toHaveBeenCalledTimes(1);
    expect(mockRelaunch).toHaveBeenCalledTimes(1);
    expect(UpdaterService.getState().status).toBe("restarting");
  });

  it("classifies signature, metadata, network, and interrupted download errors", () => {
    expect(classifyUpdaterError(new Error("minisign signature verify failed")).code).toBe(
      "INVALID_SIGNATURE"
    );
    expect(classifyUpdaterError(new Error("failed to parse manifest json")).code).toBe(
      "INVALID_METADATA"
    );
    expect(classifyUpdaterError(new Error("reqwest timeout connecting to github")).code).toBe(
      "NETWORK_ERROR"
    );
    expect(classifyUpdaterError(new Error("connection reset / unexpected eof")).code).toBe(
      "DOWNLOAD_INTERRUPTED"
    );
    expect(classifyUpdaterError(new Error("HTTP 404 Not Found")).code).toBe(
      "NETWORK_ERROR"
    );
    expect(
      classifyUpdaterError(
        new Error(
          "error sending request for url (https://github.com/Aatharva-Gurav/kairo-ide/releases/latest/download/latest.json): tls handshake eof"
        )
      ).code
    ).toBe("NETWORK_ERROR");
    expect(
      classifyUpdaterError(
        new Error("Could not fetch a valid release JSON from the remote")
      ).code
    ).toBe("NETWORK_ERROR");
    expect(
      classifyUpdaterError(new Error("error decoding response body")).code
    ).toBe("INVALID_METADATA");
    expect(
      classifyUpdaterError(
        new Error("Signature key id doesn't match public key id")
      ).code
    ).toBe("INVALID_SIGNATURE");
    expect(
      classifyUpdaterError(
        new Error(
          "error sending request for url (https://release-assets.githubusercontent.com/latest.json): certificate verify failed"
        )
      ).code
    ).toBe("NETWORK_ERROR");
  });

  it("rejects invalid signatures and reports INVALID_SIGNATURE without installing", async () => {
    const update = createMockUpdate({
      downloadError: new Error("minisign signature verification failed"),
    });
    mockCheck.mockResolvedValue(update);

    await UpdaterService.checkForUpdates();
    const downloaded = await UpdaterService.downloadUpdate();

    expect(downloaded).toBe(false);
    expect(UpdaterService.getState().status).toBe("error");
    expect(UpdaterService.getState().error?.code).toBe("INVALID_SIGNATURE");
    expect(update.install).not.toHaveBeenCalled();
  });

  it("reports OFFLINE when navigator.onLine is false", () => {
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, "navigator", {
      value: { onLine: false },
      configurable: true,
    });

    try {
      expect(classifyUpdaterError(new Error("failed to fetch")).code).toBe("OFFLINE");
    } finally {
      Object.defineProperty(globalThis, "navigator", {
        value: originalNavigator,
        configurable: true,
      });
    }
  });

  it("handles remote release JSON fetch errors without calling console.error", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockCheck.mockRejectedValue("Could not fetch a valid release JSON from the remote");

    try {
      const result = await UpdaterService.checkForUpdates();

      expect(result).toBeNull();
      expect(UpdaterService.getState().status).toBe("error");
      expect(UpdaterService.getState().error?.code).toBe("NETWORK_ERROR");
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
