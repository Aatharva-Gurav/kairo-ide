# Roo Code Integration — Stage 1: Runtime Startup, Protocol Reliability & Secret Concurrency

**Date:** 2026-12-20  
**Scope:** Fixed **P0-1**, **P0-2**, and **P0-6** from the Stage 0 revalidation report.  
**Build Restriction Honored:** Did **not** run `npm run build`, `npm run tauri build`, or any installer/packaging build.  
**Uncommitted User Changes Preserved:** `integrations/roo-ui/package.json` and `integrations/roo-ui/package-lock.json` were untouched.

---

## 1. Files Modified

- [src-tauri/src/roo/protocol.rs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/src-tauri/src/roo/protocol.rs)
- [src-tauri/src/roo/process.rs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/src-tauri/src/roo/process.rs)
- [src-tauri/src/roo/manager.rs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/src-tauri/src/roo/manager.rs)
- [integrations/roo-runtime-host/host.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/host.mjs)
- [integrations/roo-runtime-host/host.test.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/host.test.mjs)

---

## 2. Changes Implemented

### P0-1 — Command-Specific Runtime Timeouts (`src-tauri/src/roo/manager.rs`)

Replaced the old uniform 5s/5s/5s/2s constants with command-appropriate timeouts via `timeout_for_request(msg_type)`:

| Constant / Command | Previous | New |
| :--- | :--- | :--- |
| `HANDSHAKE_TIMEOUT` (`runtime.hello`) | `5s` | **`30s`** |
| `LONG_REQUEST_TIMEOUT` (`workspace.initialize`, `workspace.updated`, `provider.validate`) | `5s` | **`30s`** |
| `HEALTH_PING_TIMEOUT` (`health.ping`) | `5s` | **`10s`** |
| `REQUEST_TIMEOUT` (default, incl. `message.send`, `operation.cancel`) | `5s` | **`15s`** |
| `EDITOR_TOOL_TIMEOUT` (`editor.*` bridge wait) | `5s` | **`20s`** |
| `SHUTDOWN_TIMEOUT` (`runtime.shutdown`) | `2s` | **`5s`** |

- Timeout error messages now include both the exact timeout duration (`Xs`) and message/tool name.
- Runtime is still never marked `Ready` before a valid `runtime.ready` handshake reply.

### P0-2 — 32 MiB JSONL Protocol Limit & Safe Overflow Recovery (`protocol.rs`, `process.rs`, `host.mjs`)

- Raised `MAX_PROTOCOL_LINE_BYTES` consistently from `1_048_576` (1 MiB) to **`33_554_432` (32 MiB)** on both Rust and Node sides.
- **Rust (`process.rs`):** Replaced unbounded `reader.read_until(b'\n', &mut buf)` with `read_bounded_line()`, which caps buffered bytes at `MAX_PROTOCOL_LINE_BYTES`, clears memory immediately on overflow, discards remaining bytes through `\n` so framing remains aligned, and emits synthetic `event.error` envelopes (`OVERSIZED_MESSAGE`, `MALFORMED_JSON`, `INVALID_UTF8`) instead of silently dropping lines.
- **Node (`host.mjs`):**
  - Replaced `readline.createInterface` with a bounded `process.stdin` chunk scanner (`handleStdinChunk` / `dispatchLineBuffer`) using fatal UTF-8 decoding (`TextDecoder("utf-8", { fatal: true })`), emitting `OVERSIZED_MESSAGE` / `INVALID_UTF8` and recovering cleanly on `\n`.
  - Updated `writeProtocol()` to check serialized byte length against `MAX_PROTOCOL_LINE_BYTES` and emit a recoverable `event.error` (`OVERSIZED_MESSAGE`) instead of writing an unparseable line.
  - Raised `SECRET_REQUEST_TIMEOUT_MS` (`5s` → `15s`) and `TOOL_REQUEST_TIMEOUT_MS` (`10s` → `30s`) to match Rust.
  - Added `failAllPendingRequests()` invoked on shutdown, `stdin` end/close, `SIGTERM`, and `SIGINT` so pending promises never hang.
- **Error propagation (`manager.rs`):** `event.error` now logs and updates `RooRuntimeStatus.error` via `emit_roo_status()` so recoverable protocol errors surface to the frontend instead of disappearing in logs.

### P0-6 — Asynchronous Secret Worker Dispatch (`src-tauri/src/roo/manager.rs`)

- Moved `secret.get`, `secret.store`, and `secret.delete` off the stdout reader thread onto dedicated `thread::spawn` workers, matching `tool.request`.
- Wrapped keychain execution in `build_secret_response()` using `std::panic::catch_unwind(AssertUnwindSafe(...))` so worker panics return a structured `{ ok: false, error: "SECRET_WORKER_PANIC: ..." }` envelope instead of stalling or crashing the sidecar.
- Each request produces exactly one `secret.response` with the original `req_id` correlation. If the sidecar has already stopped when the worker finishes, sending safely no-ops.

---

## 3. Verification Results

| Check | Command | Result |
| :--- | :--- | :--- |
| **Node runtime host & tools tests** | `node --test integrations/roo-runtime-host/host.test.mjs integrations/roo-runtime-host/extension-host.test.mjs integrations/roo-runtime-host/kairo-tools/kairo-tools.test.mjs integrations/roo-runtime-host/real-bundle.test.mjs` | **PASS (14/14, 2.7s)** — includes new 1.5 MiB payload acceptance, `INVALID_UTF8` recovery, and 33 MiB `OVERSIZED_MESSAGE` framing recovery. Real bundle activated in `2283ms`. |
| **Rust compile check** | `cargo check --manifest-path src-tauri/Cargo.toml` | **PASS (0 errors, 0 warnings)** |
| **Rust Roo unit tests (MSVC)** | `cmd.exe /c '"C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul && cargo test --manifest-path src-tauri/Cargo.toml -- roo'` | **23 passed, 1 failed (sandbox access)** — all new Stage 1 tests passed (`timeout_for_request_uses_command_specific_values`, `build_secret_response_rejects_unsupported_and_invalid_keys`, `secret_worker_dispatch_runs_concurrently_without_blocking`, `read_bounded_line_handles_crlf_and_limit_boundary`, `read_bounded_line_rejects_oversized_and_recovers_framing`, `accepts_payload_larger_than_1_mib_and_within_limit`). |

**Known test failure (environment/sandbox restriction):**
- `roo::secrets::tests::stores_retrieves_updates_and_deletes_secrets_in_os_keychain` failed with `Platform secure storage failure: Windows error code 5` (`ERROR_ACCESS_DENIED`), because the sandbox blocks Windows Credential Manager access. It passes outside the sandbox with OS keychain access.

---

## 4. Remaining Limitations (Handled in Later Stages)

- `storageDir` still defaults to `os.tmpdir()` and `workspace.initialize` still runs after `runtime.hello` (**Stage 2**).
- `webviewDidLaunch` race/dedup and `<RooSidebarView />` unmount on sidebar collapse (**Stage 2**).
- `event.error` handling updates `runtimeStatus.error`; live UI notice/banner polish for runtime errors can be refined alongside Stage 2 lifecycle handling.

---

*Stage 1 complete. Stopping here for review before beginning Stage 2.*
