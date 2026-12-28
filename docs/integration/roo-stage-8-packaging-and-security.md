# Roo Code Integration — Stage 8: Tauri Packaging, Cross-Platform Resources, CSP & Message Compatibility

**Date:** 2026-12-20  
**Scope:** Fixed **P2-1** through **P2-5** safely without running any production build or packaging command.  
**Build Restriction Honored:** Did **not** run `npm run build`, `npm run tauri build`, or any installer/packaging build.  
**Uncommitted User Changes Preserved:** `integrations/roo-ui/package.json` and `integrations/roo-ui/package-lock.json` were untouched.

---

## 1. Files Modified / Added

- **[NEW]** [scripts/verify-roo-ui.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/scripts/verify-roo-ui.mjs) — Fails packaging if `public/roo-ui/index.html`, `assets/index.js`, or `assets/index.css` are missing or empty.
- **[MODIFY]** [package.json](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/package.json) — Added `"verify:roo-ui": "node scripts/verify-roo-ui.mjs"`.
- **[MODIFY]** [src-tauri/tauri.conf.json](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/src-tauri/tauri.conf.json) —
  - Updated `beforeBuildCommand` to `"npm run build:roo-ui && npm run verify:roo-ui && npm run build"`.
  - Added `'wasm-unsafe-eval'` (NOT `'unsafe-eval'`) to production `csp` `script-src`.
  - Replaced broad `runtime/dist/` copy with explicit non-sourcemap entries (`extension.js`, `*.wasm`, `i18n/`, `workers/countTokens.js`, `workers/tiktoken_bg.wasm`, `bin/esbuild`), excluding **`extension.js.map` (16 MB)** and `workers/countTokens.js.map`.
  - Removed Windows-only `rg.exe` from base `tauri.conf.json`.
- **[NEW]** [src-tauri/tauri.windows.conf.json](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/src-tauri/tauri.windows.conf.json) — Platform-specific Tauri config bundling `rg.exe` strictly on Windows.
- **[MODIFY]** [src-tauri/src/roo/process.rs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/src-tauri/src/roo/process.rs) — Fails loudly with `MISSING_BUNDLED_NODE` in release builds (`!cfg!(debug_assertions)`) when no bundled `node`/`node.exe` is staged (keeps system `node` PATH fallback strictly for debug/dev builds).
- **[MODIFY]** [integrations/roo-runtime-host/extension-host.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/extension-host.mjs) — Calls `fs.chmodSync(rgExpected, 0o755)` on Unix after staging `rg`.
- **[MODIFY]** [integrations/roo-runtime-host/runtime/PROVENANCE.md](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/runtime/PROVENANCE.md) — Updated on-disk `extension.js` size (`14,811,952` bytes) and SHA-256 (`56F91DA13979FF76C3A60812EE8D0ADBE9E2DF9ACCC7795C76F3795BFF8916CF`) while recording the previously documented hash for Stage 9 provenance reconciliation.

---

## 2. Platform Support & Resource Matrix

| Platform | `rg` Binary | Bundled Node Runtime | Packaging Status |
| :--- | :--- | :--- | :--- |
| **Windows (x64)** | Staged (`runtime/bin/rg.exe`, `tauri.windows.conf.json`) | Not staged in Git (must be staged by release CI before `tauri build`) | **PARTIAL** — ready for dev; release requires staging `node.exe` |
| **macOS** | Not staged | Not staged | **UNSUPPORTED** until `rg` + `node` binaries + code signing are staged |
| **Linux** | Not staged | Not staged | **UNSUPPORTED** until `rg` + `node` binaries are staged |

*No platform binaries were downloaded or committed to Git. `process.rs` enforces explicit `MISSING_BUNDLED_NODE` errors in release builds.*

---

## 3. CSP Audit Findings (`src-tauri/tauri.conf.json`)

- Inspected `public/roo-ui/assets/*.js`:
  - Found **`WebAssembly.instantiate`** in `public/roo-ui/assets/index.js:2549` (Shiki Oniguruma WASM).
  - Found **`data:image`** inline image URIs (`index.js:2666`), already permitted by `img-src 'self' data: ...`.
  - Found **no** `new Worker` or `blob:` worker URLs (the 3 regex hits for `blob:`/`new Worker` were axios's internal protocol literal).
- **Minimal CSP change:** Added **`'wasm-unsafe-eval'`** to `script-src` (keeps JS `eval()` and `new Function()` completely blocked; no network directives relaxed; `connect-src 'self'` preserved).

---

## 4. `MessageEvent` Compatibility Audit (`integrations/roo-ui/src/`)

- Scanned all 34+ `addEventListener("message")` / `useEvent("message")` listeners across `integrations/roo-ui/src/`:
  - **Only** `integrations/roo-ui/src/utils/vscode.ts:75-76` checks `event.source !== window.parent` and `event.origin !== window.location.origin`.
  - None of the inner Roo UI listeners reject `event.source === null`.
  - Therefore, `vscode.ts`'s envelope-validated re-dispatch preserves strict cross-frame origin/source security at the boundary without breaking any inner Roo UI listener.

---

## 5. Safe Verification Results (No Production Builds Executed)

| Check | Command | Result |
| :--- | :--- | :--- |
| **Roo UI asset verification** | `npm run verify:roo-ui` | **PASS** (3/3 required assets present & non-empty) |
| **Tauri JSON & resource path check** | `node -e ...` on `tauri.conf.json` & `tauri.windows.conf.json` | **PASS** (valid JSON; all literal resource paths exist) |
| **Rust compile check (MSVC)** | `cmd.exe /c '"C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul && cargo check --manifest-path src-tauri/Cargo.toml'` | **PASS (0 errors, 0 warnings, 5.04s)** |

---

*Stage 8 complete. Stopping here for review before beginning Stage 9 (Final Integration Verification, Security Audit & Readiness Report).*
