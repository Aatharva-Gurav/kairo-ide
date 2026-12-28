use super::state::RooRuntimeStatus;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Runtime};

pub const ROO_MESSAGE_EVENT: &str = "kairo-ai://message";
pub const ROO_STATUS_EVENT: &str = "kairo-ai://status";
pub const ROO_EDITOR_REQUEST_EVENT: &str = "kairo-ai://editor-request";
pub const ROO_FS_CHANGED_EVENT: &str = "kairo-ai://fs-changed";

/// Emits an ExtensionMessage payload from the sidecar to the Kairo frontend.
pub fn emit_roo_message<R: Runtime>(app: &AppHandle<R>, payload: &Value) {
    let _ = app.emit(ROO_MESSAGE_EVENT, payload);
}

/// Emits an authoritative RooRuntimeStatus snapshot to the Kairo frontend.
pub fn emit_roo_status<R: Runtime>(app: &AppHandle<R>, status: &RooRuntimeStatus) {
    let _ = app.emit(ROO_STATUS_EVENT, status);
}

/// Emits a validated Monaco editor tool request to Kairo's frontend editor bridge.
pub fn emit_editor_request<R: Runtime>(app: &AppHandle<R>, payload: &Value) {
    let _ = app.emit(ROO_EDITOR_REQUEST_EVENT, payload);
}

/// Emits a filesystem change notification after a validated native FS mutation so
/// Kairo's Explorer stays synchronized with the real disk state.
pub fn emit_fs_changed<R: Runtime>(app: &AppHandle<R>, path: &str) {
    let _ = app.emit(
        ROO_FS_CHANGED_EVENT,
        serde_json::json!({ "path": path }),
    );
}
