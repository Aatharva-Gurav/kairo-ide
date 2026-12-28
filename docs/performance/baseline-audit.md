# Kairo IDE — Stage 0 Performance Audit & Baseline

**Date:** 2026-12-15  
**Scope:** Full-stack static code & bundle audit (Next.js static export, React 19, TypeScript, Monaco Editor, xterm.js, Tauri v2, Rust)  
**Constraint:** Read-only audit. No source code was modified and `npm run build` was not executed.

---

## 1. Environment & Profiling Limitations

- **Runtime profiling limitation:** Interactive desktop runtime profiling (live Tauri WebView2 DevTools performance traces, heap snapshots, flamegraphs, and Rust `cargo flamegraph` / `tokio-console` measurements) could not be executed in this non-GUI audit session.
- **What was measured directly:**
  - Existing production static export artifacts in `out/` (16.03 MB total; chunk-level sizes and entry HTML `<script>` references).
  - Exact source-level execution paths, React context subscriptions, Monaco/xterm configurations, IPC patterns, Rust async/blocking boundaries, and CSS rules across all 15 audit areas.
- **Reproducible local benchmarking instructions** for all 15 benchmark scenarios are provided in [Section 5](#5-benchmark-scenarios--reproducible-measurement-procedures).

---

## 2. Current Architecture & Performance-Sensitive Components

Kairo IDE is a Tauri v2 desktop application with a Next.js (`output: "export"`) React 19 frontend and a Rust backend (`portable-pty`, `std::fs`, `regex`, `rfd`).

### Provider & Component Hierarchy
- **Root Layout** ([`app/layout.tsx`](../../app/layout.tsx)):
  - Mounts `ErrorBoundaryGuard` → `MotionProvider` (`<MotionConfig reducedMotion="user">`) → `AuthProvider` → `WorkspaceProvider` → `SettingsProvider` → `UpdaterProvider`.
  - Runs synchronous `/theme-init.js` in `<head>` to avoid theme flash.
- **Main Workbench** ([`app/page.tsx`](../../app/page.tsx)):
  - Mounts `AuthGuard` → `IconThemeProvider` → `FileExplorerProvider` → `EditorProvider` → `TerminalProvider` → `SearchProvider` → `TauriDragDropListener` → `SidebarProvider` → `CommandProvider`.
  - Renders `AppTitleBar`, `PageContent` (`EditorWorkspace` or welcome `Empty` state, `TerminalPanel`, `EditorStatusBar`, `FloatingCreationFeature`, overlays/modals), and `AppSidebar`.
- **Code Splitting** (`next/dynamic` with `ssr: false`):
  - `MonacoEditorView` and `MarkdownEditorView` are dynamically loaded via [`features/editor/components/document-editor-surface.tsx`](../../features/editor/components/document-editor-surface.tsx).
  - `CommandPaletteModal`, `QuickOpenModal`, and `SettingsModal` are dynamically loaded via [`features/commands/store.tsx`](../../features/commands/store.tsx).

### Performance-Sensitive Subsystems
| Subsystem | Primary Files | Sensitivity |
| :--- | :--- | :--- |
| Editor State & Keystroke Path | [`features/editor/store.tsx`](../../features/editor/store.tsx), [`monaco-editor-view.tsx`](../../features/editor/components/monaco-editor-view.tsx) | High — synchronous full-document state updates on every keystroke |
| IntelliSense & Completions | [`features/editor/services/intellisense.service.ts`](../../features/editor/services/intellisense.service.ts) | High — per-keystroke model scanning |
| File Explorer Tree | [`features/file-explorer/store.tsx`](../../features/file-explorer/store.tsx), [`file-tree-node.tsx`](../../features/file-explorer/components/file-tree-node.tsx), [`explorer-tree.tsx`](../../features/file-explorer/components/explorer-tree.tsx) | High — non-virtualized DOM tree subscribed to `useEditor()` |
| Workspace Lifecycle | [`features/workspace/store.tsx`](../../features/workspace/store.tsx) | Medium — artificial close delay & teardown sequencing |
| Quick Open & Search | [`quick-open-modal.tsx`](../../features/editor/components/quick-open-modal.tsx), [`src-tauri/src/commands/fs.rs`](../../src-tauri/src/commands/fs.rs) | Medium-High — uncached file list walks & sequential Rust search |
| Terminal & PTY | [`terminal-instance-registry.ts`](../../features/terminal/services/terminal-instance-registry.ts), [`src-tauri/src/terminal/session.rs`](../../src-tauri/src/terminal/session.rs) | Medium — per-read IPC emissions & per-terminal WebGL contexts |
| AI Runtime | *Not present in repository* | N/A — no AI/LLM runtime or background agent exists in the current codebase |

---

## 3. Confirmed Bottlenecks (Observed in Source & Build Output)

### B1. Synchronous Full-Document React State Update on Every Keystroke (Critical)
- **Location:** [`features/editor/components/monaco-editor-view.tsx#L440-L443`](../../features/editor/components/monaco-editor-view.tsx#L440-L443), [`features/editor/components/monaco-editor-view.tsx#L504-L507`](../../features/editor/components/monaco-editor-view.tsx#L504-L507), [`features/editor/store.tsx#L505-L545`](../../features/editor/store.tsx#L505-L545)
- **Mechanism:**
  1. `model.onDidChangeContent` calls `const val = model.getValue(); updateContent(document.path, val);` synchronously on every keystroke with no debounce.
  2. For large files, `model.getValue()` allocates and concatenates the entire buffer string on every keystroke.
  3. `updateContent` runs `newContent !== doc.savedContent` (O(N) string comparison) twice (once for `documentsRef.current`, once inside `setDocuments`), creates a new `documents` array and a new `EditorDocument` object, and updates `EditorContext`.
  4. Every consumer of `useEditor()` re-renders on every keystroke—including `PageContent`, `CommandProvider`, `EditorWorkspace`, `EditorTabs`, `MonacoEditorView` (both panes in split mode), and every visible `FileTreeNode` in the File Explorer.

### B2. File Explorer Nodes Re-Render on Every Keystroke & Are Not Virtualized (Critical)
- **Location:** [`features/file-explorer/components/file-tree-node.tsx#L23-L46`](../../features/file-explorer/components/file-tree-node.tsx#L23-L46), [`features/file-explorer/components/file-tree-node.tsx#L93-L95`](../../features/file-explorer/components/file-tree-node.tsx#L93-L95), [`features/file-explorer/components/explorer-tree.tsx#L200-L208`](../../features/file-explorer/components/explorer-tree.tsx#L200-L208)
- **Mechanism:**
  1. Although `FileTreeNode` is wrapped in `React.memo`, it calls `useFileExplorer()` and `useEditor()` internally. Because `useEditor()`'s `documents` array changes on every keystroke (B1), `React.memo` is bypassed and **every visible node in the Explorer tree re-renders on every keystroke**.
  2. Each `FileTreeNode` executes `documents.some((d) => normalizePath(d.id) === nodeNorm && d.isDirty)` on every render.
  3. `ExplorerTree` renders all expanded nodes directly into the DOM without windowing/virtualization, so large workspaces with thousands of expanded nodes create thousands of DOM nodes that all re-render during typing, selection, or expand/collapse.

### B3. Per-Keystroke Full-File Symbol Scanning in Custom IntelliSense Provider (High)
- **Location:** [`features/editor/services/intellisense.service.ts#L863-L973`](../../features/editor/services/intellisense.service.ts#L863-L973), [`features/editor/services/intellisense.service.ts#L980-L1012`](../../features/editor/services/intellisense.service.ts#L980-L1012)
- **Mechanism:**
  1. `registerLanguageProvider` registers `triggerCharacters` containing all 52 letters (`a-z`, `A-Z`) and 18 punctuation characters, and returns `{ suggestions, incomplete: true }`.
  2. `incomplete: true` forces Monaco to re-invoke `provideCompletionItems` on every keystroke while typing an identifier, with `quickSuggestionsDelay: 10` ([`monaco-editor-view.tsx#L317`](../../features/editor/components/monaco-editor-view.tsx#L317)).
  3. On each invocation, `extractDocumentSymbols(model)` iterates up to 1,500 lines via `model.getLineContent(i)`, runs `/\b[A-Za-z_$][A-Za-z0-9_$]*\b/g` and `lineContent.includes(...)`, and allocates a fresh array of snippet, keyword, builtin, and document symbol completion objects.
  4. Additionally, `wordBasedSuggestions: "allDocuments"` ([`monaco-editor-view.tsx#L329`](../../features/editor/components/monaco-editor-view.tsx#L329)) scans all open Monaco models concurrently.

### B4. Redundant Cursor Position Listeners & Unconditional `useEffect`s in `MonacoEditorView` (Medium-High)
- **Location:** [`features/editor/components/monaco-editor-view.tsx#L168-L176`](../../features/editor/components/monaco-editor-view.tsx#L168-L176), [`monaco-editor-view.tsx#L290`](../../features/editor/components/monaco-editor-view.tsx#L290), [`monaco-editor-view.tsx#L384-L407`](../../features/editor/components/monaco-editor-view.tsx#L384-L407), [`monaco-editor-view.tsx#L510-L543`](../../features/editor/components/monaco-editor-view.tsx#L510-L543)
- **Mechanism:**
  1. Typing a single character triggers `onDidChangeCursorPosition`, `onDidChangeCursorSelection`, and `onKeyUp`, each calling `emitCursorPosition(editor)` without deduplicating unchanged `{ lineNumber, column, selectionCount, totalLines }`.
  2. `monacoOptions` sets `automaticLayout: true` **while** the component also attaches a `ResizeObserver` calling `editor.layout()` in `requestAnimationFrame`—duplicating layout checks.
  3. Lines 169–176 have `useEffect` hooks without dependency arrays, running on every render.

### B5. Artificial 2,000 ms Delay on Every Workspace Close / Switch (High)
- **Location:** [`features/workspace/store.tsx#L165-L181`](../../features/workspace/store.tsx#L165-L181)
- **Mechanism:**
  - After `cleanupWorkspaceResources` has already completed, `closeWorkspaceInternal` executes a hardcoded loop of `4 × 500 ms` `setTimeout` delays (`2,000 ms` total) to cycle through `closingStages` text unless `skipAnimationDelay` is passed. This adds a flat 2-second penalty to closing or switching any workspace.

### B6. Uncached Full Workspace File Walk on Every Quick Open (`Ctrl+P`) (Medium-High)
- **Location:** [`features/editor/components/quick-open-modal.tsx#L48-L78`](../../features/editor/components/quick-open-modal.tsx#L48-L78), [`src-tauri/src/commands/fs.rs#L1945-L1989`](../../src-tauri/src/commands/fs.rs#L1945-L1989)
- **Mechanism:**
  - Every time `QuickOpenModal` opens, it invokes `fs_list_workspace_files` (up to 15,000 files) from scratch, walking the filesystem in Rust, transferring all path strings over Tauri IPC, and mapping `basename`/`relativePath` in JS. Closing and reopening Quick Open repeats the entire walk.

### B7. `CommandProvider` Subscribes to 5 High-Frequency Contexts Above the Workbench (Medium)
- **Location:** [`features/commands/store.tsx#L60-L90`](../../features/commands/store.tsx#L60-L90)
- **Mechanism:**
  - `CommandProvider` wraps `AppTitleBar`, `PageContent`, and `AppSidebar` and calls `useWorkspace()`, `useFileExplorer()`, `useEditor()`, `useSettings()`, and `useSidebar()`. Any state change in any of those 5 stores (including every keystroke in `useEditor()`) re-renders `CommandProvider` and runs 5 `useEffect` hooks to sync refs.

---

## 4. Potential Bottlenecks Requiring Runtime Validation

### P1. Continuous Terminal Output IPC Chunking & Multi-Terminal WebGL Limits
- **Location:** [`src-tauri/src/terminal/session.rs#L23`](../../src-tauri/src/terminal/session.rs#L23), [`session.rs#L223-L279`](../../src-tauri/src/terminal/session.rs#L223-L279), [`features/terminal/services/terminal-instance-registry.ts#L179-L210`](../../features/terminal/services/terminal-instance-registry.ts#L179-L210)
- **Details:**
  - Frontend `TerminalInstanceRegistry` already batches `term.write` per `requestAnimationFrame` (`pendingChunks`), which is good.
  - However, Rust reads `BUFFER_READ_SIZE = 4096` bytes and calls `app_handle.emit(&event_data_name, text)` on every `read()` without time/size coalescing. Under heavy stdout (`cat` large logs, verbose builds), this can flood the Tauri IPC event queue and run `DevServerDetector.scanOutput` on large batches.
  - Every terminal instance also creates its own `WebglAddon` (`new WebglAddon()`). WebView2/Chromium limits active WebGL contexts (typically 8–16); opening many terminals may trigger WebGL context loss.

### P2. Sequential Single-Threaded Workspace Search in Rust
- **Location:** [`src-tauri/src/commands/fs.rs#L1609-L1715`](../../src-tauri/src/commands/fs.rs#L1609-L1715)
- **Details:**
  - `fs_search_workspace` runs inside `spawn_blocking` (good: does not block the Tokio/Tauri async runtime), but walks directories and searches files sequentially on a single thread, calling `guard.revalidate_before_op` and `fs::read_to_string` (up to 20 MB per file) one by one. On large repositories with thousands of files, search latency may scale linearly with file count.

### P3. Heavy `backdrop-filter: blur(...)` on Monaco Suggest & Hover Widgets
- **Location:** [`app/globals.css#L780`](../../app/globals.css#L780), [`app/globals.css#L874`](../../app/globals.css#L874), [`app/globals.css#L890`](../../app/globals.css#L890)
- **Details:**
  - `.monaco-editor .suggest-widget`, `.suggest-details`, and `.monaco-hover` apply `backdrop-filter: blur(20px) saturate(180%) !important` and `blur(16px) !important` over the active Monaco canvas. In WebView2, compositing large blurred layers over frequently repainted editor surfaces can cause frame drops during autocomplete scrolling.

### P4. Static Bundle & Icon Payload Sizing
- **Observed from `out/`:**
  - Total `out/` static export size: **16.03 MB**.
  - Largest lazy chunks: `42d7_qfou1epj.js` (**6,508.69 KB** — contains xterm/addons), `4409z3s5dzozn.js` (**2,441.70 KB** — Monaco), `2gqsjuao05h4y.js` (**1,210.28 KB** — Monaco).
  - Entry `out/index.html` loads ~20 JS/CSS chunks upfront, including `1e2ze1jcjg26c.js` (518.74 KB), `3skwhuegv90tp.js` (352.78 KB), `30fgcq0_48cg1.js` (229.79 KB), `39_j1bdzreq0m.js` (223.91 KB), `3zg851n2jgwv1.css` (156.19 KB), etc.
  - Note: [`features/icon-theme/themes/simple-icons.ts`](../../features/icon-theme/themes/simple-icons.ts) imports ~60+ icons from `@icons-pack/react-simple-icons` eagerly at startup via `IconThemeProvider`. Runtime impact on cold start parse/eval time should be measured.

---

## 5. Resource Lifecycle Issues & Leak Audit

| Area | Current Behavior | Risk / Finding |
| :--- | :--- | :--- |
| **Monaco Models** | [`ModelService.disposeModel`](../../features/editor/services/model.service.ts#L168-L180) and `ModelService.disposeAll()` are called on tab close and `cleanupEditor`. | Good: models and `viewStates` are explicitly disposed on close/workspace cleanup. |
| **Monaco View Listeners** | [`monaco-editor-view.tsx#L510-L555`](../../features/editor/components/monaco-editor-view.tsx#L510-L555) registers 8 editor event listeners without storing disposables; `contentListenerRef` is disposed on unmount/model change. | Low risk when editor disposes, but `registerPaneEditor(paneId, null)` runs on unmount. |
| **Auto-Save Timers** | [`editor/store.tsx`](../../features/editor/store.tsx) tracks `autoSaveTimersRef` (`Map<string, NodeJS.Timeout>`) and clears them on `closeDocument`, `closeAllDocuments`, and `cleanupEditor`. | Good: properly cleared. |
| **DOM Listeners & Observers** | Audited all `addEventListener`, `MutationObserver`, and `ResizeObserver` call sites across `app/`, `components/`, `features/`, `lib/`. | All inspected hooks return cleanup functions (`removeEventListener`, `disconnect()`). |
| **Terminal PTY & xterm** | `TerminalSession` uses `is_shutting_down` atomic flag + `Drop`/kill; `TerminalInstanceRegistry` cancels `rAF`/timers and calls `unlistenData()`/`unlistenExit()` on dispose. | Good: clean teardown path; `UpdaterProvider` also calls `TerminalIpcService.killAll()` before Windows updates. |
| **Filesystem Watcher** | [`lib/watcher.ts`](../../lib/watcher.ts) is currently an in-memory stub (`PluggableFileSystemWatcher`) with no Rust `notify` backend active yet. | No watcher thread leak currently, but external file changes rely on manual refresh. |

---

## 6. Baseline Measurements & Reproducible Benchmark Procedures

### Static Baseline (Measured from `out/`)
- **Total `out/` directory size:** `16.03 MB`
- **Top 5 JS chunks:**
  1. `42d7_qfou1epj.js`: `6,508.69 KB` (lazy)
  2. `4409z3s5dzozn.js`: `2,441.70 KB` (lazy)
  3. `2gqsjuao05h4y.js`: `1,210.28 KB` (lazy)
  4. `1cjhw1zykyt2z.js`: `725.20 KB`
  5. `1e2ze1jcjg26c.js`: `518.74 KB` (initial entry)
- **Largest CSS bundle:** `3zg851n2jgwv1.css`: `156.19 KB` (initial entry)

### Reproducible Local Benchmarking Procedures
Run the app locally in release mode (`npm run tauri build` or `npm run tauri dev` with DevTools enabled; record WebView2 Performance & Memory tabs and Rust timing logs):

1. **Cold application startup:** Clear WebView2 cache, launch packaged binary, measure time from process start to `PageContent` interactive (`performance.timing` / `performance.now()`).
2. **Warm application startup:** Relaunch immediately after cold start; compare TTI and chunk parse time.
3. **Opening an existing workspace:** Open a medium repo (~500 files) via `Open Folder`; measure time from `workspace_pick_folder` return to `ExplorerTree` first paint.
4. **Opening a small source file (<10 KB):** Click a `.ts` file in Explorer; measure time to Monaco `onMount` / `setModel` completion.
5. **Opening a large source file (1–5 MB, 20k+ lines):** Open a large `.ts`/`.json` file; measure `fs_read_file` IPC duration, `createOrReuseModel` time, and **keystroke input latency** (typing 50 chars rapidly in Performance panel).
6. **Switching between editor tabs:** Open 10 tabs, switch between them 20 times; measure frame time and verify no model recreation (`ModelService.createOrReuseModel` reuse hit).
7. **Using split editor layouts:** Open split right/down with two large files; type in one pane and resize the split divider; measure FPS and `ResizeObserver` layout cost.
8. **Opening a large workspace (5,000+ files):** Open a large monorepo, expand 5 nested folders; measure DOM node count and main-thread commit time.
9. **Expanding and collapsing Explorer directories:** Toggle a directory with 500+ children 10 times; measure React commit duration in React DevTools Profiler.
10. **Searching files in a large workspace:** Run `WorkspaceSearchPanel` query matching 1,000+ lines and `QuickOpenModal` (`Ctrl+P`) 5 times consecutively; measure `fs_search_workspace` and `fs_list_workspace_files` round-trip ms.
11. **Running multiple terminal sessions:** Spawn 4–8 terminal tabs; inspect WebGL context warnings in console and memory footprint per `TerminalInstance`.
12. **Handling continuous terminal output:** Run a script printing 100,000 lines (`seq 1 100000` / PowerShell `1..100000`) in terminal; measure UI frame rate, IPC event rate, and recovery time to prompt.
13. **Using AI while editing files:** *Baseline N/A* — no AI runtime exists in this version; use IntelliSense completion typing stress test (typing rapidly in a 1,500+ line file with `suggest` open) as the completion baseline.
14. **Closing and reopening a workspace:** Trigger `Close Workspace` and reopen; measure total wall-clock duration (currently includes the 2,000 ms artificial stage delay in `workspace/store.tsx`).
15. **Leaving the IDE idle for an extended period (30–60 min):** Take JS Heap Snapshot at `t=0` and `t=30m` with 5 open tabs and 2 idle terminals; verify zero monotonic heap growth or timer/listener accumulation.

---

## 7. Prioritized Optimization Roadmap & Risk Assessment

| Priority | Target | Proposed Optimization | Expected Impact | Risk & Mitigation |
| :--- | :--- | :--- | :--- | :--- |
| **P0** | **B1 + B2** (`editor/store.tsx`, `monaco-editor-view.tsx`, `file-tree-node.tsx`) | Decouple live keystroke buffer from React `documents` state: track dirty state via a lightweight `Set<string>` or debounced sync (150–300 ms), read content from `ModelService` on save/tab switch, and give `FileTreeNode` a narrow `isNodeDirty(path)` selector instead of `useEditor()`. | Eliminates full-file string copies and tree-wide React re-renders on every keystroke. | **Medium risk:** Auto-save, dirty indicators, or `MarkdownEditorView` sync could lag if not flushed on blur/save/close. *Mitigation:* Flush buffer immediately on `saveDocument`, `closeDocument`, and tab switch. |
| **P0** | **B3** (`intellisense.service.ts`) | Cache extracted document symbols per `(modelUri, versionId)` or debounce re-extraction; avoid `incomplete: true` when not needed and trim `triggerCharacters` to standard triggers + word completion. | Eliminates 1,500-line regex scans on every keystroke. | **Low risk:** Cached symbols remain accurate when keyed by `model.getVersionId()`. |
| **P1** | **B2** (`explorer-tree.tsx`) | Virtualize `ExplorerTree` row rendering (flat visible-node list + fixed row height `22px`/`24px`) for large trees. | Caps DOM nodes to viewport height (~40 rows) regardless of workspace size. | **Medium risk:** Keyboard navigation, drag-and-drop, and inline rename inputs must scroll target rows into view. *Mitigation:* Keep existing tree state model; only virtualize the flattened render list. |
| **P1** | **B5** (`workspace/store.tsx`) | Remove or shorten the artificial 2,000 ms (`4 × 500 ms`) post-cleanup delay in `closeWorkspaceInternal` so closing completes as soon as real cleanup finishes. | Saves ~2 seconds on every workspace close/switch. | **Low risk:** Visual overlay still appears during actual teardown; keep a minimal fade-out if desired. |
| **P1** | **B6** (`quick-open-modal.tsx`) | Cache `listWorkspaceFiles` result per workspace root and invalidate via `fsWatcher` or explorer file mutations (create/delete/rename). | Makes repeat `Ctrl+P` opens instantaneous. | **Low risk:** Include a manual refresh or TTL fallback so stale entries cannot persist. |
| **P2** | **B4 + B7** (`monaco-editor-view.tsx`, `commands/store.tsx`) | Remove redundant `automaticLayout: true` (keep `ResizeObserver`), deduplicate `emitCursorPosition` payloads, fix dependency-less `useEffect`s, and isolate `CommandProvider` from high-frequency store values. | Reduces per-keystroke React/Monaco overhead. | **Low risk:** Purely internal state/event hygiene. |
| **P2** | **P1 + P2** (`session.rs`, `fs.rs`) | Coalesce PTY stdout reads in `TerminalSession` (e.g., 16 KB–64 KB buffer or 8–16 ms batching) and parallelize `fs_search_workspace` file scanning. | Smoother terminal throughput under flood output; faster large-repo search. | **Low-Medium risk:** Must preserve UTF-8 boundary handling and `WorkspaceGuard` generation checks. |
| **P3** | **P3 + P4** (`globals.css`, `simple-icons.ts`) | Profile `backdrop-filter: blur(20px)` on Monaco suggest widgets and lazy-load icon theme definitions if startup parse time warrants it. | Improved GPU compositing & faster cold start. | **Low risk:** Visual parity must be preserved; validate with runtime traces first. |

---

## 8. Regression Testing Strategy

1. **Automated Unit & Integration Tests (`npm test` / `cargo test`):**
   - Preserve and run existing Vitest suites (`features/editor/services/*.test.ts`, `features/file-explorer/service.test.ts`, `features/terminal/terminal.test.ts`, `features/workspace/service.test.ts`) and Rust tests (`cargo test` in `src-tauri/`) after every stage.
   - Add targeted unit tests for: dirty-state synchronization & flush-on-save/close, `IntelliSenseService` symbol cache invalidation by `versionId`, and `QuickOpenModal` cache invalidation on file create/rename/delete.
2. **React Render Count & Keystroke Latency Gate:**
   - Assert via React Profiler / render-counter test harness that typing in `MonacoEditorView` triggers **0 re-renders** in `FileTreeNode`, `CommandProvider`, and inactive editor tabs.
3. **Resource & Leak Verification:**
   - Verify `ModelService.getOpenModelPaths()` is empty after `cleanupEditor(true)` and `closeDocument()`.
   - Verify `TerminalInstanceRegistry` disposes WebGL/DOM/IPC listeners and Rust `TerminalManager` reaps child PTY processes on close.
4. **Security & CSP Preservation:**
   - Re-verify `src-tauri/tauri.conf.json` CSP and `WorkspaceGuard` path/symlink/generation checks remain intact on all optimized Rust FS/search/terminal paths.
