/**
 * Strongly typed domain models for the Tauri v2 in-app updater service.
 */

export type UpdateStatus =
  | "idle"
  | "checking"
  | "up-to-date"
  | "update-available"
  | "downloading"
  | "downloaded"
  | "installing"
  | "restarting"
  | "error";

export interface UpdateInfo {
  currentVersion: string;
  version: string;
  date?: string;
  body?: string;
}

export interface UpdateDownloadProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percentage: number | null;
  isIndeterminate: boolean;
  isComplete: boolean;
}

export type UpdateErrorCode =
  | "OFFLINE"
  | "NETWORK_ERROR"
  | "INVALID_METADATA"
  | "INVALID_SIGNATURE"
  | "DOWNLOAD_INTERRUPTED"
  | "UNSUPPORTED_PLATFORM"
  | "INSTALL_FAILED"
  | "RELAUNCH_FAILED"
  | "UNKNOWN";

export interface UpdateError {
  code: UpdateErrorCode;
  message: string;
}

export interface UpdaterState {
  status: UpdateStatus;
  currentVersion: string;
  availableUpdate: UpdateInfo | null;
  progress: UpdateDownloadProgress;
  error: UpdateError | null;
  lastCheckedAt: number | null;
}

export type UpdaterListener = (state: UpdaterState) => void;
