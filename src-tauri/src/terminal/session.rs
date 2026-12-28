use super::error::TerminalError;
use super::shells::{
    resolve_shell, resolve_working_directory_with_guard, sanitize_env_vars, validate_shell_args,
    validate_shell_executable,
};
use super::types::{
    SessionStatus, ShellProfile, TerminalCreateConfig, TerminalExitPayload, TerminalSessionInfo,
};
use crate::security::WorkspaceGuard;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use std::collections::{HashMap, VecDeque};
use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU16, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Runtime};
use uuid::Uuid;

pub const DEFAULT_TERMINAL_COLS: u16 = 80;
pub const DEFAULT_TERMINAL_ROWS: u16 = 24;
pub const BUFFER_READ_SIZE: usize = 16384;
pub const MAX_SESSION_OUTPUT_BYTES: usize = 262_144; // 256 KiB bounded ring buffer

pub struct TerminalSession {
    pub session_id: String,
    pub pid: Option<u32>,
    pub shell: String,
    pub args: Vec<String>,
    pub cwd: String,
    pub master: Mutex<Box<dyn MasterPty + Send>>,
    pub writer: Mutex<Box<dyn Write + Send>>,
    pub child: Mutex<Box<dyn Child + Send + Sync>>,
    pub status: Mutex<SessionStatus>,
    pub exit_code: Mutex<Option<i32>>,
    pub cols: AtomicU16,
    pub rows: AtomicU16,
    pub created_at: u64,
    pub is_shutting_down: Arc<AtomicBool>,
    pub workspace_id: Option<String>,
    pub output_buffer: Mutex<VecDeque<u8>>,
    pub output_truncated: AtomicBool,
}

/// Validated launch configuration resolved prior to spawning a PTY child process.
#[derive(Debug)]
pub struct PreparedTerminalLaunch {
    pub shell_exec: String,
    pub shell_args: Vec<String>,
    pub sanitized_env: Vec<(String, String)>,
    pub cwd_path: std::path::PathBuf,
}

/// Resolves and validates shell executable, interactive arguments, sanitized environment
/// variables, and working directory before PTY spawn.
pub fn prepare_terminal_launch(
    config: &TerminalCreateConfig,
    workspace_root: Option<&Path>,
    workspace_guard: Option<&WorkspaceGuard>,
    custom_profile: Option<&ShellProfile>,
) -> Result<PreparedTerminalLaunch, TerminalError> {
    if config.executable.is_some() {
        return Err(TerminalError::UnauthorizedExecutable(
            "Direct executable overrides are not permitted. Select a discovered or registered shell profile.".to_string(),
        ));
    }

    let (shell_exec, default_args, profile_env, profile_cwd) = if let Some(profile) = custom_profile
    {
        let valid_exec = validate_shell_executable(&profile.executable, workspace_guard)?;
        let valid_args = validate_shell_args(profile.args.as_deref().unwrap_or(&[]))?;
        (
            WorkspaceGuard::display_path(&valid_exec),
            valid_args,
            profile.env.clone(),
            profile.cwd.clone(),
        )
    } else {
        let (exec, args) = resolve_shell(config.shell_id.as_deref())?;
        (exec, args, None, None)
    };

    let shell_args = if let Some(ref requested_args) = config.args {
        validate_shell_args(requested_args)?
    } else {
        default_args
    };

    let mut merged_env: HashMap<String, String> = HashMap::new();
    if let Some(ref p_env) = profile_env {
        for (k, v) in p_env {
            merged_env.insert(k.clone(), v.clone());
        }
    }
    if let Some(ref c_env) = config.env {
        for (k, v) in c_env {
            merged_env.insert(k.clone(), v.clone());
        }
    }
    let sanitized_env = sanitize_env_vars(&merged_env)?;

    let requested_cwd = config.cwd.as_deref().or(profile_cwd.as_deref());
    let cwd_path =
        resolve_working_directory_with_guard(requested_cwd, workspace_root, workspace_guard)?;

    Ok(PreparedTerminalLaunch {
        shell_exec,
        shell_args,
        sanitized_env,
        cwd_path,
    })
}

impl TerminalSession {
    /// Creates and spawns a new PTY terminal session.
    pub fn new<R: Runtime>(
        app: &AppHandle<R>,
        config: TerminalCreateConfig,
        workspace_root: Option<&Path>,
        workspace_guard: Option<&WorkspaceGuard>,
        custom_profile: Option<&ShellProfile>,
    ) -> Result<Arc<Self>, TerminalError> {
        let session_id = Uuid::new_v4().to_string();

        let PreparedTerminalLaunch {
            shell_exec,
            shell_args,
            sanitized_env,
            cwd_path,
        } = prepare_terminal_launch(&config, workspace_root, workspace_guard, custom_profile)?;
        let cwd_str = cwd_path.to_string_lossy().to_string();

        let initial_cols = config.cols.unwrap_or(DEFAULT_TERMINAL_COLS);
        let initial_rows = config.rows.unwrap_or(DEFAULT_TERMINAL_ROWS);

        let pty_system = native_pty_system();
        let pair = pty_system
            .openpty(PtySize {
                rows: initial_rows,
                cols: initial_cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| {
                TerminalError::PtySpawnFailed(format!("Failed to open PTY pair: {}", e))
            })?;

        let mut cmd = CommandBuilder::new(&shell_exec);
        cmd.args(&shell_args);
        cmd.cwd(&cwd_path);

        for (key, val) in sanitized_env {
            cmd.env(key, val);
        }

        // Standard terminal environment hints (set after sanitized overrides)
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");

        let mut child = pair.slave.spawn_command(cmd).map_err(|e| {
            TerminalError::PtySpawnFailed(format!("Failed to spawn child process: {}", e))
        })?;
        // Release the slave PTY handle immediately in the parent so master reads receive EOF when the child exits.
        drop(pair.slave);

        let pid = child.process_id();

        let writer = match pair.master.take_writer() {
            Ok(w) => w,
            Err(e) => {
                let _ = child.kill();
                return Err(TerminalError::PtySpawnFailed(format!(
                    "Failed to take master PTY writer: {}",
                    e
                )));
            }
        };

        let mut reader = match pair.master.try_clone_reader() {
            Ok(r) => r,
            Err(e) => {
                let _ = child.kill();
                return Err(TerminalError::PtySpawnFailed(format!(
                    "Failed to clone master PTY reader: {}",
                    e
                )));
            }
        };

        let created_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;

        let workspace_id = config.workspace_id.clone();
        let is_shutting_down = Arc::new(AtomicBool::new(false));

        let session = Arc::new(Self {
            session_id: session_id.clone(),
            pid,
            shell: shell_exec,
            args: shell_args,
            cwd: cwd_str,
            master: Mutex::new(pair.master),
            writer: Mutex::new(writer),
            child: Mutex::new(child),
            status: Mutex::new(SessionStatus::Running),
            exit_code: Mutex::new(None),
            cols: AtomicU16::new(initial_cols),
            rows: AtomicU16::new(initial_rows),
            created_at,
            is_shutting_down: Arc::clone(&is_shutting_down),
            workspace_id,
            output_buffer: Mutex::new(VecDeque::new()),
            output_truncated: AtomicBool::new(false),
        });

        let app_handle = app.clone();
        let session_weak = Arc::downgrade(&session);
        let event_data_name = format!("terminal:data:{}", session_id);
        let event_exit_name = format!("terminal:exit:{}", session_id);
        let shutdown_flag = Arc::clone(&is_shutting_down);

        if let Err(e) = thread::Builder::new()
            .name(format!("kairo-term-reader-{}", &session_id[..8]))
            .spawn(move || {
                let mut buffer = [0u8; BUFFER_READ_SIZE];
                let mut residual = Vec::new();

                loop {
                    if shutdown_flag.load(Ordering::Acquire) {
                        break;
                    }

                    match reader.read(&mut buffer) {
                        Ok(0) => {
                            if !residual.is_empty() {
                                let text = String::from_utf8_lossy(&residual).to_string();
                                let _ = app_handle.emit(&event_data_name, text);
                            }
                            break;
                        }
                        Ok(n) => {
                            let mut data = if residual.is_empty() {
                                buffer[..n].to_vec()
                            } else {
                                let mut d = std::mem::take(&mut residual);
                                d.extend_from_slice(&buffer[..n]);
                                d
                            };

                            let mut valid_up_to = data.len();
                            let len = data.len();
                            for i in 1..=3.min(len) {
                                let b = data[len - i];
                                if (b & 0x80) == 0 {
                                    break;
                                } else if (b & 0b1110_0000) == 0b1100_0000 {
                                    if i < 2 {
                                        valid_up_to = len - i;
                                    }
                                    break;
                                } else if (b & 0b1111_0000) == 0b1110_0000 {
                                    if i < 3 {
                                        valid_up_to = len - i;
                                    }
                                    break;
                                } else if (b & 0b1111_1000) == 0b1111_0000 {
                                    if i < 4 {
                                        valid_up_to = len - i;
                                    }
                                    break;
                                }
                            }

                            if valid_up_to < data.len() {
                                residual = data.split_off(valid_up_to);
                            }

                            if !data.is_empty() {
                                let text = String::from_utf8_lossy(&data).to_string();
                                if let Some(session_arc) = session_weak.upgrade() {
                                    session_arc.append_output(text.as_bytes());
                                }
                                let _ = app_handle.emit(&event_data_name, text);
                            }
                        }
                        Err(err) => {
                            if !shutdown_flag.load(Ordering::Acquire) {
                                log::debug!(
                                    "[TerminalSession] PTY reader exited for session {}: {}",
                                    session_id,
                                    err
                                );
                            }
                            break;
                        }
                    }
                }

                if let Some(session_arc) = session_weak.upgrade() {
                    let code = loop {
                        let try_status = if let Ok(mut child_guard) = session_arc.child.lock() {
                            if shutdown_flag.load(Ordering::Acquire) {
                                let _ = child_guard.kill();
                            }
                            child_guard.try_wait()
                        } else {
                            break -1;
                        };

                        match try_status {
                            Ok(Some(status)) => break status.exit_code() as i32,
                            Ok(None) => {
                                thread::sleep(std::time::Duration::from_millis(15));
                            }
                            Err(_) => break -1,
                        }
                    };

                    if let Ok(mut status_guard) = session_arc.status.lock() {
                        *status_guard = SessionStatus::Exited;
                    }
                    if let Ok(mut code_guard) = session_arc.exit_code.lock() {
                        *code_guard = Some(code);
                    }

                    let exit_payload = TerminalExitPayload {
                        session_id: session_id.clone(),
                        code: Some(code),
                    };

                    let _ = app_handle.emit(&event_exit_name, exit_payload);
                }
            })
        {
            let _ = session.kill();
            return Err(TerminalError::PtySpawnFailed(format!(
                "Failed to spawn reader thread: {}",
                e
            )));
        }

        Ok(session)
    }

    /// Writes raw input data (keystrokes, pastes, control signals) to the PTY master.
    pub fn write(&self, data: &[u8]) -> Result<(), TerminalError> {
        if self.is_shutting_down.load(Ordering::Acquire) {
            return Ok(());
        }

        if let Ok(status) = self.status.lock() {
            if *status == SessionStatus::Exited {
                return Ok(());
            }
        }

        let mut writer_guard = self.writer.lock().map_err(|_| {
            TerminalError::PtyWriteFailed("Failed to acquire PTY writer lock".to_string())
        })?;

        writer_guard.write_all(data).map_err(|e| {
            TerminalError::PtyWriteFailed(format!("Failed to write to master PTY: {}", e))
        })?;

        writer_guard.flush().map_err(|e| {
            TerminalError::PtyWriteFailed(format!("Failed to flush master PTY: {}", e))
        })?;

        Ok(())
    }

    /// Resizes the physical dimensions (cols & rows) of the PTY session.
    pub fn resize(&self, cols: u16, rows: u16) -> Result<(), TerminalError> {
        if cols == 0 || rows == 0 {
            return Ok(());
        }

        let master_guard = self.master.lock().map_err(|_| {
            TerminalError::PtyResizeFailed("Failed to acquire PTY master lock".to_string())
        })?;

        master_guard
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| TerminalError::PtyResizeFailed(format!("PTY resize failed: {}", e)))?;

        self.cols.store(cols, Ordering::Release);
        self.rows.store(rows, Ordering::Release);

        Ok(())
    }

    /// Gracefully interrupts and then terminates the process tree, signaling shutdown.
    pub fn kill(&self) -> Result<(), TerminalError> {
        self.is_shutting_down.store(true, Ordering::Release);

        let already_exited = if let Ok(status) = self.status.lock() {
            *status == SessionStatus::Exited
        } else {
            false
        };

        if !already_exited {
            if let Ok(mut writer_guard) = self.writer.lock() {
                let _ = writer_guard.write_all(b"\x03");
                let _ = writer_guard.flush();
            }

            if let Some(pid) = self.pid {
                #[cfg(windows)]
                {
                    let mut kill_cmd = std::process::Command::new("taskkill");
                    kill_cmd.args(["/pid", &pid.to_string(), "/T", "/F"]);
                    use std::os::windows::process::CommandExt;
                    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                    kill_cmd.creation_flags(CREATE_NO_WINDOW);
                    let _ = kill_cmd.status();
                }

                #[cfg(not(windows))]
                {
                    let _ = std::process::Command::new("kill")
                        .args(["-TERM", &format!("-{}", pid)])
                        .status();
                    std::thread::sleep(std::time::Duration::from_millis(50));
                    let _ = std::process::Command::new("kill")
                        .args(["-KILL", &format!("-{}", pid)])
                        .status();
                }
            }

            if let Ok(mut child_guard) = self.child.lock() {
                let _ = child_guard.kill();
            }
        }

        if let Ok(mut status_guard) = self.status.lock() {
            *status_guard = SessionStatus::Exited;
        }

        Ok(())
    }

    /// Returns a serializable snapshot of the terminal session information,
    /// returning a structured error if internal session mutexes are poisoned.
    pub fn get_info(&self) -> Result<TerminalSessionInfo, TerminalError> {
        let status = self
            .status
            .lock()
            .map_err(|_| TerminalError::LockPoisoned("Terminal status mutex poisoned".to_string()))?
            .clone();
        let exit_code = *self.exit_code.lock().map_err(|_| {
            TerminalError::LockPoisoned("Terminal exit_code mutex poisoned".to_string())
        })?;

        Ok(TerminalSessionInfo {
            session_id: self.session_id.clone(),
            pid: self.pid,
            shell: self.shell.clone(),
            args: self.args.clone(),
            cwd: self.cwd.clone(),
            cols: self.cols.load(Ordering::Acquire),
            rows: self.rows.load(Ordering::Acquire),
            status,
            created_at: self.created_at,
            exit_code,
            workspace_id: self.workspace_id.clone(),
        })
    }

    /// Appends UTF-8 PTY output into a bounded per-session ring buffer (max 256 KiB).
    pub fn append_output(&self, bytes: &[u8]) {
        if bytes.is_empty() {
            return;
        }
        if let Ok(mut buf) = self.output_buffer.lock() {
            if bytes.len() >= MAX_SESSION_OUTPUT_BYTES {
                buf.clear();
                buf.extend(&bytes[bytes.len() - MAX_SESSION_OUTPUT_BYTES..]);
                self.output_truncated.store(true, Ordering::Release);
                return;
            }
            let overflow = (buf.len() + bytes.len()).saturating_sub(MAX_SESSION_OUTPUT_BYTES);
            if overflow > 0 {
                for _ in 0..overflow {
                    buf.pop_front();
                }
                self.output_truncated.store(true, Ordering::Release);
            }
            buf.extend(bytes);
        }
    }

    /// Returns a tail snapshot of up to `max_bytes` from this session's output buffer.
    pub fn read_output(&self, max_bytes: usize) -> Result<(String, bool), TerminalError> {
        let cap = max_bytes.clamp(1, MAX_SESSION_OUTPUT_BYTES);
        let buf = self
            .output_buffer
            .lock()
            .map_err(|_| TerminalError::LockPoisoned("Terminal output buffer mutex poisoned".to_string()))?;
        let was_truncated = self.output_truncated.load(Ordering::Acquire) || buf.len() > cap;
        let skip = buf.len().saturating_sub(cap);
        let slice: Vec<u8> = buf.iter().skip(skip).copied().collect();
        Ok((String::from_utf8_lossy(&slice).to_string(), was_truncated))
    }
}

impl Drop for TerminalSession {
    fn drop(&mut self) {
        let _ = self.kill();
    }
}
