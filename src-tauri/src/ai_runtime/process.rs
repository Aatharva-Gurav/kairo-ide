use super::errors::RooError;
use super::protocol::{RuntimeEnvelope, MAX_PROTOCOL_LINE_BYTES};
use serde_json::json;
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use uuid::Uuid;

const MAX_STDERR_LINES: usize = 100;

/// Result of reading a single newline-delimited protocol frame with a strict byte cap.
#[derive(Debug, PartialEq, Eq)]
pub enum BoundedLineRead {
    Eof,
    Line(usize),
    Oversized(usize),
}

/// Reads bytes up to `\n` without allocating more than `max_bytes`.
/// When a line exceeds `max_bytes`, the buffer is cleared immediately and the
/// remaining bytes through `\n` (or EOF) are discarded so framing stays aligned
/// for subsequent messages.
pub fn read_bounded_line(
    reader: &mut impl BufRead,
    max_bytes: usize,
    out: &mut Vec<u8>,
) -> std::io::Result<BoundedLineRead> {
    out.clear();
    let mut overflowing = false;
    let mut total_bytes: usize = 0;

    loop {
        let available = reader.fill_buf()?;
        if available.is_empty() {
            if total_bytes == 0 {
                return Ok(BoundedLineRead::Eof);
            }
            return if overflowing {
                Ok(BoundedLineRead::Oversized(total_bytes))
            } else {
                Ok(BoundedLineRead::Line(total_bytes))
            };
        }

        if let Some(pos) = available.iter().position(|&b| b == b'\n') {
            let chunk_len = pos + 1;
            let content_len = if pos > 0 && available[pos - 1] == b'\r' {
                pos - 1
            } else {
                pos
            };
            // Measure payload bytes excluding trailing line terminators.
            if !overflowing {
                let effective_len = total_bytes.saturating_add(content_len);
                if effective_len > max_bytes {
                    out.clear();
                    overflowing = true;
                } else {
                    out.extend_from_slice(&available[..pos]);
                }
                total_bytes = effective_len;
            } else {
                total_bytes = total_bytes.saturating_add(pos);
            }
            reader.consume(chunk_len);
            return if overflowing {
                Ok(BoundedLineRead::Oversized(total_bytes))
            } else {
                Ok(BoundedLineRead::Line(out.len()))
            };
        }

        let chunk_len = available.len();
        if !overflowing {
            if total_bytes.saturating_add(chunk_len) > max_bytes {
                out.clear();
                overflowing = true;
            } else {
                out.extend_from_slice(available);
            }
        }
        total_bytes = total_bytes.saturating_add(chunk_len);
        reader.consume(chunk_len);
    }
}

fn synthetic_protocol_error(code: &str, message: String) -> RuntimeEnvelope {
    RuntimeEnvelope::new(
        "event.error",
        format!("supervisor-{}", Uuid::new_v4()),
        json!({ "code": code, "message": message }),
        None,
    )
}

/// Resolved runtime executables and script paths for the Roo sidecar.
#[derive(Debug, Clone)]
pub struct RuntimePaths {
    pub node_executable: PathBuf,
    pub host_script: PathBuf,
    pub using_bundled_node: bool,
}

/// Redacts obvious secret patterns from diagnostic stderr output before storing/logging.
pub fn redact_secrets(line: &str) -> String {
    let lower = line.to_lowercase();
    if lower.contains("api_key=")
        || lower.contains("apikey=")
        || lower.contains("authorization: bearer")
        || lower.contains("sk-ant-")
        || lower.contains("sk-proj-")
        || lower.contains("sk-or-")
    {
        return "[redacted sensitive diagnostic line]".to_string();
    }
    line.to_string()
}

/// Verifies required runtime host files exist and are non-empty before spawning.
pub fn verify_runtime_bundle(host_script: &Path) -> Result<(), RooError> {
    let host_meta = std::fs::metadata(host_script).map_err(|e| {
        RooError::ProcessSpawnFailed(format!(
            "Runtime host script missing at '{}': {}",
            host_script.display(),
            e
        ))
    })?;
    if !host_meta.is_file() || host_meta.len() == 0 {
        return Err(RooError::ProcessSpawnFailed(format!(
            "Runtime host script is invalid or empty at '{}'.",
            host_script.display()
        )));
    }

    if let Some(host_dir) = host_script.parent() {
        let ext_host = host_dir.join("extension-host.mjs");
        if !ext_host.is_file() {
            return Err(RooError::ProcessSpawnFailed(format!(
                "Missing required extension-host.mjs alongside '{}'.",
                host_script.display()
            )));
        }

        let bundle = host_dir.join("runtime").join("dist").join("extension.js");
        if bundle.exists() {
            let meta = std::fs::metadata(&bundle).map_err(|e| {
                RooError::ProcessSpawnFailed(format!(
                    "Unable to inspect runtime bundle '{}': {}",
                    bundle.display(),
                    e
                ))
            })?;
            if meta.len() == 0 {
                return Err(RooError::ProcessSpawnFailed(format!(
                    "Runtime bundle '{}' is empty/corrupted.",
                    bundle.display()
                )));
            }
        }
    }

    Ok(())
}

/// Resolves the Node.js runtime host script and executable across packaged
/// Tauri resource directories and local development repositories.
/// Never falls back to unrelated scratch directories or developer home paths.
pub fn resolve_runtime_paths(resource_dir: Option<&Path>) -> Result<RuntimePaths, RooError> {
    let mut host_candidates: Vec<PathBuf> = Vec::new();

    if let Some(res_dir) = resource_dir {
        host_candidates.push(res_dir.join("kairo-ai-host").join("host.mjs"));
        host_candidates.push(res_dir.join("runtime").join("kairo-ai-host").join("host.mjs"));
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            host_candidates.push(
                dir.join("resources")
                    .join("kairo-ai-host")
                    .join("host.mjs"),
            );
            host_candidates.push(dir.join("kairo-ai-host").join("host.mjs"));
        }
    }

    // Development-mode relative repo locations (running from src-tauri/ or repo root).
    host_candidates.push(
        PathBuf::from("..")
            .join("runtime")
            .join("kairo-ai-host")
            .join("host.mjs"),
    );
    host_candidates.push(
        PathBuf::from("runtime")
            .join("kairo-ai-host")
            .join("host.mjs"),
    );

    let host_script = host_candidates
        .into_iter()
        .find(|p| p.is_file())
        .ok_or_else(|| {
            RooError::ProcessSpawnFailed(
                "Could not locate kairo-ai-host/host.mjs in packaged resources or workspace."
                    .to_string(),
            )
        })?;

    let host_script = host_script
        .canonicalize()
        .map_err(|e| RooError::ProcessSpawnFailed(e.to_string()))?;

    verify_runtime_bundle(&host_script)?;

    let bundled_node_name = if cfg!(target_os = "windows") {
        "node.exe"
    } else {
        "node"
    };

    let mut node_candidates: Vec<PathBuf> = Vec::new();
    if let Some(host_dir) = host_script.parent() {
        node_candidates.push(host_dir.join(bundled_node_name));
        node_candidates.push(host_dir.join("runtime").join(bundled_node_name));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            node_candidates.push(dir.join(bundled_node_name));
        }
    }

    if let Some(bundled) = node_candidates.into_iter().find(|p| p.is_file()) {
        return Ok(RuntimePaths {
            node_executable: bundled,
            host_script,
            using_bundled_node: true,
        });
    }

    // Production builds must bundle a verified Node executable rather than
    // silently depending on an arbitrary system Node on the user's PATH.
    if !cfg!(debug_assertions) {
        return Err(RooError::ProcessSpawnFailed(format!(
            "MISSING_BUNDLED_NODE: Bundled '{}' not found in packaged application resources.",
            bundled_node_name
        )));
    }

    // Fallback to system `node` (development builds only when no bundled executable is staged).
    Ok(RuntimePaths {
        node_executable: PathBuf::from("node"),
        host_script,
        using_bundled_node: false,
    })
}

/// Backward-compatible helper returning only the resolved host script path.
pub fn resolve_host_script_path() -> Result<PathBuf, RooError> {
    resolve_runtime_paths(None).map(|p| p.host_script)
}

/// Terminates the entire process tree for `pid` on Windows so no orphaned
/// child processes (e.g. ripgrep or subshells) remain after shutdown.
#[cfg(target_os = "windows")]
fn kill_process_tree(pid: u32) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let _ = Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

#[cfg(not(target_os = "windows"))]
fn kill_process_tree(_pid: u32) {
    // Non-Windows platforms kill via Child::kill() directly.
}

pub struct ManagedSidecar {
    pid: u32,
    stdin: Arc<Mutex<Option<ChildStdin>>>,
    child: Arc<Mutex<Option<Child>>>,
    stderr_buffer: Arc<Mutex<VecDeque<String>>>,
}

impl ManagedSidecar {
    pub fn spawn<F, G>(
        node_executable: &Path,
        host_script: &Path,
        working_dir: Option<&PathBuf>,
        on_message: F,
        on_exit: G,
    ) -> Result<Self, RooError>
    where
        F: Fn(RuntimeEnvelope) + Send + 'static,
        G: Fn(Option<i32>, String) + Send + 'static,
    {
        let mut cmd = Command::new(node_executable);
        cmd.arg(host_script)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        if let Some(cwd) = working_dir {
            if cwd.is_dir() {
                cmd.current_dir(cwd);
            }
        }

        // Remove common secret-bearing environment variables so the runtime host
        // never inherits unrelated credentials.
        for key in [
            "ANTHROPIC_API_KEY",
            "OPENAI_API_KEY",
            "GEMINI_API_KEY",
            "OPENROUTER_API_KEY",
            "AWS_SECRET_ACCESS_KEY",
            "AWS_SESSION_TOKEN",
            "SUPABASE_SERVICE_ROLE_KEY",
        ] {
            cmd.env_remove(key);
        }

        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| RooError::ProcessSpawnFailed(e.to_string()))?;

        let pid = child.id();
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| RooError::ProcessSpawnFailed("Failed to capture child stdin".into()))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| RooError::ProcessSpawnFailed("Failed to capture child stdout".into()))?;
        let stderr = child
            .stderr
            .take()
            .ok_or_else(|| RooError::ProcessSpawnFailed("Failed to capture child stderr".into()))?;

        let stderr_buffer = Arc::new(Mutex::new(VecDeque::with_capacity(MAX_STDERR_LINES)));
        let stderr_clone = Arc::clone(&stderr_buffer);

        // Diagnostic stderr reader (bounded ring buffer, redacted).
        thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line_res in reader.lines() {
                match line_res {
                    Ok(line) => {
                        let safe = redact_secrets(&line);
                        if let Ok(mut buf) = stderr_clone.lock() {
                            if buf.len() >= MAX_STDERR_LINES {
                                buf.pop_front();
                            }
                            buf.push_back(safe);
                        }
                    }
                    Err(_) => break,
                }
            }
        });

        let child_arc = Arc::new(Mutex::new(Some(child)));
        let child_exit_arc = Arc::clone(&child_arc);
        let stderr_exit_buf = Arc::clone(&stderr_buffer);

        // Protocol stdout reader (bounded JSON-Lines with safe overflow recovery).
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut buf = Vec::with_capacity(4096);
            loop {
                match read_bounded_line(&mut reader, MAX_PROTOCOL_LINE_BYTES, &mut buf) {
                    Ok(BoundedLineRead::Eof) => break,
                    Ok(BoundedLineRead::Oversized(byte_len)) => {
                        let msg = format!(
                            "Sidecar stdout message exceeded {} bytes ({} bytes received) and was rejected without breaking framing.",
                            MAX_PROTOCOL_LINE_BYTES, byte_len
                        );
                        log::warn!("[roo-supervisor] {}", msg);
                        on_message(synthetic_protocol_error("OVERSIZED_MESSAGE", msg));
                    }
                    Ok(BoundedLineRead::Line(_)) => match std::str::from_utf8(&buf) {
                        Ok(text) => {
                            let trimmed = text.trim();
                            if !trimmed.is_empty() {
                                match RuntimeEnvelope::parse_line(trimmed) {
                                    Ok(env) => on_message(env),
                                    Err(err) => {
                                        let msg = format!("Malformed sidecar stdout line: {}", err);
                                        log::warn!("[roo-supervisor] {}", msg);
                                        on_message(synthetic_protocol_error("MALFORMED_JSON", msg));
                                    }
                                }
                            }
                        }
                        Err(err) => {
                            let msg = format!("Invalid UTF-8 in sidecar stdout line: {}", err);
                            log::warn!("[roo-supervisor] {}", msg);
                            on_message(synthetic_protocol_error("INVALID_UTF8", msg));
                        }
                    },
                    Err(_) => break,
                }
            }

            let exit_code = child_exit_arc.lock().ok().and_then(|mut opt| {
                opt.as_mut()
                    .and_then(|c| c.wait().ok())
                    .and_then(|s| s.code())
            });

            let recent_stderr = stderr_exit_buf
                .lock()
                .map(|b| b.iter().cloned().collect::<Vec<_>>().join(" | "))
                .unwrap_or_default();

            on_exit(exit_code, recent_stderr);
        });

        Ok(Self {
            pid,
            stdin: Arc::new(Mutex::new(Some(stdin))),
            child: child_arc,
            stderr_buffer,
        })
    }

    pub fn pid(&self) -> u32 {
        self.pid
    }

    pub fn send(&self, envelope: &RuntimeEnvelope) -> Result<(), RooError> {
        let line = envelope.to_json_line()?;
        let mut guard = self
            .stdin
            .lock()
            .map_err(|_| RooError::Internal("stdin lock poisoned".into()))?;
        let stdin = guard.as_mut().ok_or(RooError::NotRunning)?;
        stdin
            .write_all(line.as_bytes())
            .and_then(|_| stdin.flush())
            .map_err(|e| RooError::IoError(e.to_string()))
    }

    pub fn recent_stderr(&self) -> String {
        self.stderr_buffer
            .lock()
            .map(|b| b.iter().cloned().collect::<Vec<_>>().join("\n"))
            .unwrap_or_default()
    }

    /// Closes stdin, terminates the entire process tree on Windows, and reaps the child.
    pub fn force_kill(&self) {
        if let Ok(mut stdin_opt) = self.stdin.lock() {
            stdin_opt.take();
        }
        if let Ok(mut child_opt) = self.child.lock() {
            if let Some(mut child) = child_opt.take() {
                kill_process_tree(child.id());
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_secret_bearing_stderr_lines() {
        assert_eq!(
            redact_secrets("error: ANTHROPIC_API_KEY=sk-ant-12345"),
            "[redacted sensitive diagnostic line]"
        );
        assert_eq!(
            redact_secrets("normal diagnostic output"),
            "normal diagnostic output"
        );
    }

    #[test]
    fn verify_runtime_bundle_rejects_missing_host_script() {
        let missing = Path::new("C:/__definitely_missing_kairo_host__.mjs");
        assert!(verify_runtime_bundle(missing).is_err());
    }

    #[test]
    fn resolve_runtime_paths_finds_dev_host_and_verifies_bundle() {
        let paths = resolve_runtime_paths(None).expect("dev host.mjs should resolve");
        assert!(paths.host_script.is_file());
        assert!(verify_runtime_bundle(&paths.host_script).is_ok());
    }

    #[test]
    fn read_bounded_line_rejects_oversized_and_recovers_framing() {
        let payload = format!("{}\n{{\"ok\":true}}\n", "x".repeat(64));
        let mut cursor = std::io::Cursor::new(payload.into_bytes());
        let mut buf = Vec::new();

        let first = read_bounded_line(&mut cursor, 32, &mut buf).unwrap();
        assert_eq!(first, BoundedLineRead::Oversized(64));
        assert!(buf.is_empty());

        let second = read_bounded_line(&mut cursor, 32, &mut buf).unwrap();
        assert_eq!(second, BoundedLineRead::Line(11));
        assert_eq!(std::str::from_utf8(&buf).unwrap(), "{\"ok\":true}");

        let third = read_bounded_line(&mut cursor, 32, &mut buf).unwrap();
        assert_eq!(third, BoundedLineRead::Eof);
    }

    #[test]
    fn read_bounded_line_handles_crlf_and_limit_boundary() {
        let payload = "12345678\r\nab\r\n";
        let mut cursor = std::io::Cursor::new(payload.as_bytes());
        let mut buf = Vec::new();

        assert_eq!(
            read_bounded_line(&mut cursor, 8, &mut buf).unwrap(),
            BoundedLineRead::Line(9)
        );
        assert_eq!(std::str::from_utf8(&buf).unwrap().trim(), "12345678");
        assert_eq!(
            read_bounded_line(&mut cursor, 8, &mut buf).unwrap(),
            BoundedLineRead::Line(3)
        );
        assert_eq!(std::str::from_utf8(&buf).unwrap().trim(), "ab");
    }
}
