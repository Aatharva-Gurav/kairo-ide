# Roo Code Integration — Stage 3: VS Code Workspace API Compatibility

**Date:** 2026-12-20  
**Scope:** Fixed **P1-1** workspace APIs in `vscode-shim`, `kairo-tools`, and `src-tauri/src/roo/tools.rs` (reusing existing `fs_copy_impl`).  
**Build Restriction Honored:** Did **not** run `npm run build`, `npm run tauri build`, or any installer/packaging build.  
**Uncommitted User Changes Preserved:** `integrations/roo-ui/package.json` and `integrations/roo-ui/package-lock.json` were untouched.

---

## 1. Files Modified

- [src-tauri/src/roo/tools.rs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/src-tauri/src/roo/tools.rs) — Added `fs.copy` handler reusing `crate::commands::fs::fs_copy_impl` with `overwrite` check + `emit_fs_changed()`.
- [integrations/roo-runtime-host/kairo-tools/permissions.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/kairo-tools/permissions.mjs) — Classified `fs.copy` as `"write"`.
- [integrations/roo-runtime-host/kairo-tools/filesystem.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/kairo-tools/filesystem.mjs) — Added schema validation & `fs.copy(srcPath, destPath, { overwrite }, meta)`.
- [integrations/roo-runtime-host/vscode-shim/index.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/vscode-shim/index.mjs) — Implemented Workspace APIs below.
- [integrations/roo-runtime-host/extension-host.test.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/extension-host.test.mjs) — Updated `workspace.fs.copy` test to assert delegation + added full Stage 3 API test suite.
- [integrations/roo-runtime-host/kairo-tools/kairo-tools.test.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/kairo-tools/kairo-tools.test.mjs) — Added `fs.copy` validation & path-traversal rejection tests.

---

## 2. Workspace API Compatibility Matrix

| API | Status | Implementation Notes |
| :--- | :--- | :--- |
| `workspace.name` | **Implemented** | Live getter reflecting `currentWorkspacePath` (from Stage 2). |
| `workspace.workspaceFolders` | **Implemented** | Live getter returning `[{ uri, name, index }]` or `undefined`. |
| `workspace.onDidChangeWorkspaceFolders` | **Implemented** | Real `ShimEventEmitter` firing `{ added, removed }` from `__kairoSetWorkspace()`; closes stale file-backed open documents. |
| `workspace.openTextDocument` | **Implemented** | Supports `ShimUri`, path string, untitled `{ language, content }`, and registered virtual schemes; deduplicates open docs; throws `UNSUPPORTED_SCHEME` for unregistered schemes; reads files via `workspace.fs.readFile` (`kairoTools.fs` / `WorkspaceGuard`). |
| `workspace.textDocuments` | **Implemented** | Live getter backed by tracked `openDocs` map; exposes `getText`, `lineAt`, `offsetAt`, `positionAt`, `validateRange`, `validatePosition`, `getWordRangeAtPosition`, `save`, `eol`, `lineCount`, `version`, `isDirty`, `isClosed`. |
| `workspace.onDidOpenTextDocument` | **Implemented** | Real `ShimEventEmitter` fired on new document registration. |
| `workspace.onDidCloseTextDocument` | **Implemented** | Real `ShimEventEmitter` fired on workspace switch / `__kairoNotifyDocumentClose()`. |
| `workspace.onDidChangeTextDocument` | **Implemented** | Real `ShimEventEmitter` fired on `applyEdit`, virtual provider `onDidChange`, and `__kairoNotifyDocumentChange()`. |
| `workspace.onDidSaveTextDocument` | **Implemented** | Real `ShimEventEmitter` fired only after `workspace.fs.writeFile` succeeds (or `__kairoNotifyDocumentSave()`). |
| `workspace.findFiles` | **Implemented** | Supports include/exclude globs, `RelativePattern`, brace lists `{a,b}`, `maxResults`, and `CancellationToken`. Routes through `kairoTools.fs.listFiles` (`WorkspaceGuard` + `SensitivePathPolicy`); local test fallback skips symlinks, `node_modules`/`.git`/`dist`/`out`/`.next`/`target`, and sensitive basenames (`.env*`, `*.pem`, `*.key`, `id_rsa*`, `id_ed25519*`). |
| `workspace.fs.copy` | **Implemented** | Delegates to Rust `fs.copy` → existing `fs_copy_impl` (`WorkspaceGuard`, symlink checks, dir-into-self rejection, `overwrite` check). Emits watcher `create` event. |
| `workspace.getConfiguration` | **Implemented** | Backed by versioned `PersistentConfigStore` (`<storageDir>/config.json`, schema v1) with atomic temp-write + rename, Global vs Workspace targets, `inspect()`, corrupt-JSON recovery, and `affectsConfiguration()` events. No secrets stored here. |
| `workspace.createFileSystemWatcher` | **Implemented** | Real glob/RelativePattern-filtered create/change/delete emitters honoring `ignoreCreateEvents`/`ignoreChangeEvents`/`ignoreDeleteEvents`; triggered by `workspace.fs.*` mutations and `__kairoNotifyFsEvent()`. Zero events after `dispose()`. |
| `workspace.registerTextDocumentContentProvider` | **Implemented** | Scheme registry with `provider.onDidChange` subscription refreshing open virtual docs and emitting `onDidChangeTextDocument`; properly disposed. |
| External OS file watcher feeding Rust → Node | **Partially Supported** | Shim hook `__kairoNotifyFsEvent()` and Rust `emit_fs_changed()` exist; forwarding native Rust FS changes back into the running Node sidecar automatically (for edits made outside the shim) can be wired when needed alongside Stage 4 bridge sync. |

---

## 3. Verification Results

| Check | Command | Result |
| :--- | :--- | :--- |
| **Node runtime host & tools tests** | `node --test integrations/roo-runtime-host/host.test.mjs integrations/roo-runtime-host/extension-host.test.mjs integrations/roo-runtime-host/kairo-tools/kairo-tools.test.mjs integrations/roo-runtime-host/real-bundle.test.mjs` | **PASS (17/17, 1.55s)** — includes new Stage 3 comprehensive workspace API test and `fs.copy` adapter tests. |
| **Rust compile check (MSVC)** | `cmd.exe /c '"C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul && cargo check --manifest-path src-tauri/Cargo.toml'` | **PASS (0 errors, 0 warnings, 3.38s)** |

---

## 4. Remaining Limitations (Handled in Later Stages)

- Active/visible editors, `showTextDocument`, `vscode.open`/`vscode.diff`, full `Position`/`Range`/`Selection`/`WorkspaceEdit`, and `window.createTerminal` backed by Kairo's native `TerminalManager` (**Stage 4**).
- Interactive messages, dialogs, progress, status bar, clipboard, `openExternal`, diagnostics (**Stage 5**).
- External disk-watcher forwarding from Kairo's Rust watcher into `vscode.__kairoNotifyFsEvent()` can be connected in Stage 4/9 if needed.

---

*Stage 3 complete. Stopping here for review before beginning Stage 4.*
