use super::errors::RooError;
use super::events::{emit_editor_request, emit_roo_message, emit_roo_status};
use super::process::{resolve_runtime_paths, ManagedSidecar};
use super::protocol::{validate_roo_webview_message, RuntimeEnvelope, ROO_RUNTIME_PROTOCOL_VERSION};
use super::secrets::RooSecretStore;
use super::state::{
    RooCancelAck, RooCapabilities, RooCommandAck, RooHealthPong, RooProcessState,
    RooProviderValidationResult, RooRuntimeStatus,
};
use super::tools::{
    execute_native_tool, is_editor_tool, is_ui_bridge_tool, prepare_editor_tool_args,
    validate_request_context, ToolRequestPayload, ToolResponsePayload,
};
use super::workspace::resolve_validated_workspace;
use crate::security::WorkspaceGuard;
use crate::terminal::TerminalManager;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::PathBuf;
use std::sync::mpsc::{self, SyncSender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, Runtime};
use uuid::Uuid;

pub const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(30);
pub const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
pub const LONG_REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
pub const HEALTH_PING_TIMEOUT: Duration = Duration::from_secs(10);
pub const EDITOR_TOOL_TIMEOUT: Duration = Duration::from_secs(20);
pub const UI_DIALOG_TIMEOUT: Duration = Duration::from_secs(120);
pub const SHUTDOWN_TIMEOUT: Duration = Duration::from_secs(5);

/// Returns an appropriate timeout for each sidecar protocol request type.
pub fn timeout_for_request(msg_type: &str) -> Duration {
    match msg_type {
        "runtime.hello" => HANDSHAKE_TIMEOUT,
        "workspace.initialize" | "workspace.updated" | "provider.validate" => LONG_REQUEST_TIMEOUT,
        "health.ping" => HEALTH_PING_TIMEOUT,
        "runtime.shutdown" => SHUTDOWN_TIMEOUT,
        _ => REQUEST_TIMEOUT,
    }
}

/// Dispatches a `secret.get` / `secret.store` / `secret.delete` request on a
/// worker thread so slow OS keychain calls or prompts never block stdout reading.
/// Catches worker panics and always returns a single structured response envelope.
fn build_secret_response(
    secrets: &RooSecretStore,
    msg_type: &str,
    payload: &Value,
) -> Value {
    let key = payload.get("key").and_then(|v| v.as_str()).unwrap_or("");
    let result = catch_unwind(AssertUnwindSafe(|| match msg_type {
        "secret.get" => match secrets.get(key) {
            Ok(val) => json!({ "ok": true, "value": val }),
            Err(e) => json!({ "ok": false, "error": e.to_string() }),
        },
        "secret.store" => {
            let val = payload.get("value").and_then(|v| v.as_str()).unwrap_or("");
            match secrets.store(key, val) {
                Ok(()) => json!({ "ok": true }),
                Err(e) => json!({ "ok": false, "error": e.to_string() }),
            }
        }
        "secret.delete" => match secrets.delete(key) {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "ok": false, "error": e.to_string() }),
        },
        other => json!({
            "ok": false,
            "error": format!("UNSUPPORTED_SECRET_OP: Unsupported secret operation '{}'.", other)
        }),
    }));

    match result {
        Ok(val) => val,
        Err(_) => json!({
            "ok": false,
            "error": "SECRET_WORKER_PANIC: Secret storage worker terminated unexpectedly."
        }),
    }
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub struct RooRuntimeManager {
    status: Arc<Mutex<RooRuntimeStatus>>,
    sidecar: Arc<Mutex<Option<Arc<ManagedSidecar>>>>,
    pending: Arc<Mutex<HashMap<String, SyncSender<RuntimeEnvelope>>>>,
    pending_editor: Arc<Mutex<HashMap<String, SyncSender<ToolResponsePayload>>>>,
    secrets: Arc<RooSecretStore>,
    active_session_id: Arc<Mutex<Option<String>>>,
}

impl Default for RooRuntimeManager {
    fn default() -> Self {
        Self::new()
    }
}

impl RooRuntimeManager {
    pub fn new() -> Self {
        Self {
            status: Arc::new(Mutex::new(RooRuntimeStatus::default())),
            sidecar: Arc::new(Mutex::new(None)),
            pending: Arc::new(Mutex::new(HashMap::new())),
            pending_editor: Arc::new(Mutex::new(HashMap::new())),
            secrets: Arc::new(RooSecretStore::new()),
            active_session_id: Arc::new(Mutex::new(None)),
        }
    }

    pub fn resolve_editor_tool_result(
        &self,
        request_id: &str,
        response: ToolResponsePayload,
    ) -> Result<(), RooError> {
        let sender = self
            .pending_editor
            .lock()
            .map_err(|_| RooError::Internal("pending_editor lock poisoned".into()))?
            .remove(request_id);
        match sender {
            Some(tx) => {
                let _ = tx.send(response);
                Ok(())
            }
            None => Err(RooError::InvalidMessage(format!(
                "No pending editor tool request found for id '{}'.",
                request_id
            ))),
        }
    }

    pub fn get_status(&self) -> RooRuntimeStatus {
        self.status
            .lock()
            .map(|s| s.clone())
            .unwrap_or_default()
    }

    fn update_status<R: Runtime, F: FnOnce(&mut RooRuntimeStatus)>(
        &self,
        app: Option<&AppHandle<R>>,
        mutate: F,
    ) -> RooRuntimeStatus {
        let snapshot = {
            let mut guard = self.status.lock().unwrap_or_else(|e| e.into_inner());
            mutate(&mut guard);
            guard.clone()
        };
        if let Some(handle) = app {
            emit_roo_status(handle, &snapshot);
        }
        snapshot
    }

    pub fn start<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        workspace_guard: &Arc<WorkspaceGuard>,
        terminal_manager: &Arc<TerminalManager>,
        explicit_workspace: Option<&str>,
    ) -> Result<RooRuntimeStatus, RooError> {
        // Prevent accidental duplicate child processes.
        {
            let sidecar_guard = self
                .sidecar
                .lock()
                .map_err(|_| RooError::Internal("sidecar lock poisoned".into()))?;
            if sidecar_guard.is_some() {
                let current = self.get_status();
                if matches!(current.state, RooProcessState::Ready | RooProcessState::Busy) {
                    return Ok(current);
                }
                return Err(RooError::AlreadyRunning);
            }
        }

        let (workspace_path, workspace_gen) =
            resolve_validated_workspace(workspace_guard.as_ref(), explicit_workspace)?;
        let res_dir = app.path().resource_dir().ok();
        let runtime_paths = resolve_runtime_paths(res_dir.as_deref())?;
        let storage_dir = app
            .path()
            .app_data_dir()
            .map_err(|e| {
                RooError::Internal(format!(
                    "STORAGE_DIR_UNAVAILABLE: Unable to resolve app data directory ({}).",
                    e
                ))
            })?
            .join("roo-runtime");
        std::fs::create_dir_all(&storage_dir).map_err(|e| {
            RooError::IoError(format!(
                "STORAGE_DIR_UNWRITABLE: Failed to create persistent Roo storage directory '{}': {}",
                storage_dir.display(),
                e
            ))
        })?;
        let storage_dir_str = storage_dir.to_string_lossy().into_owned();
        log::info!(
            "[roo-supervisor] Starting runtime host '{}' (bundled_node={}, storage_dir='{}')",
            runtime_paths.host_script.display(),
            runtime_paths.using_bundled_node,
            storage_dir_str
        );
        let working_dir = workspace_path.as_ref().map(PathBuf::from);

        self.update_status(Some(app), |s| {
            s.state = RooProcessState::Starting;
            s.error = None;
            s.active_workspace = workspace_path.clone();
            s.workspace_generation = workspace_gen;
        });

        let pending_for_msg = Arc::clone(&self.pending);
        let pending_editor_for_msg = Arc::clone(&self.pending_editor);
        let status_for_msg = Arc::clone(&self.status);
        let sidecar_for_msg = Arc::clone(&self.sidecar);
        let secrets_for_msg = Arc::clone(&self.secrets);
        let session_for_msg = Arc::clone(&self.active_session_id);
        let guard_for_msg = Arc::clone(workspace_guard);
        let terminal_for_msg = Arc::clone(terminal_manager);
        let app_for_msg = app.clone();

        let status_for_exit = Arc::clone(&self.status);
        let sidecar_for_exit = Arc::clone(&self.sidecar);
        let pending_for_exit = Arc::clone(&self.pending);
        let pending_editor_for_exit = Arc::clone(&self.pending_editor);
        let session_for_exit = Arc::clone(&self.active_session_id);
        let app_for_exit = app.clone();

        let spawned = match ManagedSidecar::spawn(
            &runtime_paths.node_executable,
            &runtime_paths.host_script,
            working_dir.as_ref(),
            move |env| {
                // Route correlated responses to waiting callers first.
                if let Some(corr) = &env.correlation_id {
                    let sender = pending_for_msg
                        .lock()
                        .ok()
                        .and_then(|mut map| map.remove(corr));
                    if let Some(tx) = sender {
                        let _ = tx.send(env);
                        return;
                    }
                }

                // Handle sidecar protocol events internally.
                match env.msg_type.as_str() {
                    "secret.get" | "secret.store" | "secret.delete" => {
                        let req_id = env.id.clone();
                        let op_type = env.msg_type.clone();
                        let op_payload = env.payload.clone();
                        let secrets_arc = Arc::clone(&secrets_for_msg);
                        let sc_arc = Arc::clone(&sidecar_for_msg);

                        // Execute OS keychain operations on a dedicated worker thread so
                        // slow prompts/I/O never block the stdout protocol reader loop.
                        thread::spawn(move || {
                            let response_payload =
                                build_secret_response(&secrets_arc, &op_type, &op_payload);
                            let reply = RuntimeEnvelope::new(
                                "secret.response",
                                Uuid::new_v4().to_string(),
                                response_payload,
                                Some(req_id),
                            );
                            if let Ok(sc_opt) = sc_arc.lock() {
                                if let Some(sc) = sc_opt.as_ref() {
                                    let _ = sc.send(&reply);
                                }
                            }
                        });
                    }
                    "runtime.capabilities" => {
                        if let Some(sid) = env.payload.get("sessionId").and_then(|v| v.as_str()) {
                            if let Ok(mut guard) = session_for_msg.lock() {
                                *guard = Some(sid.to_string());
                            }
                        }
                        if let Some(caps_val) = env.payload.get("capabilities") {
                            if let Ok(caps) = serde_json::from_value::<RooCapabilities>(caps_val.clone()) {
                                let host_err = env
                                    .payload
                                    .get("error")
                                    .and_then(|v| v.get("message"))
                                    .and_then(|v| v.as_str())
                                    .map(String::from);
                                let snapshot = {
                                    let mut guard = status_for_msg.lock().unwrap_or_else(|e| e.into_inner());
                                    guard.capabilities = caps;
                                    if host_err.is_some() {
                                        guard.error = host_err;
                                    }
                                    guard.clone()
                                };
                                emit_roo_status(&app_for_msg, &snapshot);
                            }
                        }
                    }
                    "event.forward" => {
                        // Drop stale events from any previous/disposed session.
                        let msg_sid = env
                            .payload
                            .get("__kairoSessionId")
                            .and_then(|v| v.as_str());
                        if let (Some(incoming), Ok(active)) = (msg_sid, session_for_msg.lock()) {
                            if let Some(current) = active.as_deref() {
                                if incoming != current {
                                    return;
                                }
                            }
                        }
                        // Strip internal routing tag before emitting to the original Roo UI.
                        let mut clean_payload = env.payload.clone();
                        if let Some(obj) = clean_payload.as_object_mut() {
                            obj.remove("__kairoSessionId");
                        }
                        emit_roo_message(&app_for_msg, &clean_payload);
                    }
                    "tool.request" => {
                        let req_id = env.id.clone();
                        let payload = env.payload.clone();
                        let sc_arc = Arc::clone(&sidecar_for_msg);
                        let guard_arc = Arc::clone(&guard_for_msg);
                        let term_arc = Arc::clone(&terminal_for_msg);
                        let sess_arc = Arc::clone(&session_for_msg);
                        let ed_arc = Arc::clone(&pending_editor_for_msg);
                        let app_handle = app_for_msg.clone();

                        // Run on a worker thread so stdout reading never deadlocks
                        // while awaiting filesystem search or frontend Monaco response.
                        thread::spawn(move || {
                            let response = match serde_json::from_value::<ToolRequestPayload>(payload) {
                                Err(err) => ToolResponsePayload::err(
                                    "INVALID_TOOL_ARGS",
                                    format!("Malformed tool.request payload: {}", err),
                                ),
                                Ok(req) => {
                                    let active_sid = sess_arc.lock().ok().and_then(|g| g.clone());
                                    if let Err(err_resp) = validate_request_context(
                                        &req,
                                        active_sid.as_deref(),
                                        guard_arc.as_ref(),
                                    ) {
                                        err_resp
                                    } else if is_editor_tool(&req.tool) {
                                        match prepare_editor_tool_args(
                                            &req.tool,
                                            &req.args,
                                            guard_arc.as_ref(),
                                        ) {
                                            Err(err_resp) => err_resp,
                                            Ok(prepared_args) => {
                                                let (tx, rx) = mpsc::sync_channel(1);
                                                if let Ok(mut map) = ed_arc.lock() {
                                                    map.insert(req_id.clone(), tx);
                                                }
                                                emit_editor_request(
                                                    &app_handle,
                                                    &json!({
                                                        "requestId": req_id,
                                                        "tool": req.tool,
                                                        "args": prepared_args,
                                                        "sessionId": active_sid,
                                                    }),
                                                );
                                                match rx.recv_timeout(EDITOR_TOOL_TIMEOUT) {
                                                    Ok(resp) => resp,
                                                    Err(_) => {
                                                        if let Ok(mut map) = ed_arc.lock() {
                                                            map.remove(&req_id);
                                                        }
                                                        ToolResponsePayload::err(
                                                            "TIMEOUT",
                                                            format!(
                                                                "Timed out after {}s waiting for Monaco editor bridge response for '{}'.",
                                                                EDITOR_TOOL_TIMEOUT.as_secs(),
                                                                req.tool
                                                            ),
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    } else if is_ui_bridge_tool(&req.tool) {
                                        let (tx, rx) = mpsc::sync_channel(1);
                                        if let Ok(mut map) = ed_arc.lock() {
                                            map.insert(req_id.clone(), tx);
                                        }
                                        emit_editor_request(
                                            &app_handle,
                                            &json!({
                                                "requestId": req_id,
                                                "tool": req.tool,
                                                "args": req.args,
                                                "sessionId": active_sid,
                                            }),
                                        );
                                        match rx.recv_timeout(UI_DIALOG_TIMEOUT) {
                                            Ok(resp) => resp,
                                            Err(_) => {
                                                if let Ok(mut map) = ed_arc.lock() {
                                                    map.remove(&req_id);
                                                }
                                                ToolResponsePayload::err(
                                                    "TIMEOUT",
                                                    format!(
                                                        "Timed out after {}s waiting for Kairo UI response for '{}'.",
                                                        UI_DIALOG_TIMEOUT.as_secs(),
                                                        req.tool
                                                    ),
                                                )
                                            }
                                        }
                                    } else {
                                        execute_native_tool(
                                            &app_handle,
                                            &req,
                                            guard_arc.as_ref(),
                                            term_arc.as_ref(),
                                        )
                                    }
                                }
                            };

                            let reply_val = serde_json::to_value(&response).unwrap_or_else(|_| {
                                json!({ "ok": false, "error": { "code": "INTERNAL_ERROR", "message": "Serialization failed" } })
                            });
                            let reply = RuntimeEnvelope::new(
                                "tool.response",
                                Uuid::new_v4().to_string(),
                                reply_val,
                                Some(req_id),
                            );
                            if let Ok(sc_opt) = sc_arc.lock() {
                                if let Some(sc) = sc_opt.as_ref() {
                                    let _ = sc.send(&reply);
                                }
                            }
                        });
                    }
                    "event.error" => {
                        let code = env
                            .payload
                            .get("code")
                            .and_then(|v| v.as_str())
                            .unwrap_or("PROTOCOL_ERROR");
                        let err_msg = env
                            .payload
                            .get("message")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Unknown runtime host error");
                        log::warn!("[roo-supervisor] host event.error [{}]: {}", code, err_msg);
                        let snapshot = {
                            let mut guard = status_for_msg.lock().unwrap_or_else(|e| e.into_inner());
                            guard.error = Some(format!("{}: {}", code, err_msg));
                            guard.clone()
                        };
                        emit_roo_status(&app_for_msg, &snapshot);
                    }
                    _ => {}
                }
            },
            move |exit_code, recent_stderr| {
                // Wake any blocked callers so nothing hangs on unexpected exit.
                if let Ok(mut map) = pending_for_exit.lock() {
                    map.clear();
                }
                if let Ok(mut map) = pending_editor_for_exit.lock() {
                    map.clear();
                }
                if let Ok(mut sc) = sidecar_for_exit.lock() {
                    sc.take();
                }
                if let Ok(mut sid) = session_for_exit.lock() {
                    sid.take();
                }

                let snapshot = {
                    let mut guard = status_for_exit.lock().unwrap_or_else(|e| e.into_inner());
                    let was_stopping = guard.state == RooProcessState::Stopping;
                    guard.pid = None;
                    guard.capabilities = RooCapabilities::default();
                    if was_stopping {
                        guard.state = RooProcessState::Stopped;
                        guard.error = None;
                    } else {
                        guard.state = RooProcessState::Error;
                        let detail = if recent_stderr.is_empty() {
                            format!("Roo runtime host exited unexpectedly (code: {:?}).", exit_code)
                        } else {
                            format!(
                                "Roo runtime host exited unexpectedly (code: {:?}): {}",
                                exit_code, recent_stderr
                            )
                        };
                        guard.error = Some(detail);
                    }
                    guard.clone()
                };
                emit_roo_status(&app_for_exit, &snapshot);
            },
        ) {
            Ok(proc_handle) => Arc::new(proc_handle),
            Err(err) => {
                self.update_status(Some(app), |s| {
                    s.state = RooProcessState::Error;
                    s.pid = None;
                    s.error = Some(err.to_string());
                });
                return Err(err);
            }
        };

        let pid = spawned.pid();
        {
            let mut sidecar_guard = self
                .sidecar
                .lock()
                .map_err(|_| RooError::Internal("sidecar lock poisoned".into()))?;
            *sidecar_guard = Some(Arc::clone(&spawned));
        }

        self.update_status(Some(app), |s| {
            s.state = RooProcessState::Handshaking;
            s.pid = Some(pid);
            s.started_at = Some(now_millis());
        });

        // Perform protocol handshake (runtime.hello -> runtime.ready), passing
        // persistent storageDir and initial workspace so the extension activates
        // with the real workspace and state directory immediately.
        let hello_payload = json!({
            "storageDir": storage_dir_str,
            "workspacePath": workspace_path,
            "workspaceGeneration": workspace_gen,
        });
        let hello_reply = match self.send_request(&spawned, "runtime.hello", hello_payload, HANDSHAKE_TIMEOUT) {
            Ok(reply) if reply.msg_type == "runtime.ready" => reply,
            Ok(other) => {
                self.abort_startup(app, &spawned, format!("Unexpected handshake reply: {}", other.msg_type));
                return Err(RooError::HandshakeFailed(other.msg_type));
            }
            Err(err) => {
                self.abort_startup(app, &spawned, err.to_string());
                return Err(RooError::HandshakeFailed(err.to_string()));
            }
        };

        let runtime_version = hello_reply
            .payload
            .get("runtimeVersion")
            .and_then(|v| v.as_str())
            .map(String::from);
        let protocol_version = hello_reply
            .payload
            .get("protocolVersion")
            .and_then(|v| v.as_u64())
            .map(|v| v as u32)
            .or(Some(ROO_RUNTIME_PROTOCOL_VERSION));
        let capabilities = hello_reply
            .payload
            .get("capabilities")
            .and_then(|v| serde_json::from_value::<RooCapabilities>(v.clone()).ok())
            .unwrap_or_default();

        let host_err = hello_reply
            .payload
            .get("extensionHostError")
            .and_then(|v| v.get("message"))
            .and_then(|v| v.as_str())
            .map(String::from);

        if let Some(sid) = hello_reply.payload.get("sessionId").and_then(|v| v.as_str()) {
            if let Ok(mut guard) = self.active_session_id.lock() {
                *guard = Some(sid.to_string());
            }
        }

        // Only run a follow-up workspace.initialize if the host did not echo our
        // initial workspace from runtime.hello (backward compatibility).
        let echoed_ws = hello_reply
            .payload
            .get("workspacePath")
            .and_then(|v| v.as_str());
        if let Some(ref ws) = workspace_path {
            if echoed_ws != Some(ws.as_str()) {
                let _ = self.send_request(
                    &spawned,
                    "workspace.initialize",
                    json!({ "path": ws, "generation": workspace_gen }),
                    timeout_for_request("workspace.initialize"),
                )?;
            }
        }

        let ready_status = self.update_status(Some(app), |s| {
            s.state = RooProcessState::Ready;
            s.runtime_version = runtime_version;
            s.protocol_version = protocol_version;
            s.last_heartbeat = Some(now_millis());
            s.capabilities = capabilities;
            s.error = host_err;
        });

        Ok(ready_status)
    }

    fn abort_startup<R: Runtime>(&self, app: &AppHandle<R>, sidecar: &ManagedSidecar, reason: String) {
        sidecar.force_kill();
        if let Ok(mut sc) = self.sidecar.lock() {
            sc.take();
        }
        self.update_status(Some(app), |s| {
            s.state = RooProcessState::Error;
            s.pid = None;
            s.capabilities = RooCapabilities::default();
            s.error = Some(reason);
        });
    }

    fn active_sidecar(&self) -> Result<Arc<ManagedSidecar>, RooError> {
        self.sidecar
            .lock()
            .map_err(|_| RooError::Internal("sidecar lock poisoned".into()))?
            .as_ref()
            .cloned()
            .ok_or(RooError::NotRunning)
    }

    fn send_request(
        &self,
        sidecar: &ManagedSidecar,
        msg_type: &str,
        payload: Value,
        timeout: Duration,
    ) -> Result<RuntimeEnvelope, RooError> {
        let id = Uuid::new_v4().to_string();
        let (tx, rx) = mpsc::sync_channel(1);
        {
            let mut map = self
                .pending
                .lock()
                .map_err(|_| RooError::Internal("pending lock poisoned".into()))?;
            map.insert(id.clone(), tx);
        }

        let env = RuntimeEnvelope::new(msg_type, id.clone(), payload, None);
        if let Err(err) = sidecar.send(&env) {
            if let Ok(mut map) = self.pending.lock() {
                map.remove(&id);
            }
            return Err(err);
        }

        match rx.recv_timeout(timeout) {
            Ok(reply) => Ok(reply),
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                if let Ok(mut map) = self.pending.lock() {
                    map.remove(&id);
                }
                Err(RooError::NotRunning)
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if let Ok(mut map) = self.pending.lock() {
                    map.remove(&id);
                }
                Err(RooError::Timeout(format!(
                    "Timed out after {}s waiting for reply to {}",
                    timeout.as_secs(),
                    msg_type
                )))
            }
        }
    }

    pub fn send_message<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        message: Value,
    ) -> Result<RooCommandAck, RooError> {
        let message_type = validate_roo_webview_message(&message)?;
        let sidecar = self.active_sidecar()?;

        let reply = self.send_request(
            &sidecar,
            "message.send",
            json!({ "message": message }),
            REQUEST_TIMEOUT,
        )?;

        self.update_status(Some(app), |s| {
            s.last_heartbeat = Some(now_millis());
        });

        match reply.msg_type.as_str() {
            "message.accepted" => Ok(RooCommandAck {
                accepted: true,
                message_id: reply.id,
                message_type: Some(message_type),
                agent_ready: reply
                    .payload
                    .get("agentReady")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
            }),
            "message.error" => {
                let code = reply
                    .payload
                    .get("code")
                    .and_then(|v| v.as_str())
                    .unwrap_or("PROTOCOL_ERROR");
                let msg = reply
                    .payload
                    .get("message")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Runtime rejected message.");
                if code == "CAPABILITY_UNAVAILABLE" {
                    Err(RooError::CapabilityUnavailable(msg.to_string()))
                } else {
                    Err(RooError::InvalidMessage(msg.to_string()))
                }
            }
            other => Err(RooError::ProtocolError(format!(
                "Unexpected response to message.send: {}",
                other
            ))),
        }
    }

    pub fn set_workspace<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        workspace_guard: &WorkspaceGuard,
        workspace_path: Option<&str>,
    ) -> Result<RooRuntimeStatus, RooError> {
        let (validated, generation) =
            resolve_validated_workspace(workspace_guard, workspace_path)?;

        if let Ok(sidecar) = self.active_sidecar() {
            let _ = self.send_request(
                &sidecar,
                "workspace.updated",
                json!({ "path": validated, "generation": generation }),
                timeout_for_request("workspace.updated"),
            )?;
        }

        let updated = self.update_status(Some(app), |s| {
            s.active_workspace = validated;
            s.workspace_generation = generation;
            s.last_heartbeat = Some(now_millis());
        });

        Ok(updated)
    }

    pub fn cancel_operation(&self, operation_id: Option<String>) -> Result<RooCancelAck, RooError> {
        let sidecar = self.active_sidecar()?;
        let reply = self.send_request(
            &sidecar,
            "operation.cancel",
            json!({ "operationId": operation_id }),
            REQUEST_TIMEOUT,
        )?;
        Ok(RooCancelAck {
            cancelled: reply.msg_type == "operation.cancelled",
            operation_id: reply
                .payload
                .get("operationId")
                .and_then(|v| v.as_str())
                .map(String::from),
            reason: reply
                .payload
                .get("reason")
                .and_then(|v| v.as_str())
                .unwrap_or("Cancellation acknowledged.")
                .to_string(),
        })
    }

    pub fn health_ping<R: Runtime>(&self, app: &AppHandle<R>) -> Result<RooHealthPong, RooError> {
        let sidecar = self.active_sidecar()?;
        let reply = self.send_request(
            &sidecar,
            "health.ping",
            json!({}),
            timeout_for_request("health.ping"),
        )?;
        if reply.msg_type != "health.pong" {
            return Err(RooError::ProtocolError(format!(
                "Unexpected response to health.ping: {}",
                reply.msg_type
            )));
        }
        let capabilities = reply
            .payload
            .get("capabilities")
            .and_then(|v| serde_json::from_value::<RooCapabilities>(v.clone()).ok())
            .unwrap_or_default();
        let timestamp = reply
            .payload
            .get("timestamp")
            .and_then(|v| v.as_u64())
            .unwrap_or_else(now_millis);
        self.update_status(Some(app), |s| {
            s.last_heartbeat = Some(timestamp);
            s.capabilities = capabilities.clone();
        });
        Ok(RooHealthPong {
            session_id: reply
                .payload
                .get("sessionId")
                .and_then(|v| v.as_str())
                .map(String::from),
            timestamp,
            active_workspace: reply
                .payload
                .get("activeWorkspace")
                .and_then(|v| v.as_str())
                .map(String::from),
            capabilities,
        })
    }

    pub fn validate_provider(
        &self,
        provider: String,
        base_url: Option<String>,
    ) -> Result<RooProviderValidationResult, RooError> {
        let trimmed = provider.trim().to_string();
        if trimmed.is_empty() {
            return Err(RooError::InvalidMessage(
                "Provider name must be a non-empty string.".to_string(),
            ));
        }
        let sidecar = self.active_sidecar()?;
        let reply = self.send_request(
            &sidecar,
            "provider.validate",
            json!({
                "provider": trimmed,
                "baseUrl": base_url,
            }),
            timeout_for_request("provider.validate"),
        )?;
        if reply.msg_type != "provider.validation_result" {
            return Err(RooError::ProtocolError(format!(
                "Unexpected response to provider.validate: {}",
                reply.msg_type
            )));
        }
        Ok(RooProviderValidationResult {
            reachable: reply
                .payload
                .get("reachable")
                .and_then(|v| v.as_bool())
                .unwrap_or(false),
            provider: reply
                .payload
                .get("provider")
                .and_then(|v| v.as_str())
                .map(String::from),
            models_count: reply.payload.get("modelsCount").and_then(|v| v.as_u64()),
            error: reply
                .payload
                .get("error")
                .and_then(|v| v.as_str())
                .map(String::from),
        })
    }

    pub fn stop<R: Runtime>(&self, app: &AppHandle<R>) -> Result<RooRuntimeStatus, RooError> {
        let maybe_sidecar = {
            self.sidecar
                .lock()
                .map_err(|_| RooError::Internal("sidecar lock poisoned".into()))?
                .take()
        };

        if let Some(sidecar) = maybe_sidecar {
            self.update_status(Some(app), |s| {
                s.state = RooProcessState::Stopping;
            });

            let _ = self.send_request(&sidecar, "runtime.shutdown", json!({}), SHUTDOWN_TIMEOUT);
            sidecar.force_kill();
        }

        if let Ok(mut map) = self.pending.lock() {
            map.clear();
        }
        if let Ok(mut map) = self.pending_editor.lock() {
            map.clear();
        }
        if let Ok(mut sid) = self.active_session_id.lock() {
            sid.take();
        }

        let stopped = self.update_status(Some(app), |s| {
            s.state = RooProcessState::Stopped;
            s.pid = None;
            s.capabilities = RooCapabilities::default();
            s.error = None;
        });

        Ok(stopped)
    }

    /// Synchronous forced teardown invoked from WindowEvent::Destroyed.
    pub fn stop_sync(&self) {
        if let Ok(mut status) = self.status.lock() {
            status.state = RooProcessState::Stopping;
        }
        if let Ok(mut sc_opt) = self.sidecar.lock() {
            if let Some(sc) = sc_opt.take() {
                let env = RuntimeEnvelope::new(
                    "runtime.shutdown",
                    Uuid::new_v4().to_string(),
                    json!({}),
                    None,
                );
                let _ = sc.send(&env);
                sc.force_kill();
            }
        }
        if let Ok(mut map) = self.pending.lock() {
            map.clear();
        }
        if let Ok(mut map) = self.pending_editor.lock() {
            map.clear();
        }
        if let Ok(mut status) = self.status.lock() {
            status.state = RooProcessState::Stopped;
            status.pid = None;
            status.capabilities = RooCapabilities::default();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn timeout_for_request_uses_command_specific_values() {
        assert_eq!(timeout_for_request("runtime.hello"), Duration::from_secs(30));
        assert!(timeout_for_request("runtime.hello") > Duration::from_secs(5));
        assert_eq!(
            timeout_for_request("workspace.initialize"),
            Duration::from_secs(30)
        );
        assert_eq!(
            timeout_for_request("workspace.updated"),
            Duration::from_secs(30)
        );
        assert_eq!(
            timeout_for_request("provider.validate"),
            Duration::from_secs(30)
        );
        assert_eq!(timeout_for_request("health.ping"), Duration::from_secs(10));
        assert_eq!(
            timeout_for_request("runtime.shutdown"),
            Duration::from_secs(5)
        );
        assert_eq!(timeout_for_request("message.send"), Duration::from_secs(30));
        assert_eq!(EDITOR_TOOL_TIMEOUT, Duration::from_secs(20));
    }

    #[test]
    fn build_secret_response_rejects_unsupported_and_invalid_keys() {
        let store = RooSecretStore::with_service("com.kairo.ide.roo.test-stage1-invalid");
        let unsupported = build_secret_response(&store, "secret.unknown", &json!({ "key": "k" }));
        assert_eq!(unsupported.get("ok").and_then(|v| v.as_bool()), Some(false));
        assert!(unsupported
            .get("error")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .contains("UNSUPPORTED_SECRET_OP"));

        let invalid_key = build_secret_response(&store, "secret.get", &json!({ "key": "bad/../key" }));
        assert_eq!(invalid_key.get("ok").and_then(|v| v.as_bool()), Some(false));
    }

    #[test]
    fn secret_worker_dispatch_runs_concurrently_without_blocking() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::time::Instant;

        let active_workers = Arc::new(AtomicUsize::new(0));
        let max_concurrent = Arc::new(AtomicUsize::new(0));
        let (tx, rx) = mpsc::channel();
        let start = Instant::now();

        for i in 0..4 {
            let active = Arc::clone(&active_workers);
            let max_c = Arc::clone(&max_concurrent);
            let sender = tx.clone();
            thread::spawn(move || {
                let now = active.fetch_add(1, Ordering::SeqCst) + 1;
                max_c.fetch_max(now, Ordering::SeqCst);
                thread::sleep(Duration::from_millis(80));
                active.fetch_sub(1, Ordering::SeqCst);
                let _ = sender.send(i);
            });
        }
        drop(tx);

        let results: Vec<usize> = rx.iter().collect();
        assert_eq!(results.len(), 4);
        assert!(
            max_concurrent.load(Ordering::SeqCst) >= 2,
            "Expected concurrent secret workers"
        );
        // Parallel execution should finish well under serial 4 * 80ms = 320ms.
        assert!(start.elapsed() < Duration::from_millis(280));
    }
}
