use super::manager::RooRuntimeManager;
use super::state::{
    RooCancelAck, RooCommandAck, RooHealthPong, RooProviderValidationResult, RooRuntimeStatus,
};
use super::tools::ToolResponsePayload;
use crate::security::WorkspaceGuard;
use crate::terminal::TerminalManager;
use serde_json::Value;
use std::sync::Arc;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn kairo_ai_start(
    app: AppHandle,
    manager: State<'_, Arc<RooRuntimeManager>>,
    workspace_guard: State<'_, Arc<WorkspaceGuard>>,
    terminal_manager: State<'_, Arc<TerminalManager>>,
    workspace_path: Option<String>,
) -> Result<RooRuntimeStatus, String> {
    let mgr = Arc::clone(&manager);
    let guard = Arc::clone(&workspace_guard);
    let term = Arc::clone(&terminal_manager);
    tauri::async_runtime::spawn_blocking(move || {
        mgr.start(&app, &guard, &term, workspace_path.as_deref())
    })
    .await
    .map_err(|e| format!("kairo_ai_start join error: {}", e))?
    .map_err(String::from)
}

#[tauri::command]
pub async fn kairo_ai_stop(
    app: AppHandle,
    manager: State<'_, Arc<RooRuntimeManager>>,
) -> Result<RooRuntimeStatus, String> {
    let mgr = Arc::clone(&manager);
    tauri::async_runtime::spawn_blocking(move || mgr.stop(&app))
        .await
        .map_err(|e| format!("kairo_ai_stop join error: {}", e))?
        .map_err(String::from)
}

#[tauri::command]
pub async fn kairo_ai_send_message(
    app: AppHandle,
    manager: State<'_, Arc<RooRuntimeManager>>,
    message: Value,
) -> Result<RooCommandAck, String> {
    let mgr = Arc::clone(&manager);
    tauri::async_runtime::spawn_blocking(move || mgr.send_message(&app, message))
        .await
        .map_err(|e| format!("kairo_ai_send_message join error: {}", e))?
        .map_err(String::from)
}

#[tauri::command]
pub fn kairo_ai_get_status(manager: State<'_, Arc<RooRuntimeManager>>) -> RooRuntimeStatus {
    manager.get_status()
}

#[tauri::command]
pub async fn kairo_ai_set_workspace(
    app: AppHandle,
    manager: State<'_, Arc<RooRuntimeManager>>,
    workspace_guard: State<'_, Arc<WorkspaceGuard>>,
    workspace_path: Option<String>,
) -> Result<RooRuntimeStatus, String> {
    let mgr = Arc::clone(&manager);
    let guard = Arc::clone(&workspace_guard);
    tauri::async_runtime::spawn_blocking(move || {
        mgr.set_workspace(&app, &guard, workspace_path.as_deref())
    })
    .await
    .map_err(|e| format!("kairo_ai_set_workspace join error: {}", e))?
    .map_err(String::from)
}

#[tauri::command]
pub async fn kairo_ai_cancel_operation(
    manager: State<'_, Arc<RooRuntimeManager>>,
    operation_id: Option<String>,
) -> Result<RooCancelAck, String> {
    let mgr = Arc::clone(&manager);
    tauri::async_runtime::spawn_blocking(move || mgr.cancel_operation(operation_id))
        .await
        .map_err(|e| format!("kairo_ai_cancel_operation join error: {}", e))?
        .map_err(String::from)
}

#[tauri::command]
pub fn kairo_ai_tool_result(
    manager: State<'_, Arc<RooRuntimeManager>>,
    request_id: String,
    response: ToolResponsePayload,
) -> Result<(), String> {
    manager
        .resolve_editor_tool_result(&request_id, response)
        .map_err(String::from)
}

#[tauri::command]
pub async fn kairo_ai_health_ping(
    app: AppHandle,
    manager: State<'_, Arc<RooRuntimeManager>>,
) -> Result<RooHealthPong, String> {
    let mgr = Arc::clone(&manager);
    tauri::async_runtime::spawn_blocking(move || mgr.health_ping(&app))
        .await
        .map_err(|e| format!("kairo_ai_health_ping join error: {}", e))?
        .map_err(String::from)
}

#[tauri::command]
pub async fn kairo_ai_validate_provider(
    manager: State<'_, Arc<RooRuntimeManager>>,
    provider: String,
    base_url: Option<String>,
) -> Result<RooProviderValidationResult, String> {
    let mgr = Arc::clone(&manager);
    tauri::async_runtime::spawn_blocking(move || mgr.validate_provider(provider, base_url))
        .await
        .map_err(|e| format!("kairo_ai_validate_provider join error: {}", e))?
        .map_err(String::from)
}
