# Roo Code Integration — Stage 2: Runtime Bootstrap, Persistent Storage, Workspace Initialization & Iframe Lifecycle

**Date:** 2026-12-20  
**Scope:** Fixed **P0-3**, **P0-4**, **P0-5**, and **P1-4** (workspace initialized before `activate()`).  
**Build Restriction Honored:** Did **not** run `npm run build`, `npm run tauri build`, or any installer/packaging build.  
**Uncommitted User Changes Preserved:** `integrations/roo-ui/package.json` and `integrations/roo-ui/package-lock.json` were untouched.

---

## 1. Files Modified

- [src-tauri/src/roo/manager.rs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/src-tauri/src/roo/manager.rs)
- [integrations/roo-runtime-host/host.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/host.mjs)
- [integrations/roo-runtime-host/vscode-shim/index.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/vscode-shim/index.mjs)
- [features/roo-ui/services/roo-bridge.ts](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/features/roo-ui/services/roo-bridge.ts)
- [features/roo-ui/store.tsx](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/features/roo-ui/store.tsx)
- [features/roo-ui/components/roo-iframe-host.tsx](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/features/roo-ui/components/roo-iframe-host.tsx)
- [components/app-sidebar.tsx](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/components/app-sidebar.tsx)
- [integrations/roo-runtime-host/host.test.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/host.test.mjs)
- [integrations/roo-runtime-host/extension-host.test.mjs](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-runtime-host/extension-host.test.mjs)
- [features/roo-ui/services/roo-bridge.test.ts](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/features/roo-ui/services/roo-bridge.test.ts)

---

## 2. Updated Bootstrap & Lifecycle Sequence

```mermaid
sequenceDiagram
  participant UI as RooPanelProvider / RooIframeHost
  participant Rust as Rust RooRuntimeManager
  participant Host as Node host.mjs
  participant Ext as Roo Extension (extension.js)

  UI->>Rust: roo_start(workspacePath)
  Rust->>Rust: Resolve & create app_data_dir()/roo-runtime
  Rust->>Host: runtime.hello { storageDir, workspacePath, workspaceGeneration }
  Host->>Host: Validate storageDir (absolute + write probe)
  Host->>Host: Set activeWorkspace BEFORE activate()
  Host->>Ext: createKairoVSCodeShim({ workspacePath, storageDir })
  Host->>Ext: extensionModule.activate(context)
  Host-->>Rust: runtime.ready { storageDir, workspacePath, capabilities }
  Rust-->>UI: roo://status (state: "ready", agentExecution: true)
  Note over UI: Wait for BOTH iframeReady AND agentExecution
  UI->>Rust: roo_send_message({ type: "webviewDidLaunch" }) (deduped per pid:startedAt)
  Ext-->>UI: roo://message { type: "state", state: <real ClineProvider state> }
  Note over UI: hasReceivedRealState = true (never overwritten by empty bootstrap)
```

---

## 3. Changes Implemented

### P0-5 & P1-4 — Persistent Storage & Workspace-Before-Activation
- **Rust (`manager.rs`):** Resolves `<app_data_dir>/roo-runtime`, creates it safely (`create_dir_all`), fails explicitly if unavailable/unwritable, and sends `{ storageDir, workspacePath, workspaceGeneration }` inside `runtime.hello`. Only sends a follow-up `workspace.initialize` if the host didn't echo the initial workspace (backward compatibility).
- **Node (`host.mjs`):** Added `resolveValidatedStorageDir()` validating that explicit `storageDir` is non-empty, absolute, creatable, and writable via a temporary write probe (returns `STORAGE_DIR_INVALID` / `STORAGE_DIR_UNWRITABLE` without silently falling back to `os.tmpdir()`). Applies `workspacePath` and `workspaceGeneration` **before** calling `initializeExtensionHost()`, and echoes `storageDir`, `workspacePath`, and `workspaceGeneration` on `runtime.ready`.
- **Shim (`vscode-shim/index.mjs`):**
  - Added `workspaceStateFileName(workspacePath)` scoping `workspaceState` to `workspace-state-<sha256-16>.json` (or `workspace-state-global.json` when no workspace is open).
  - Added `FileMemento.__switchFile()` and updated `__kairoSetWorkspace()` to switch the backing workspace memento file immediately so unrelated workspaces never share state.
  - Changed `workspace.name` to a live getter reflecting `currentWorkspacePath`.
  - Secrets remain strictly inside Rust's OS keyring (`RooSecretStore`).

### P0-3 — `webviewDidLaunch` Race, Deduplication & Workspace Sync Ordering
- **`roo-bridge.ts`:** Added pure helpers `getRuntimeGenerationKey()`, `shouldSendWebviewLaunch()`, and `shouldPostEmptyBootstrapState()`.
- **`roo-iframe-host.tsx`:**
  - Tracks `isLoaded`, `iframeWantsLaunchRef`, `launchInFlightRef`, `launchedGenerationRef`, and `hasReceivedRealStateRef`.
  - Sends `webviewDidLaunch` only when `isTauri && iframeReady && (ready|busy) && agentExecution && !launchedForThisGeneration && !inFlight`.
  - Deduplicates repeated `webviewDidLaunch` posts from both `App.tsx:142` and `ExtensionStateContext.tsx:429` (4× under StrictMode).
  - Re-launches cleanly when the runtime restarts (`stopped`/`starting`/`handshaking` resets `launchedGenerationRef`).
  - Surfaces delivery failures via `console.error` + `setRuntimeNotice(...)` instead of `.catch(() => {})`.
  - Guards `createEmptyIdleBootstrapState()` so it can never overwrite genuine `ClineProvider` state after `roo://message` delivers `type: "state"`.
- **`store.tsx`:**
  - Added `startingRef`, `workspaceSyncSeqRef`, and `lastSyncedWorkspaceRef`.
  - Gates `rooSetWorkspace()` behind settled `startRuntime()` + `ready`/`busy` state (eliminating the same-render-cycle race and duplicate initial sync).
  - Performs a trailing sync if the active workspace changed while `startRuntime()` was still running.
  - Ignores stale async responses when `seq !== workspaceSyncSeqRef.current`.

### P0-4 — Persistent Mounted `<RooSidebarView />` (`components/app-sidebar.tsx`)
- Removed `open &&` from the `<RooSidebarView />` mount guard; kept it mounted lazily once `hasEverOpenedAi || activeTab === "ai"`.
- Applied `aria-hidden`, `inert`, and CSS `hidden` whenever `!open || activeTab !== "ai"` so focus and accessibility remain clean while the iframe, UI drafts/scroll, and Tauri listeners (`roo://message`, `roo://editor-request`, `roo://fs-changed`) stay live when the sidebar is collapsed.

---

## 4. Verification Results

| Check | Command | Result |
| :--- | :--- | :--- |
| **Node runtime host & tools tests** | `node --test integrations/roo-runtime-host/host.test.mjs integrations/roo-runtime-host/extension-host.test.mjs integrations/roo-runtime-host/kairo-tools/kairo-tools.test.mjs integrations/roo-runtime-host/real-bundle.test.mjs` | **PASS (16/16, 4.7s)** — includes new `storageDir` + initial workspace echo/rejection test and `globalState` / workspace-hash isolation / live `workspace.name` test. |
| **Roo bridge Vitest tests** | `npx vitest run features/roo-ui/services/roo-bridge.test.ts` | **PASS (9/9, 6ms)** — includes new `webviewDidLaunch` gating, dedup, restart re-launch, and real-state protection tests. |
| **Next.js TypeScript check** | `npx tsc --noEmit` | **PASS (0 errors)** |
| **Rust compile check (MSVC)** | `cmd.exe /c '"C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul && cargo check --manifest-path src-tauri/Cargo.toml'` | **PASS (0 errors, 0 warnings)** |

*(Note: Running `cargo check` without `vcvars64.bat` failed compiling `vswhom-sys`/`ring` due to missing `cl.exe`; running with `vcvars64.bat` succeeded cleanly.)*

---

## 5. Remaining Limitations (Handled in Later Stages)

- `workspace.onDidChangeWorkspaceFolders`, `openTextDocument`, `findFiles`, `fs.copy`, persistent `getConfiguration`, watchers, and virtual content providers (**Stage 3**).
- Live interactive editor/terminal/UI APIs (**Stages 4–5**).
- Full provider readiness keys and `roo_health_ping` / `roo_validate_provider` Tauri commands (**Stage 6**).
- Note: Full React DOM integration testing of sidebar collapse/reopen and live `ClineProvider` state delivery in WebView2 requires manual verification in `npx tauri dev` during **Stage 9**.

---

*Stage 2 complete. Stopping here for review before beginning Stage 3.*
