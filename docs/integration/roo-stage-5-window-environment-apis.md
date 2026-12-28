# Roo Code Integration — Stage 5: Window APIs, Dialogs, Clipboard, Diagnostics & Environment

**Date:** 2026-12-20  
**Scope:** Fixed the remaining **P1-2** and **P1-3** gaps, reusing existing Rust `app_open_url` and `rfd::FileDialog` plus a FIFO-queued portal dialog host in Kairo's frontend.  
**Build Restriction Honored:** Did **not** run `npm run build`, `npm run tauri build`, or any installer/packaging build.  
**Uncommitted User Changes Preserved:** `integrations/roo-ui/package.json` and `integrations/roo-ui/package-lock.json` were untouched.

---

## 1. Roo Bundle Usage Audit (`runtime/dist/extension.js`)

| VS Code API | References in Bundle | Stage 5 Status |
| :--- | :---: | :--- |
| `showErrorMessage` | 106 | **Implemented** (correlated Kairo dialog bridge) |
| `showInformationMessage` | 22 | **Implemented** (correlated Kairo dialog bridge) |
| `openExternal` | 20 | **Implemented** (reuses Rust `app_open_url` + scheme check) |
| `showWarningMessage` | 10 | **Implemented** (correlated Kairo dialog bridge) |
| `env.clipboard` | 10 | **Implemented** (correlated frontend `navigator.clipboard` bridge) |
| `getDiagnostics` | 6 | **Implemented** (real registry + change event; honestly empty until markers pushed) |
| `showOpenDialog` | 4 | **Implemented** (reuses Rust `rfd::FileDialog`) |
| `showSaveDialog` | 4 | **Implemented** (reuses Rust `rfd::FileDialog`) |
| `withProgress` | 3 | **Implemented** (real `CancellationTokenSource`, guaranteed `finally` cleanup) |
| `showInputBox` | 2 | **Implemented** (correlated Kairo dialog bridge) |
| `createWebviewPanel` | 1 | **Deliberately Unsupported** (explicit `UNSUPPORTED_API` error — preserves isolated iframe/CSP security) |
| `showQuickPick` | 0 | **Implemented** (correlated Kairo dialog bridge, single & multi-select) |
| `createStatusBarItem` | 0 | **Lightweight Stub** (disposable state object; 0 bundle call sites) |
| `createDiagnosticCollection` | 0 | **Not Required** (0 bundle call sites) |

---

## 2. Files Modified / Added

- **[MODIFY]** [src-tauri/src/roo/tools.rs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/src-tauri/src/roo/tools.rs) — Added `is_ui_bridge_tool()`, `env.open_external` (reusing `crate::commands::workspace::app_open_url`), `ui.show_open_dialog`, and `ui.show_save_dialog` (reusing `rfd::FileDialog`).
- **[MODIFY]** [src-tauri/src/roo/manager.rs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/src-tauri/src/roo/manager.rs) — Routed `is_ui_bridge_tool` over the existing correlated `roo://editor-request` / `roo_tool_result` channel with `UI_DIALOG_TIMEOUT = 120s`.
- **[MODIFY]** [integrations/roo-runtime-host/kairo-tools/permissions.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/kairo-tools/permissions.mjs) — Classified `env.*` and `ui.*` tools.
- **[MODIFY]** [integrations/roo-runtime-host/kairo-tools/index.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/kairo-tools/index.mjs) — Added `validateExternalUrl()` (`http:`, `https:`, `mailto:` only; rejects control chars), `validateEnvOrUiArgs()`, and `env` / `ui` namespaces.
- **[MODIFY]** [integrations/roo-runtime-host/vscode-shim/index.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/vscode-shim/index.mjs) — Wired interactive messages (full `(msg, options?, ...items)` signature), dialogs, progress, status bar item, explicit `createWebviewPanel` error, clipboard, `openExternal`, diagnostics registry + `__kairoSetDiagnostics()`. **Also fixed a real URI bug caught by Stage 5 tests:** `ShimUri.parse("https://example.com").toString()` previously produced `https:////example.com`.
- **[NEW]** [features/roo-ui/components/roo-interaction-host.tsx](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/features/roo-ui/components/roo-interaction-host.tsx) — Compact Kairo-styled modal dialog host (`ui.show_message`, `ui.show_input_box`, `ui.show_quick_pick`) + `handleClipboardToolRequest()` + `Escape` dismissal.
- **[MODIFY]** [features/roo-ui/components/roo-iframe-host.tsx](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/features/roo-ui/components/roo-iframe-host.tsx) — Added FIFO `uiQueue` and rendered `<RooInteractionHost />` via `createPortal(..., document.body)` so dialogs remain visible even when the AI sidebar is collapsed (`hidden`/`inert`).
- **[MODIFY]** [integrations/roo-runtime-host/kairo-tools/kairo-tools.test.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/kairo-tools/kairo-tools.test.mjs) & [integrations/roo-runtime-host/extension-host.test.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/extension-host.test.mjs) — Added full Stage 5 regression and URL-scheme security tests.

---

## 3. Verification Results

| Check | Command | Result |
| :--- | :--- | :--- |
| **Node runtime host & tools tests** | `node --test integrations/roo-runtime-host/host.test.mjs integrations/roo-runtime-host/extension-host.test.mjs integrations/roo-runtime-host/kairo-tools/kairo-tools.test.mjs integrations/roo-runtime-host/real-bundle.test.mjs` | **PASS (19/19, 1.65s)** — caught and fixed `ShimUri.parse("https://example.com").toString()` bug (`https:////example.com` → `https://example.com`). |
| **Next.js TypeScript check** | `npx tsc --noEmit` | **PASS (0 errors, 15s)** |
| **Rust compile check (MSVC)** | `cmd.exe /c '"C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul && cargo check --manifest-path src-tauri/Cargo.toml'` | **PASS (0 errors, 0 warnings, 5.26s)** |

---

## 4. Remaining Limitations (Handled in Later Stages)

- `languages.getDiagnostics()` returns real diagnostics pushed via `__kairoSetDiagnostics()`; automatic Monaco marker streaming from React → Rust → Node can be connected when needed in Stage 9.
- `window.withProgress()` logs progress updates and cleans up reliably; a visual progress toast strip in Kairo's UI can be added later if needed.
- `window.createWebviewPanel` is intentionally unsupported to avoid unrestricted embedded script execution outside Kairo's isolated iframe CSP boundary.

---

*Stage 5 complete. Stopping here for review before beginning Stage 6.*
