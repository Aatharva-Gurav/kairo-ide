# Roo Code Integration — Stage 0: Repository Inspection & Audit Revalidation

**Date:** 2026-12-20  
**Target:** Kairo IDE + Roo Code (`roo-cline` 3.53.0)  
**Stage Scope:** Read-only inspection and audit revalidation. **Zero source files modified. Zero production build commands executed.**

---

## 1. Repository Architecture Summary

Roo Code is integrated across four layers:

1. **Runtime Host & VS Code Shim (`integrations/roo-runtime-host/`)**
   - `host.mjs`: Node.js JSON-Lines sidecar speaking `kairo-roo-runtime` v1 over `stdin`/`stdout` (diagnostics on `stderr`).
   - `extension-host.mjs`: `KairoRooExtensionHost` — loads `runtime/dist/extension.js` via a temporary `Module._resolveFilename` override mapping `"vscode"` → `__kairo_vscode_shim__`, stages `rg.exe` into `runtime/node_modules/@vscode/ripgrep/bin/`, binds a virtual `WebviewViewProvider`, and inspects outbound `state`/`messageUpdated` payloads.
   - `vscode-shim/index.mjs` & `vscode-shim/secret-storage.mjs`: Minimal VS Code API shim + `BridgeSecretStorage` delegating `get`/`store`/`delete` over stdout to Rust.
   - `kairo-tools/*.mjs`: Schema/permission adapter (`workspace`, `fs`, `editor`, `terminal`) emitting `tool.request` envelopes to Rust.
   - `runtime/dist/`: 154 compiled files (`extension.js`, `extension.js.map`, `tiktoken_bg.wasm`, `esbuild.wasm`, 35 tree-sitter WASMs, `workers/`, `bin/esbuild`, `i18n/`).
2. **Rust / Tauri v2 Supervisor (`src-tauri/src/roo/`)**
   - `commands.rs` (registered in `src-tauri/src/lib.rs:115-122`): `roo_start`, `roo_stop`, `roo_send_message`, `roo_get_status`, `roo_set_workspace`, `roo_cancel_operation`, `roo_tool_result`.
   - `manager.rs`: `RooRuntimeManager` managing sidecar lifecycle, handshakes, request correlation, secret routing, tool dispatch, and editor-request waiting.
   - `process.rs`: `resolve_runtime_paths()`, `verify_runtime_bundle()`, `ManagedSidecar` (stdin writer, stdout JSONL reader, bounded redacted stderr ring buffer, Windows `taskkill /T /F`).
   - `protocol.rs`: `RuntimeEnvelope` + `MAX_PROTOCOL_LINE_BYTES` + `validate_roo_webview_message()`.
   - `secrets.rs`: `RooSecretStore` backed by `keyring` v3 (`windows-native`, `apple-native`, `sync-secret-service`).
   - `tools.rs`: Reuses `crate::commands::fs::fs_*_impl`, `WorkspaceGuard`, and `TerminalManager`.
   - `events.rs`: Emits `roo://message`, `roo://status`, `roo://editor-request`, `roo://fs-changed`.
3. **Next.js Frontend Bridge (`features/roo-ui/` + `components/app-sidebar.tsx`)**
   - `store.tsx`: `RooPanelProvider` managing sidebar AI tab state, lazy runtime startup, workspace sync, and `Ctrl+L` shortcut.
   - `components/roo-ai-panel.tsx`: Compact runtime status strip + notice banner + `<RooIframeHost />`.
   - `components/roo-iframe-host.tsx`: Same-origin iframe (`/roo-ui/index.html?theme=...`), Tauri event listeners, `kairo-roo-bridge` v1 `postMessage` forwarding, and `createEmptyIdleBootstrapState()`.
   - `services/roo-bridge.ts`, `services/roo-editor-bridge.ts`, `services/roo-runtime.service.ts`, `types/bridge.ts`, `types/runtime.ts`.
4. **Isolated Roo Webview UI (`integrations/roo-ui/` → `public/roo-ui/`)**
   - Standalone Vite 6 + React 18.3.1 build outputting to `../../public/roo-ui/`.
   - `src/utils/vscode.ts`: Replaces `acquireVsCodeApi()` with `KairoIframeBridge` (`kairo-roo-bridge` v1).

---

## 2. Finding-by-Finding Verification Matrix

### P0 — Runtime Blockers

| ID | Finding | Status | Exact File & Symbol | Actual Execution Path & Root Cause | Smallest Appropriate Fix | Verification Tests |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P0-1** | Runtime handshake & op timeouts too short | **CONFIRMED** | `src-tauri/src/roo/manager.rs:26-29` (`HANDSHAKE_TIMEOUT`, `REQUEST_TIMEOUT`, `EDITOR_TOOL_TIMEOUT`, `SHUTDOWN_TIMEOUT`) | Constants are `5s`, `5s`, `5s`, `2s`. Measured real bundle activation in `real-bundle.test.mjs` took **`5029.2992ms`**, exceeding `HANDSHAKE_TIMEOUT` (`5000ms`), causing `abort_startup()` + `force_kill()`. | Raise `HANDSHAKE_TIMEOUT` to `30s`, `REQUEST_TIMEOUT` to `15s`–`30s` (per-command), `EDITOR_TOOL_TIMEOUT` to `20s`, `SHUTDOWN_TIMEOUT` to `5s`. | Slow handshake (>5s), delayed request, editor timeout, shutdown with pending requests. |
| **P0-2** | 1 MiB JSONL protocol cap silently drops lines | **CONFIRMED** | `src-tauri/src/roo/protocol.rs:7`, `src-tauri/src/roo/process.rs:299-305`, `integrations/roo-runtime-host/host.mjs:23` (`MAX_PROTOCOL_LINE_BYTES`) | All three hardcode `1_048_576`. `process.rs:299-305` logs a warning and `continue`s — silently dropping any Roo `state` or file payload >1 MiB. | Align both Rust and Node to **32 MiB** (`33_554_432`), preserve newline framing on overflow, emit recoverable protocol error event to frontend instead of silent drop. | Payload >1 MiB & <32 MiB round-trip; payload >32 MiB emits recoverable error; malformed JSON does not desync stream. |
| **P0-3** | `webviewDidLaunch` race & fake bootstrap overwrite | **CONFIRMED** | `features/roo-ui/components/roo-iframe-host.tsx:160-172`, `features/roo-ui/store.tsx:160-179` | (a) If iframe posts `webviewDidLaunch` before sidecar reaches `ready`, `rooSendMessage` fails and `.catch(() => {})` swallows it forever. (b) `store.tsx` fires `startRuntime()` and `rooSetWorkspace()` in the same render cycle when `hasEverOpened` becomes `true`. (c) Empty bootstrap state can overwrite live state if iframe reloads. (d) Newly found: **both** `App.tsx:142` and `ExtensionStateContext.tsx:429` emit `webviewDidLaunch` on mount (4× in React StrictMode). | Track `iframeLoaded`, `runtimeStatus.state === "ready"`, `capabilities.agentExecution`, and `launchedSession/Generation`; deduplicate per generation; never overwrite real state with `createEmptyIdleBootstrapState()`; gate `rooSetWorkspace` behind settled startup and `ready`/`busy` state. | Iframe loads first; runtime ready first; restart triggers re-launch; duplicate launch deduped; real state never clobbered; workspace switch during startup. |
| **P0-4** | Closing sidebar unmounts `<RooIframeHost />` | **CONFIRMED** | `components/app-sidebar.tsx:210-220` | `{open && (hasEverOpenedAi || activeTab === "ai") && <RooSidebarView />}` unmounts iframe and unsubscribes `roo://message`, `roo://editor-request`, `roo://fs-changed` whenever sidebar closes, causing editor tool timeouts and full iframe reload on reopen. | Keep `<RooSidebarView />` mounted once `hasEverOpenedAi || activeTab === "ai"`; hide with CSS (`hidden`) + `inert`/`aria-hidden` when `!open || activeTab !== "ai"`. | Close/reopen sidebar during active task; editor tool request succeeds while collapsed; draft/scroll preserved. |
| **P0-5** | Persistent `storageDir` never passed (`os.tmpdir()` used) | **CONFIRMED** | `integrations/roo-runtime-host/host.mjs:177-189`, `integrations/roo-runtime-host/vscode-shim/index.mjs:169` | `host.mjs` omits `storageDir` when constructing `KairoRooExtensionHost`, so `createKairoVSCodeShim` falls back to `path.join(os.tmpdir(), "kairo-roo-runtime")`. All global/workspace state lives in temp storage and is shared across workspaces. | Pass `app.path().app_data_dir()/roo-runtime` from Rust → `host.mjs` → `KairoRooExtensionHost` → `createKairoVSCodeShim`. Scope `workspace-state.json` by stable workspace hash. Never store secrets in JSON. | Storage dir propagation test; persistence across restart; workspace state isolation; unwritable dir error. |
| **P0-6** | Sync secret ops block stdout reader thread | **CONFIRMED** | `src-tauri/src/roo/manager.rs:186-226` | `secret.get`, `secret.store`, `secret.delete` invoke `secrets_for_msg.*` synchronously inside the stdout reader callback, blocking all protocol traffic if OS keychain stalls or prompts. | Spawn a worker thread for `secret.*` operations (matching `tool.request` at lines 285+), handling errors/panics safely and avoiding duplicate replies. | Concurrent/slow secret ops while ordinary messages continue; shutdown while secret request pending. |

### P1 — VS Code API Compatibility & Host Gaps

| ID | Finding | Status | Exact File & Symbol | Observed Behavior | Smallest Appropriate Fix |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **P1-1a** | `workspace.name` stale; `onDidChangeWorkspaceFolders` no-op | **CONFIRMED** | `vscode-shim/index.mjs:393,396,617-619` | `name` is evaluated once at construction; `__kairoSetWorkspace` never fires `onDidChangeWorkspaceFolders`. | Make `name` a getter; wire real `ShimEventEmitter` and fire `{ added, removed }`. |
| **P1-1b** | `openTextDocument`, `textDocuments`, doc events missing/no-op | **CONFIRMED** | `vscode-shim/index.mjs:394,397-400` | `textDocuments` is always `[]`; `openTextDocument` absent; all 4 doc lifecycle events are no-ops. | Implement document registry, `openTextDocument`, and real `ShimEventEmitter`s synced with editor bridge. |
| **P1-1c** | `workspace.findFiles` missing | **CONFIRMED** | `vscode-shim/index.mjs` (absent) | Not implemented; breaks mentions/indexing/rules discovery. | Implement via `kairoTools.fs.listFiles` + include/exclude glob filtering (`WorkspaceGuard`-enforced). |
| **P1-1d** | `workspace.fs.copy` throws `UNSUPPORTED_API` | **CONFIRMED** | `vscode-shim/index.mjs:490-492` | Throws `unsupported("workspace.fs.copy")`. **Note:** `src-tauri/src/commands/fs.rs:460` already has `fs_copy_impl`! | Expose `fs.copy` in `src-tauri/src/roo/tools.rs`, `kairo-tools/filesystem.mjs`, `permissions.mjs`, and wire `workspace.fs.copy`. |
| **P1-1e** | `workspace.getConfiguration` ephemeral in-memory `Map` | **CONFIRMED** | `vscode-shim/index.mjs:175,406-421` | Settings disappear on every restart. | Persist versioned `config.json` (no secrets) in `storageDir` with atomic write. |
| **P1-1f** | `createFileSystemWatcher` dead emitter | **CONFIRMED** | `vscode-shim/index.mjs:538-552` | Never emits create/change/delete events. | Wire to Kairo FS change notifications with glob filter & proper disposal. |
| **P1-1g** | `registerTextDocumentContentProvider` no-op | **CONFIRMED** | `vscode-shim/index.mjs:553` | Virtual docs/diffs cannot resolve content. | Implement provider registry by scheme + `onDidChange` forwarding + disposal. |
| **P1-2a** | `activeTextEditor` / `visibleTextEditors` / `showTextDocument` | **CONFIRMED** | `vscode-shim/index.mjs:578-579` | Always `undefined` / `[]`; `showTextDocument` missing. | Sync real state from Kairo Monaco editor bridge (`roo-editor-bridge.ts`). |
| **P1-2b** | `window.createTerminal` missing; `terminals` empty | **CONFIRMED** | `vscode-shim/index.mjs:580-587` | `createTerminal` absent; terminal events are no-ops. | Implement via existing Kairo `terminal.*` Rust `TerminalManager` (preserving approvals). |
| **P1-2c** | Interactive messages, dialogs, progress, status bar, webview panel | **CONFIRMED** | `vscode-shim/index.mjs:566-577` | `show*Message` only logs & returns `undefined`; `showOpenDialog`, `showSaveDialog`, `showInputBox`, `showQuickPick`, `withProgress`, `createStatusBarItem`, `createWebviewPanel` absent. | Bridge to Kairo UI & existing `rfd` helpers (`src-tauri/src/commands/workspace.rs:96-129`); audit `createWebviewPanel` usage. |
| **P1-3a** | Built-in commands (`vscode.open`, `vscode.diff`) throw | **CONFIRMED** | `vscode-shim/index.mjs:599-604` | Throws `UNSUPPORTED_API` for any unregistered command. | Route `vscode.open` / `vscode.diff` to Kairo editor bridge; explicit error for others. |
| **P1-3b** | `env.clipboard` & `env.openExternal` throw | **CONFIRMED** | `vscode-shim/index.mjs:377-387` | Throws `UNSUPPORTED_API`. **Note:** `src-tauri/src/commands/workspace.rs:214` already has validated `app_open_url`! | Bridge clipboard safely; reuse `app_open_url` scheme validation (`http`/`https`/`mailto`). |
| **P1-3c** | `languages.getDiagnostics` always returns `[]` | **CONFIRMED** | `vscode-shim/index.mjs:609-610` | Returns `[]`; no-op change event. | Bridge real Monaco diagnostics if available, or explicitly document limitation. |
| **P1-3d** | `WorkspaceEdit`, `Range`, `Selection` incomplete | **CONFIRMED** | `vscode-shim/index.mjs:256-282,358-370` | `Range`/`Selection` store plain `{ line, character }` objects instead of `Position` instances. `WorkspaceEdit` only has `replace()` and `entries()`. | Use real `Position` instances; add `insert`, `delete`, `set`, `has`, `get`, `createFile`, `deleteFile`, `renameFile`, `size`. |
| **P1-4** | Workspace initialized *after* `activate()` | **CONFIRMED** | `src-tauri/src/roo/manager.rs:439-489` | `runtime.hello` runs before `workspace.initialize`, so `extensionModule.activate()` sees `workspaceFolders === undefined`. | Include initial `workspacePath` and `storageDir` in `runtime.hello` payload before `activate()`. |
| **P1-5** | Provider readiness misses most Roo providers | **CONFIRMED** | `integrations/roo-runtime-host/extension-host.mjs:341-360` | Checks only 7 key fields (`apiKey`, `openRouterApiKey`, `openAiApiKey`, `geminiApiKey`, `deepSeekApiKey`, `mistralApiKey`, `xaiApiKey`). Repo has full provider definitions in `integrations/roo-ui/packages/types/src/provider-settings.ts` (including `dynamicProviders`, `localProviders`, `internalProviders`, `customProviders`, `bedrock`, `vertex`, `baseten`, `fireworks`, `moonshot`, `minimax`, `openai-codex`, `openai-native`, `qwen-code`, `sambanova`, `gemini-cli`, etc.). | Derive readiness rules from actual `roo-cline@3.53.0` provider schemas; keep `providerConfigured` and `providerReady` strictly distinct. |
| **P1-6** | `health.ping` and `provider.validate` unexposed in Tauri | **CONFIRMED** | `integrations/roo-runtime-host/host.mjs:292-325` vs `src-tauri/src/roo/commands.rs`, `src-tauri/src/lib.rs:115-122` | Implemented in `host.mjs`, absent in `commands.rs`, `lib.rs`, and `roo-runtime.service.ts`. | Expose `roo_health_ping` and `roo_validate_provider` in Rust and wire typed IPC callers in `roo-runtime.service.ts`. |

### P2 — Packaging, Resources & Security

| ID | Finding | Status | Exact File | Verified Detail |
| :--- | :--- | :--- | :--- | :--- |
| **P2-1** | `beforeBuildCommand` omits `build:roo-ui` | **CONFIRMED** | `src-tauri/tauri.conf.json:10` | `"beforeBuildCommand": "npm run build"` does not rebuild/verify `public/roo-ui/` first. |
| **P2-2** | No bundled Node runtime in resources | **CONFIRMED** | `src-tauri/tauri.conf.json:40-57`, `src-tauri/src/roo/process.rs:143-167` | Release packages rely on system `node` on PATH unless bundled per-platform. |
| **P2-3** | Hardcoded Windows-only `rg.exe` | **CONFIRMED** | `src-tauri/tauri.conf.json:53` | References `../integrations/roo-runtime-host/runtime/bin/rg.exe` unconditionally. |
| **P2-4** | Production CSP review needed for WASM/workers | **CONFIRMED (needs verification)** | `src-tauri/tauri.conf.json:28` | `script-src 'self'` may restrict WASM (`tiktoken_bg.wasm`, `esbuild.wasm`, `tree-sitter-*.wasm`) or workers (`workers/countTokens.js`). Verify narrowly (`'wasm-unsafe-eval'` only if proven needed). |
| **P2-5** | Synthetic `MessageEvent` has `event.source === null` | **CONFIRMED** | `integrations/roo-ui/src/utils/vscode.ts:93` | Newly mapped: **34+ listeners** across `integrations/roo-ui/src/` use `useEvent("message")` or `addEventListener("message")` (e.g., `App.tsx:132`, `ExtensionStateContext.tsx:422`, `ChatView.tsx:939`, `ChatRow.tsx:202`, `ChatTextArea.tsx:205,916`, `SettingsView.tsx:550`, `VSCodeLM.tsx:34`, etc.). Audit if any check `event.source`. |

### P3 — Testing, Typechecking & Dependencies

| ID | Finding | Status | Exact File | Verified Detail |
| :--- | :--- | :--- | :--- | :--- |
| **P3-1** | Root Vitest scans `integrations/` | **CONFIRMED** | `vitest.config.mts:8` | `exclude: ["node_modules", "dist", ".next"]` caused `npm test` to run 524 files (163 failed, 275s) including `integrations/roo-ui/node_modules/**`. Root `tsconfig.json:33` already excludes `integrations`. |
| **P3-2** | Roo UI `tsconfig.json` fails `check-types` | **CONFIRMED** | `integrations/roo-ui/tsconfig.json:27-28` | Excludes only `src/**` tests, leaving `shared/**/__tests__` and `packages/types/src/__tests__` included; `src/utils/test-utils.tsx` imports uninstalled `@testing-library/react`. |
| **P3-3** | Missing `vscode` type declarations | **CONFIRMED** | `shared/vsCodeSelectorUtils.ts:1`, `shared/__tests__/vsCodeSelectorUtils.spec.ts:1`, `src/components/settings/providers/VSCodeLM.tsx:3` | **Exact scope:** Only these 3 files import `"vscode"`, and all 3 only import the `LanguageModelChatSelector` type. |
| **P3-4** | Duplicate `csstype` versions | **CONFIRMED** | `integrations/roo-ui/src/components/common/CodeBlock.tsx:128` | Verified via `npm ls csstype --all`: `@types/react@18.3.33` & `nano-css@5.6.2` → **`3.2.4`**; `styled-components@6.7.0` → **`3.2.3`**. |
| **P3-5** | Uncommitted `allowScripts` change | **CONFIRMED** | `integrations/roo-ui/package.json`, `integrations/roo-ui/package-lock.json` | Adds `"allowScripts": { "esbuild@0.25.12": true }`. **Preserved untouched.** |

---

## 3. Already-Fixed Findings

None of the December 20, 2026 audit findings were resolved prior to Stage 0. However, the following **reusable infrastructure already exists** and must be reused rather than duplicated:

- `fs_copy_impl` in `src-tauri/src/commands/fs.rs:460` (for Stage 3 `workspace.fs.copy`).
- `app_open_url` in `src-tauri/src/commands/workspace.rs:214` with `http://`/`https://`/`mailto:` and control-char validation (for Stage 5 `env.openExternal`).
- `rfd::FileDialog` commands in `src-tauri/src/commands/workspace.rs:96-129` (for Stage 5 `showOpenDialog` / `showSaveDialog`).
- Root `tsconfig.json:33` already excludes `["node_modules", "integrations"]`.
- `integrations/roo-runtime-host` test suite passes 13/13 (`node --test`).

---

## 4. Newly Discovered Issues (Not in Original Audit)

1. **`PROVENANCE.md` mismatch with actual `extension.js` on disk:**
   - `integrations/roo-runtime-host/runtime/PROVENANCE.md` records size `14,806,332` bytes and SHA-256 `D283316F8F7E9835080741B049AE4B6C2211DF06C94DC4D8F2017FCD664ADE8A`.
   - Actual `integrations/roo-runtime-host/runtime/dist/extension.js` is **`14,811,952` bytes** (+5,620 bytes) with SHA-256 **`56F91DA13979FF76C3A60812EE8D0ADBE9E2DF9ACCC7795C76F3795BFF8916CF`**. Must be reconciled in Stage 8/9 security & provenance audit.
2. **Large sourcemaps bundled in `runtime/dist/`:**
   - `extension.js.map` is **`15,993,067` bytes (~16 MiB)**, plus `workers/countTokens.js.map`. `src-tauri/tauri.conf.json:52` includes the entire `runtime/dist/` directory, bloating release bundles unnecessarily.
3. **Duplicate `webviewDidLaunch` emission inside Roo UI:**
   - Both `integrations/roo-ui/src/App.tsx:142` and `integrations/roo-ui/src/context/ExtensionStateContext.tsx:429` post `{ type: "webviewDidLaunch" }` on mount (4× under React `StrictMode`).
4. **34+ `message` listeners across `integrations/roo-ui/src/`:**
   - Original plan/inspection noted only `vscode.ts` and `ExtensionStateContext.tsx`; recursive search found 34+ `useEvent("message")` / `addEventListener("message")` call sites (including `ChatView`, `ChatRow`, `ChatTextArea`, `SettingsView`, `ModesView`, `VSCodeLM`, local-provider hooks, and worktree views) to consider during Stage 8 bridge verification.
5. **Non-`.exe` `bin/esbuild` inside `runtime/dist/bin/`:**
   - `integrations/roo-runtime-host/runtime/dist/bin/esbuild` is present — verify platform compatibility in Stage 8.
6. **MSVC `link.exe` located (not on default shell `PATH`):**
   - Found at `C:\Program Files\Microsoft Visual Studio\18\Community\VC\Tools\MSVC\14.52.37025\bin\Hostx64\x64\link.exe` (VS 18 Community). Stage 1+ can invoke `cargo test` using the MSVC environment / `vcvars64.bat`.

---

## 5. Dependency & Environment Health

| Item | Value |
| :--- | :--- |
| Node.js | `v26.15.0` |
| npm | `12.2.3` |
| Root lockfile | `package-lock.json` (present) |
| Roo UI lockfile | `integrations/roo-ui/package-lock.json` (present, modified alongside `package.json` for `allowScripts`) |
| Rust / Cargo | `rustc 1.100.1` / `cargo 1.100.1` |
| Tauri crates | `tauri 2.12.7` (`protocol-asset`), `keyring 3` (`windows-native`, `apple-native`, `sync-secret-service`), `portable-pty 0.8`, `rfd 0.15`, `uuid 1.11`, `regex 1.11` |
| Tauri capabilities | `src-tauri/capabilities/default.json` (`core:default`, window actions, `updater:default`, `process:allow-restart`) |
| Root `package.json` scripts | `dev`, `build`, `start`, `lint`, `build:roo-ui`, `test`, `tauri` |
| Roo UI `package.json` scripts | `dev`, `check-types`, `build`, `preview` |
| Git status | `M integrations/roo-ui/package.json`, `M integrations/roo-ui/package-lock.json` |
| `public/roo-ui/` | Exists (`index.html`, `assets/`, `.gitkeep`) |

---

## 6. Recommended Implementation Order & Expected Files Per Stage

| Stage | Scope | Expected Files |
| :--- | :--- | :--- |
| **Stage 1** | Timeouts, 32 MiB JSONL protocol + overflow error, async secret worker threads | `src-tauri/src/roo/manager.rs`, `protocol.rs`, `process.rs`, `integrations/roo-runtime-host/host.mjs`, Stage 1 tests |
| **Stage 2** | Persistent `storageDir`, workspace-before-`activate()`, `webviewDidLaunch` dedup/retry, keep iframe mounted | `src-tauri/src/roo/manager.rs`, `host.mjs`, `extension-host.mjs`, `vscode-shim/index.mjs`, `features/roo-ui/store.tsx`, `roo-iframe-host.tsx`, `components/app-sidebar.tsx` |
| **Stage 3** | Workspace APIs (`name`, folder events, docs, `findFiles`, `fs.copy`, persistent `config.json`, watcher, content providers) | `vscode-shim/index.mjs`, `kairo-tools/filesystem.mjs`, `permissions.mjs`, `src-tauri/src/roo/tools.rs` |
| **Stage 4** | Editors, `vscode.open`/`vscode.diff`, `Position`/`Range`/`Selection`, `WorkspaceEdit`, native `createTerminal` | `vscode-shim/index.mjs`, `features/roo-ui/services/roo-editor-bridge.ts`, `src-tauri/src/roo/tools.rs` |
| **Stage 5** | Messages, dialogs, progress, status bar, webview panel audit, clipboard, `openExternal`, diagnostics | `vscode-shim/index.mjs`, `src-tauri/src/roo/manager.rs`, `features/roo-ui/**` |
| **Stage 6** | Full provider readiness detection, `roo_health_ping` & `roo_validate_provider` Tauri commands | `extension-host.mjs`, `src-tauri/src/roo/commands.rs`, `src-tauri/src/lib.rs`, `features/roo-ui/services/roo-runtime.service.ts` |
| **Stage 7** | `vitest.config.mts` exclude, `roo-ui/tsconfig.json`, `vscode` type decl, `csstype` alignment | `vitest.config.mts`, `integrations/roo-ui/tsconfig.json`, `integrations/roo-ui/package.json`, ambient `vscode.d.ts` |
| **Stage 8** | `beforeBuildCommand` order, platform-aware Node & `rg`, sourcemap exclusion, `PROVENANCE.md` reconciliation, CSP & `MessageEvent` audit | `src-tauri/tauri.conf.json`, `src-tauri/src/roo/process.rs`, `extension-host.mjs`, `integrations/roo-ui/src/utils/vscode.ts`, `runtime/PROVENANCE.md` |
| **Stage 9** | End-to-end verification, compiled `extension.js` security audit, final report | `docs/integration/ROO_CODE_INTEGRATION_FINAL_REPORT.md` |

---

*Stage 0 complete. Stopping here for review before beginning Stage 1.*
