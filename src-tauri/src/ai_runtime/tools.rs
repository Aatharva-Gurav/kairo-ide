use super::events::emit_fs_changed;
use crate::commands::fs::{
    fs_copy_impl, fs_create_directory_impl, fs_create_file_impl, fs_delete_impl, fs_exists_impl,
    fs_get_metadata_impl, fs_list_workspace_files_impl, fs_read_directory_impl,
    fs_read_file_impl, fs_rename_impl, fs_search_workspace_impl, fs_write_file_impl,
    SearchQueryOptions,
};
use crate::commands::workspace::app_open_url;
use crate::security::{FsSecurityError, WorkspaceGuard};
use crate::terminal::{TerminalCreateConfig, TerminalError, TerminalManager};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Component, Path};
use tauri::{AppHandle, Runtime};

const MAX_TERMINAL_WRITE_BYTES: usize = 65_536;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolRequestPayload {
    pub tool: String,
    #[serde(default)]
    pub args: Value,
    #[serde(default)]
    pub approved: bool,
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub workspace_generation: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolErrorInfo {
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolResponsePayload {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<ToolErrorInfo>,
}

impl ToolResponsePayload {
    pub fn ok(result: Value) -> Self {
        Self {
            ok: true,
            result: Some(result),
            error: None,
        }
    }

    pub fn err(code: &str, message: impl Into<String>) -> Self {
        Self {
            ok: false,
            result: None,
            error: Some(ToolErrorInfo {
                code: code.to_string(),
                message: message.into(),
            }),
        }
    }
}

pub fn map_fs_error(err: FsSecurityError) -> ToolResponsePayload {
    let code = match err {
        FsSecurityError::NoActiveWorkspace => "NO_ACTIVE_WORKSPACE",
        FsSecurityError::StaleWorkspaceToken => "STALE_WORKSPACE",
        FsSecurityError::PathOutsideWorkspace(_) => "OUTSIDE_WORKSPACE",
        FsSecurityError::TraversalDetected(_) => "PATH_TRAVERSAL",
        FsSecurityError::UnsupportedPathFormat(_) => "INVALID_PATH",
        FsSecurityError::SymlinkOrJunctionBlocked(_) => "SYMLINK_BLOCKED",
        FsSecurityError::SensitivePathBlocked(_) => "SENSITIVE_PATH",
        FsSecurityError::WorkspaceRootMutationBlocked(_) => "ROOT_MUTATION_BLOCKED",
        FsSecurityError::InvalidWorkspaceRoot(_) => "INVALID_WORKSPACE",
        FsSecurityError::NotFound(_) => "NOT_FOUND",
        FsSecurityError::AlreadyExists(_) => "ALREADY_EXISTS",
        FsSecurityError::InvalidOperation(_) => "INVALID_OPERATION",
        FsSecurityError::Io(_) => "IO_ERROR",
    };
    ToolResponsePayload::err(code, err.to_string())
}

pub fn map_terminal_error(err: TerminalError) -> ToolResponsePayload {
    let code = match err {
        TerminalError::SessionNotFound(_) => "SESSION_NOT_FOUND",
        TerminalError::ShellNotFound(_) => "SHELL_NOT_FOUND",
        TerminalError::UnauthorizedExecutable(_) => "UNAUTHORIZED_EXECUTABLE",
        TerminalError::InvalidArguments(_) => "INVALID_TOOL_ARGS",
        TerminalError::BlockedEnvironmentVariable(_) => "BLOCKED_ENV",
        TerminalError::InvalidProfile(_) => "INVALID_PROFILE",
        TerminalError::InvalidWorkingDirectory(_) => "INVALID_WORKING_DIRECTORY",
        TerminalError::PtySpawnFailed(_) => "PTY_SPAWN_FAILED",
        TerminalError::PtyWriteFailed(_) => "PTY_WRITE_FAILED",
        TerminalError::PtyResizeFailed(_) => "PTY_RESIZE_FAILED",
        TerminalError::ProcessKillFailed(_) => "PROCESS_KILL_FAILED",
        TerminalError::LockPoisoned(_) => "INTERNAL_ERROR",
        TerminalError::Io(_) => "IO_ERROR",
    };
    ToolResponsePayload::err(code, err.to_string())
}

pub fn is_editor_tool(tool: &str) -> bool {
    matches!(
        tool,
        "editor.get_active"
            | "editor.open_file"
            | "editor.update_content"
            | "editor.save_document"
    )
}

/// Interactive UI & clipboard requests routed to Kairo's frontend bridge
/// (reusing the correlated `kairo-ai://editor-request` / `kairo_ai_tool_result` channel).
pub fn is_ui_bridge_tool(tool: &str) -> bool {
    matches!(
        tool,
        "ui.show_message"
            | "ui.show_input_box"
            | "ui.show_quick_pick"
            | "env.clipboard_read"
            | "env.clipboard_write"
    )
}

pub fn requires_approval(tool: &str) -> bool {
    matches!(tool, "fs.delete" | "terminal.create" | "terminal.write")
}

/// Validates session ID and workspace generation before running any tool.
pub fn validate_request_context(
    req: &ToolRequestPayload,
    active_session_id: Option<&str>,
    workspace_guard: &WorkspaceGuard,
) -> Result<(), ToolResponsePayload> {
    if let (Some(expected), Some(actual)) = (active_session_id, req.session_id.as_deref()) {
        if expected != actual {
            return Err(ToolResponsePayload::err(
                "STALE_SESSION",
                "Tool request originated from an obsolete runtime session.",
            ));
        }
    }

    if let Some(expected_gen) = req.workspace_generation {
        if let Err(err) = workspace_guard.ensure_generation(expected_gen) {
            return Err(map_fs_error(err));
        }
    }

    if requires_approval(&req.tool) && !req.approved {
        return Err(ToolResponsePayload::err(
            "APPROVAL_REQUIRED",
            format!("Tool '{}' requires explicit user approval.", req.tool),
        ));
    }

    Ok(())
}

/// Resolves a workspace-relative or absolute path string before passing it to `WorkspaceGuard`.
/// Always rejects empty paths and `..` traversal components.
pub fn resolve_tool_path(
    guard: &WorkspaceGuard,
    raw: &str,
) -> Result<String, FsSecurityError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(FsSecurityError::UnsupportedPathFormat(
            "Path cannot be empty.".to_string(),
        ));
    }

    let path = Path::new(trimmed);
    for component in path.components() {
        if matches!(component, Component::ParentDir) {
            return Err(FsSecurityError::TraversalDetected(trimmed.to_string()));
        }
    }

    if path.is_absolute() {
        return Ok(trimmed.to_string());
    }

    let snapshot = guard.snapshot()?;
    let root = snapshot
        .authorized_roots
        .first()
        .ok_or(FsSecurityError::NoActiveWorkspace)?;
    Ok(WorkspaceGuard::display_path(&root.join(path)))
}

fn required_string<'a>(args: &'a Value, key: &str) -> Result<&'a str, ToolResponsePayload> {
    args.get(key)
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| {
            ToolResponsePayload::err(
                "INVALID_TOOL_ARGS",
                format!("Missing or empty string argument '{}'.", key),
            )
        })
}

fn optional_string(args: &Value, key: &str) -> Option<String> {
    args.get(key)
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from)
}

/// Validates and normalizes an editor tool request's `path` argument (if required)
/// via `WorkspaceGuard` before emitting it to Kairo's frontend Monaco bridge.
pub fn prepare_editor_tool_args(
    tool: &str,
    args: &Value,
    guard: &WorkspaceGuard,
) -> Result<Value, ToolResponsePayload> {
    let mut normalized = args.clone();
    match tool {
        "editor.get_active" => Ok(normalized),
        "editor.open_file" => {
            let raw_path = required_string(args, "path")?;
            let resolved = resolve_tool_path(guard, raw_path).map_err(map_fs_error)?;
            let (canonical, gen) = guard
                .validate_existing_file(&resolved, true)
                .map_err(map_fs_error)?;
            if let Some(obj) = normalized.as_object_mut() {
                obj.insert(
                    "path".to_string(),
                    json!(WorkspaceGuard::display_path(&canonical)),
                );
                obj.insert("workspaceGeneration".to_string(), json!(gen));
            }
            Ok(normalized)
        }
        "editor.update_content" => {
            let raw_path = required_string(args, "path")?;
            if args.get("content").and_then(|v| v.as_str()).is_none() {
                return Err(ToolResponsePayload::err(
                    "INVALID_TOOL_ARGS",
                    "Missing string argument 'content'.",
                ));
            }
            let resolved = resolve_tool_path(guard, raw_path).map_err(map_fs_error)?;
            let (canonical, gen) = guard
                .validate_existing_file(&resolved, true)
                .map_err(map_fs_error)?;
            if let Some(obj) = normalized.as_object_mut() {
                obj.insert(
                    "path".to_string(),
                    json!(WorkspaceGuard::display_path(&canonical)),
                );
                obj.insert("workspaceGeneration".to_string(), json!(gen));
            }
            Ok(normalized)
        }
        "editor.save_document" => {
            if let Some(raw_path) = optional_string(args, "path") {
                let resolved = resolve_tool_path(guard, &raw_path).map_err(map_fs_error)?;
                let (canonical, gen) = guard
                    .validate_existing_file(&resolved, true)
                    .map_err(map_fs_error)?;
                if let Some(obj) = normalized.as_object_mut() {
                    obj.insert(
                        "path".to_string(),
                        json!(WorkspaceGuard::display_path(&canonical)),
                    );
                    obj.insert("workspaceGeneration".to_string(), json!(gen));
                }
            }
            Ok(normalized)
        }
        _ => Err(ToolResponsePayload::err(
            "UNSUPPORTED_TOOL",
            format!("Unsupported editor tool '{}'.", tool),
        )),
    }
}

/// Executes non-editor Kairo tools directly in Rust reusing existing
/// `commands::fs::fs_*_impl`, `WorkspaceGuard`, and `TerminalManager`.
pub fn execute_native_tool<R: Runtime>(
    app: &AppHandle<R>,
    req: &ToolRequestPayload,
    workspace_guard: &WorkspaceGuard,
    terminal_manager: &TerminalManager,
) -> ToolResponsePayload {
    let args = &req.args;

    match req.tool.as_str() {
        "workspace.info" => match workspace_guard.snapshot() {
            Ok(snapshot) => {
                let roots: Vec<String> = snapshot
                    .authorized_roots
                    .iter()
                    .map(|p| WorkspaceGuard::display_path(p))
                    .collect();
                let root_path = roots.first().cloned();
                ToolResponsePayload::ok(json!({
                    "rootPath": root_path,
                    "roots": roots,
                    "workspaceId": snapshot.workspace_id,
                    "generation": snapshot.generation,
                }))
            }
            Err(_) => ToolResponsePayload::ok(json!({
                "rootPath": Value::Null,
                "roots": [],
                "workspaceId": Value::Null,
                "generation": 0,
            })),
        },

        "fs.read_file" => {
            let raw_path = match required_string(args, "path") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let resolved = match resolve_tool_path(workspace_guard, raw_path) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            match fs_read_file_impl(workspace_guard, resolved) {
                Ok(content) => ToolResponsePayload::ok(
                    serde_json::to_value(content).unwrap_or(Value::Null),
                ),
                Err(e) => map_fs_error(e),
            }
        }

        "fs.write_file" => {
            let raw_path = match required_string(args, "path") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let content = match args.get("content").and_then(|v| v.as_str()) {
                Some(c) => c.to_string(),
                None => {
                    return ToolResponsePayload::err(
                        "INVALID_TOOL_ARGS",
                        "Missing string argument 'content'.",
                    )
                }
            };
            let resolved = match resolve_tool_path(workspace_guard, raw_path) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            if let Err(e) = workspace_guard.validate_target_path(&resolved, false) {
                return map_fs_error(e);
            }
            match fs_write_file_impl(workspace_guard, resolved.clone(), content) {
                Ok(()) => {
                    emit_fs_changed(app, &resolved);
                    ToolResponsePayload::ok(json!({ "written": true, "path": resolved }))
                }
                Err(e) => map_fs_error(e),
            }
        }

        "fs.create_file" => {
            let raw_path = match required_string(args, "path") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let resolved = match resolve_tool_path(workspace_guard, raw_path) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            match fs_create_file_impl(workspace_guard, resolved.clone()) {
                Ok(()) => {
                    emit_fs_changed(app, &resolved);
                    ToolResponsePayload::ok(json!({ "created": true, "path": resolved }))
                }
                Err(e) => map_fs_error(e),
            }
        }

        "fs.create_directory" => {
            let raw_path = match required_string(args, "path") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let resolved = match resolve_tool_path(workspace_guard, raw_path) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            match fs_create_directory_impl(workspace_guard, resolved.clone()) {
                Ok(()) => {
                    emit_fs_changed(app, &resolved);
                    ToolResponsePayload::ok(json!({ "created": true, "path": resolved }))
                }
                Err(e) => map_fs_error(e),
            }
        }

        "fs.rename" => {
            let raw_old = match required_string(args, "oldPath") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let raw_new = match required_string(args, "newPath") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let old_resolved = match resolve_tool_path(workspace_guard, raw_old) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            let new_resolved = match resolve_tool_path(workspace_guard, raw_new) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            match fs_rename_impl(workspace_guard, old_resolved, new_resolved.clone()) {
                Ok(()) => {
                    emit_fs_changed(app, &new_resolved);
                    ToolResponsePayload::ok(json!({ "renamed": true, "path": new_resolved }))
                }
                Err(e) => map_fs_error(e),
            }
        }

        "fs.copy" => {
            let raw_src = match required_string(args, "srcPath") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let raw_dest = match required_string(args, "destPath") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let overwrite = args
                .get("overwrite")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let src_resolved = match resolve_tool_path(workspace_guard, raw_src) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            let dest_resolved = match resolve_tool_path(workspace_guard, raw_dest) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            if !overwrite {
                if let Ok(true) = fs_exists_impl(workspace_guard, dest_resolved.clone()) {
                    return ToolResponsePayload::err(
                        "ALREADY_EXISTS",
                        format!("Destination already exists: '{}'.", dest_resolved),
                    );
                }
            }
            match fs_copy_impl(workspace_guard, src_resolved, dest_resolved.clone()) {
                Ok(()) => {
                    emit_fs_changed(app, &dest_resolved);
                    ToolResponsePayload::ok(json!({ "copied": true, "path": dest_resolved }))
                }
                Err(e) => map_fs_error(e),
            }
        }

        "fs.delete" => {
            let raw_path = match required_string(args, "path") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let is_dir = args.get("isDir").and_then(|v| v.as_bool()).unwrap_or(false);
            let resolved = match resolve_tool_path(workspace_guard, raw_path) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            match fs_delete_impl(workspace_guard, resolved.clone(), is_dir) {
                Ok(()) => {
                    emit_fs_changed(app, &resolved);
                    ToolResponsePayload::ok(json!({ "deleted": true, "path": resolved }))
                }
                Err(e) => map_fs_error(e),
            }
        }

        "fs.read_directory" => {
            let raw_path = optional_string(args, "path");
            let target = match raw_path {
                Some(p) => match resolve_tool_path(workspace_guard, &p) {
                    Ok(r) => r,
                    Err(e) => return map_fs_error(e),
                },
                None => match workspace_guard.snapshot() {
                    Ok(snap) => match snap.authorized_roots.first() {
                        Some(root) => WorkspaceGuard::display_path(root),
                        None => return map_fs_error(FsSecurityError::NoActiveWorkspace),
                    },
                    Err(e) => return map_fs_error(e),
                },
            };
            let show_hidden = args.get("showHidden").and_then(|v| v.as_bool());
            match fs_read_directory_impl(workspace_guard, target, show_hidden) {
                Ok(entries) => ToolResponsePayload::ok(
                    serde_json::to_value(entries).unwrap_or(json!([])),
                ),
                Err(e) => map_fs_error(e),
            }
        }

        "fs.list_files" => {
            let root = match optional_string(args, "rootPath") {
                Some(p) => match resolve_tool_path(workspace_guard, &p) {
                    Ok(r) => r,
                    Err(e) => return map_fs_error(e),
                },
                None => match workspace_guard.snapshot() {
                    Ok(snap) => match snap.authorized_roots.first() {
                        Some(root) => WorkspaceGuard::display_path(root),
                        None => return map_fs_error(FsSecurityError::NoActiveWorkspace),
                    },
                    Err(e) => return map_fs_error(e),
                },
            };
            let max_files = args
                .get("maxFiles")
                .and_then(|v| v.as_u64())
                .map(|v| (v as usize).min(5_000));
            match fs_list_workspace_files_impl(workspace_guard, root, max_files) {
                Ok(files) => ToolResponsePayload::ok(json!({ "files": files })),
                Err(e) => map_fs_error(e),
            }
        }

        "fs.search" => {
            let query = match required_string(args, "query") {
                Ok(q) => q.to_string(),
                Err(e) => return e,
            };
            let root = match optional_string(args, "rootPath") {
                Some(p) => match resolve_tool_path(workspace_guard, &p) {
                    Ok(r) => r,
                    Err(e) => return map_fs_error(e),
                },
                None => match workspace_guard.snapshot() {
                    Ok(snap) => match snap.authorized_roots.first() {
                        Some(root) => WorkspaceGuard::display_path(root),
                        None => return map_fs_error(FsSecurityError::NoActiveWorkspace),
                    },
                    Err(e) => return map_fs_error(e),
                },
            };
            let options = SearchQueryOptions {
                is_case_sensitive: args
                    .get("caseSensitive")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
                is_whole_word: args
                    .get("wholeWord")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
                is_regex: args
                    .get("isRegex")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
                include_patterns: args
                    .get("includePatterns")
                    .and_then(|v| serde_json::from_value::<Vec<String>>(v.clone()).ok())
                    .unwrap_or_default(),
                exclude_patterns: args
                    .get("excludePatterns")
                    .and_then(|v| serde_json::from_value::<Vec<String>>(v.clone()).ok())
                    .unwrap_or_default(),
                max_results: args
                    .get("maxResults")
                    .and_then(|v| v.as_u64())
                    .map(|v| (v as usize).min(500)),
            };
            match fs_search_workspace_impl(workspace_guard, root, query, options) {
                Ok(matches) => ToolResponsePayload::ok(
                    serde_json::to_value(matches).unwrap_or(json!([])),
                ),
                Err(e) => map_fs_error(e),
            }
        }

        "fs.exists" => {
            let raw_path = match required_string(args, "path") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let resolved = match resolve_tool_path(workspace_guard, raw_path) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            match fs_exists_impl(workspace_guard, resolved) {
                Ok(exists) => ToolResponsePayload::ok(json!({ "exists": exists })),
                Err(e) => map_fs_error(e),
            }
        }

        "fs.metadata" => {
            let raw_path = match required_string(args, "path") {
                Ok(p) => p,
                Err(e) => return e,
            };
            let resolved = match resolve_tool_path(workspace_guard, raw_path) {
                Ok(p) => p,
                Err(e) => return map_fs_error(e),
            };
            match fs_get_metadata_impl(workspace_guard, resolved) {
                Ok(meta) => ToolResponsePayload::ok(
                    serde_json::to_value(meta).unwrap_or(Value::Null),
                ),
                Err(e) => map_fs_error(e),
            }
        }

        "terminal.list_sessions" => match terminal_manager.try_list_sessions() {
            Ok(sessions) => ToolResponsePayload::ok(
                serde_json::to_value(sessions).unwrap_or(json!([])),
            ),
            Err(e) => map_terminal_error(e),
        },

        "terminal.read_output" => {
            let session_id = match required_string(args, "sessionId") {
                Ok(s) => s,
                Err(e) => return e,
            };
            let max_bytes = args
                .get("maxBytes")
                .and_then(|v| v.as_u64())
                .map(|v| (v as usize).clamp(1, 262_144))
                .unwrap_or(65_536);
            match terminal_manager.read_session_output(session_id, max_bytes) {
                Ok(snap) => ToolResponsePayload::ok(
                    serde_json::to_value(snap).unwrap_or(Value::Null),
                ),
                Err(e) => map_terminal_error(e),
            }
        },

        "terminal.create" => {
            let snapshot = match workspace_guard.snapshot() {
                Ok(s) => s,
                Err(e) => return map_fs_error(e),
            };
            let default_root = match snapshot.authorized_roots.first() {
                Some(r) => WorkspaceGuard::display_path(r),
                None => return map_fs_error(FsSecurityError::NoActiveWorkspace),
            };
            let cwd = match optional_string(args, "cwd") {
                Some(raw_cwd) => {
                    let resolved = match resolve_tool_path(workspace_guard, &raw_cwd) {
                        Ok(r) => r,
                        Err(e) => return map_fs_error(e),
                    };
                    match workspace_guard.validate_existing_dir(&resolved) {
                        Ok((canon, _)) => WorkspaceGuard::display_path(&canon),
                        Err(e) => return map_fs_error(e),
                    }
                }
                None => default_root,
            };

            let config = TerminalCreateConfig {
                shell_id: optional_string(args, "shellId"),
                executable: optional_string(args, "executable"),
                args: args
                    .get("args")
                    .and_then(|v| serde_json::from_value::<Vec<String>>(v.clone()).ok()),
                cwd: Some(cwd),
                // Do not accept arbitrary env injection from tool requests.
                env: None,
                cols: args.get("cols").and_then(|v| v.as_u64()).map(|v| v as u16),
                rows: args.get("rows").and_then(|v| v.as_u64()).map(|v| v as u16),
                workspace_id: snapshot.workspace_id,
            };

            match terminal_manager.create_session(app, config, Some(workspace_guard)) {
                Ok(info) => ToolResponsePayload::ok(
                    serde_json::to_value(info).unwrap_or(Value::Null),
                ),
                Err(e) => map_terminal_error(e),
            }
        }

        "terminal.write" => {
            let session_id = match required_string(args, "sessionId") {
                Ok(s) => s,
                Err(e) => return e,
            };
            let data = match args.get("data").and_then(|v| v.as_str()) {
                Some(d) => d,
                None => {
                    return ToolResponsePayload::err(
                        "INVALID_TOOL_ARGS",
                        "Missing string argument 'data'.",
                    )
                }
            };
            if data.len() > MAX_TERMINAL_WRITE_BYTES {
                return ToolResponsePayload::err(
                    "INVALID_TOOL_ARGS",
                    format!(
                        "Terminal write exceeds maximum size of {} bytes.",
                        MAX_TERMINAL_WRITE_BYTES
                    ),
                );
            }
            match terminal_manager.write_session(session_id, data.as_bytes()) {
                Ok(()) => ToolResponsePayload::ok(json!({ "written": true })),
                Err(e) => map_terminal_error(e),
            }
        }

        "terminal.kill" => {
            let session_id = match required_string(args, "sessionId") {
                Ok(s) => s,
                Err(e) => return e,
            };
            match terminal_manager.kill_session(session_id) {
                Ok(()) => ToolResponsePayload::ok(json!({ "killed": true })),
                Err(e) => map_terminal_error(e),
            }
        }

        "env.open_external" => {
            let url = match required_string(args, "url") {
                Ok(u) => u,
                Err(e) => return e,
            };
            match app_open_url(url.to_string()) {
                Ok(()) => ToolResponsePayload::ok(json!({ "opened": true })),
                Err(msg) => ToolResponsePayload::err("INVALID_URL", msg),
            }
        }

        "ui.show_open_dialog" => {
            let mut dialog = rfd::FileDialog::new();
            if let Some(title) = optional_string(args, "title") {
                dialog = dialog.set_title(&title);
            }
            if let Some(default_uri) = optional_string(args, "defaultPath") {
                let p = Path::new(&default_uri);
                if p.is_dir() {
                    dialog = dialog.set_directory(p);
                } else if let Some(parent) = p.parent() {
                    if parent.is_dir() {
                        dialog = dialog.set_directory(parent);
                    }
                }
            }
            if let Some(filters) = args.get("filters").and_then(|v| v.as_object()) {
                for (name, exts_val) in filters {
                    if let Some(exts) = exts_val.as_array() {
                        let list: Vec<&str> = exts.iter().filter_map(|e| e.as_str()).collect();
                        if !list.is_empty() {
                            dialog = dialog.add_filter(name, &list);
                        }
                    }
                }
            }
            let can_select_folders = args
                .get("canSelectFolders")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let can_select_many = args
                .get("canSelectMany")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let paths: Option<Vec<String>> = if can_select_folders {
                if can_select_many {
                    dialog
                        .pick_folders()
                        .map(|v| v.into_iter().map(|p| WorkspaceGuard::display_path(&p)).collect())
                } else {
                    dialog
                        .pick_folder()
                        .map(|p| vec![WorkspaceGuard::display_path(&p)])
                }
            } else if can_select_many {
                dialog
                    .pick_files()
                    .map(|v| v.into_iter().map(|p| WorkspaceGuard::display_path(&p)).collect())
            } else {
                dialog
                    .pick_file()
                    .map(|p| vec![WorkspaceGuard::display_path(&p)])
            };
            ToolResponsePayload::ok(json!({ "paths": paths }))
        }

        "ui.show_save_dialog" => {
            let mut dialog = rfd::FileDialog::new();
            if let Some(title) = optional_string(args, "title") {
                dialog = dialog.set_title(&title);
            }
            if let Some(default_uri) = optional_string(args, "defaultPath") {
                let p = Path::new(&default_uri);
                if let Some(parent) = p.parent() {
                    if parent.is_dir() {
                        dialog = dialog.set_directory(parent);
                    }
                }
                if let Some(name) = p.file_name() {
                    dialog = dialog.set_file_name(name.to_string_lossy());
                }
            }
            if let Some(filters) = args.get("filters").and_then(|v| v.as_object()) {
                for (name, exts_val) in filters {
                    if let Some(exts) = exts_val.as_array() {
                        let list: Vec<&str> = exts.iter().filter_map(|e| e.as_str()).collect();
                        if !list.is_empty() {
                            dialog = dialog.add_filter(name, &list);
                        }
                    }
                }
            }
            let path = dialog.save_file().map(|p| WorkspaceGuard::display_path(&p));
            ToolResponsePayload::ok(json!({ "path": path }))
        }

        other => ToolResponsePayload::err(
            "UNSUPPORTED_TOOL",
            format!("Unsupported native tool '{}'.", other),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requires_approval_for_destructive_and_terminal_ops() {
        assert!(requires_approval("fs.delete"));
        assert!(requires_approval("terminal.create"));
        assert!(requires_approval("terminal.write"));
        assert!(!requires_approval("fs.read_file"));
        assert!(!requires_approval("workspace.info"));
    }

    #[test]
    fn rejects_unapproved_destructive_tool_request() {
        let guard = WorkspaceGuard::new();
        let req = ToolRequestPayload {
            tool: "fs.delete".to_string(),
            args: json!({ "path": "foo.txt" }),
            approved: false,
            session_id: None,
            workspace_generation: None,
        };
        let res = validate_request_context(&req, None, &guard).unwrap_err();
        assert_eq!(res.error.unwrap().code, "APPROVAL_REQUIRED");
    }

    #[test]
    fn rejects_stale_session_id() {
        let guard = WorkspaceGuard::new();
        let req = ToolRequestPayload {
            tool: "fs.read_file".to_string(),
            args: json!({ "path": "foo.txt" }),
            approved: false,
            session_id: Some("old-session".to_string()),
            workspace_generation: None,
        };
        let res = validate_request_context(&req, Some("new-session"), &guard).unwrap_err();
        assert_eq!(res.error.unwrap().code, "STALE_SESSION");
    }

    #[test]
    fn rejects_path_traversal_and_empty_paths() {
        let guard = WorkspaceGuard::new();
        assert!(matches!(
            resolve_tool_path(&guard, "../secret.txt"),
            Err(FsSecurityError::TraversalDetected(_))
        ));
        assert!(matches!(
            resolve_tool_path(&guard, "   "),
            Err(FsSecurityError::UnsupportedPathFormat(_))
        ));
    }

    #[test]
    fn creates_nested_dirs_and_writes_reads_files_inside_workspace() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("kairo-ai-tools-test-{}", stamp));
        std::fs::create_dir_all(&root).unwrap();

        let guard = WorkspaceGuard::new();
        guard
            .open_workspace(&WorkspaceGuard::display_path(&root), Some("ws-test".to_string()))
            .unwrap();

        // Nested directory creation
        let nested_dir = resolve_tool_path(&guard, "src/components/nested").unwrap();
        fs_create_directory_impl(&guard, nested_dir.clone()).unwrap();
        assert!(root.join("src/components/nested").is_dir());

        // Nested file write with auto-created parents
        let nested_file = resolve_tool_path(&guard, "deep/a/b/hello.txt").unwrap();
        guard.validate_target_path(&nested_file, false).unwrap();
        fs_write_file_impl(&guard, nested_file.clone(), "hello kairo".to_string()).unwrap();

        let read = fs_read_file_impl(&guard, nested_file.clone()).unwrap();
        assert_eq!(read.content, "hello kairo");

        // Conflict check on create_file when file already exists
        assert!(matches!(
            fs_create_file_impl(&guard, nested_file),
            Err(FsSecurityError::AlreadyExists(_))
        ));

        // Reject writing to a directory target
        assert!(matches!(
            fs_write_file_impl(&guard, nested_dir, "oops".to_string()),
            Err(FsSecurityError::InvalidOperation(_))
        ));

        // Reject outside-workspace write target
        let outside = std::env::temp_dir().join(format!("kairo-outside-{}.txt", stamp));
        let outside_str = WorkspaceGuard::display_path(&outside);
        assert!(matches!(
            guard.validate_target_path(&outside_str, false),
            Err(FsSecurityError::PathOutsideWorkspace(_))
        ));

        // Reject traversal path
        assert!(matches!(
            resolve_tool_path(&guard, "deep/../../escape.txt"),
            Err(FsSecurityError::TraversalDetected(_))
        ));

        let _ = std::fs::remove_dir_all(&root);
    }
}
