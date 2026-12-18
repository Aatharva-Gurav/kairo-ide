# Kairo IDE — Final Performance Optimization Report (Stages 1–8)

**Date:** 2026-12-15  
**Scope:** Full-stack optimization across React rendering, Monaco Editor, File Explorer & Rust FS, Terminal & PTY IPC, Workspace lifecycle, Startup/Bundle loading, and UI rendering.  
**Constraints Respected:** No UI redesigns, no feature removals, no weakened `WorkspaceGuard` or Tauri CSP, and `npm run build` was not executed per user instruction.

---

## 1. Changes Implemented & Bottlenecks Addressed

### Stage 1: React Rendering & State Optimization
- **Debounced keystroke state propagation & narrow dirty-path selector** ([`features/editor/store.tsx`](../../features/editor/store.tsx), [`features/file-explorer/components/file-tree-node.tsx`](../../features/file-explorer/components/file-tree-node.tsx)):
  - `updateContent` updates `documentsRef.current` synchronously and only triggers an immediate `setDocuments` when `isDirty` transitions (`clean <-> dirty`). Content-only keystrokes are debounced (`180 ms`) and flushed/cleared on `saveDocument`, `closeDocument`, `closeAllDocuments`, and `cleanupEditor`.
  - Added `EditorDirtyPathsContext` / `useDirtyPaths()`, replacing `FileTreeNode`'s `useEditor()` subscription so typing in the editor no longer re-renders every visible Explorer node.
  - Updated `handleSaveAs` in [`components/app-titlebar.tsx`](../../components/app-titlebar.tsx) to read the live `ModelService` buffer before falling back to `activeDocument.content`.
- **Isolated `CommandProvider` subscriptions** ([`features/commands/store.tsx`](../../features/commands/store.tsx)):
  - Moved `useWorkspace`, `useFileExplorer`, `useEditor`, `useSettings`, and `useSidebar` into a leaf `<CommandRegistrar />` component returning `null`, preventing store updates from re-rendering `CommandProvider` or its workbench children.

### Stage 2: Monaco Editor Performance Optimization
- **Layout, suggestion scope, and listener cleanup** ([`features/editor/components/monaco-editor-view.tsx`](../../features/editor/components/monaco-editor-view.tsx)):
  - Set `automaticLayout: false` (eliminating Monaco's internal layout polling alongside the existing `rAF`-debounced `ResizeObserver`).
  - Changed `wordBasedSuggestions` from `"allDocuments"` to `"currentDocument"`.
  - Added dependency arrays to `onCursorChangeRef` and `documentRef` sync effects, removed redundant `onKeyUp` cursor emission, and tracked/disposed all mounted editor listeners on `onDidDispose`.
- **Pane-scoped ViewState** ([`features/editor/services/model.service.ts`](../../features/editor/services/model.service.ts)):
  - Keyed `viewStates` by `${paneId}:${normPath}` so split panes sharing a model preserve independent cursor and scroll positions.
- **Cached document symbol extraction** ([`features/editor/services/intellisense.service.ts`](../../features/editor/services/intellisense.service.ts)):
  - Cached `extractDocumentSymbols(model)` results in a `WeakMap` keyed by `(model, versionId)` and trimmed `triggerCharacters` to coding punctuation while preserving `{ suggestions, incomplete: true }`.

### Stage 3: File Explorer & Filesystem Performance
- **Windowed Explorer tree rendering** ([`features/file-explorer/components/explorer-tree.tsx`](../../features/file-explorer/components/explorer-tree.tsx), [`features/file-explorer/components/file-tree-node.tsx`](../../features/file-explorer/components/file-tree-node.tsx)):
  - Added flattened visible-row virtualization (`ROW_HEIGHT = 24`, `OVERSCAN = 20`) when expanded visible rows exceed `150`, with `suppressChildren` on `FileTreeNode`.
- **Cached Quick Open file list** ([`features/editor/components/quick-open-modal.tsx`](../../features/editor/components/quick-open-modal.tsx)):
  - Cached `listWorkspaceFiles` per workspace root (`30 s` TTL) with invalidation on `workspace:closed`, `explorer:refreshed`, file mutation events, and `fsWatcher`.
- **8 KB binary pre-probe in Rust workspace search** ([`src-tauri/src/commands/fs.rs`](../../src-tauri/src/commands/fs.rs)):
  - `fs_search_workspace_with_cancel_impl` probes the first 8,192 bytes for binary content before allocating up to 20 MB per file.

### Stage 4: Terminal Performance & Resource Optimization
- **Preserved DOM mount on hide/show** ([`features/terminal/components/terminal-panel.tsx`](../../features/terminal/components/terminal-panel.tsx)):
  - Keeps `<aside>` mounted with `hidden` + `aria-hidden` when sessions exist and `!isOpen`, avoiding xterm DOM detach/reattach cycles.
- **Bounded WebGL contexts & capped dev-server scan** ([`features/terminal/services/terminal-instance-registry.ts`](../../features/terminal/services/terminal-instance-registry.ts)):
  - Capped simultaneous `WebglAddon` instances at `MAX_WEBGL_TERMINALS = 6` with fallback to canvas/DOM, and capped `DevServerDetector.scanOutput` to the trailing `8,192` chars per flush.
- **Larger PTY read buffer** ([`src-tauri/src/terminal/session.rs`](../../src-tauri/src/terminal/session.rs)):
  - Increased `BUFFER_READ_SIZE` from `4096` to `16384` bytes.

### Stage 5: Workspace Lifecycle & Resource Cleanup
- **Removed artificial transition delays** ([`features/workspace/store.tsx`](../../features/workspace/store.tsx)):
  - Removed the hardcoded `4 × 500 ms` (`2,000 ms`) post-cleanup `setTimeout` loop in `closeWorkspaceInternal` and the `150 ms` artificial delay in `openWorkspacePath`.

### Stage 6: Startup & Bundle Performance Optimization
- **Removed unused `Geist` font import** ([`app/layout.tsx`](../../app/layout.tsx)):
  - Removed `Geist` (`--font-geist-sans`), which was never referenced in `globals.css` or any component (only `Inter` `--font-sans` and `Geist_Mono` `--font-geist-mono` are used).
- **Deferred workbench & terminal panels** ([`app/page.tsx`](../../app/page.tsx)):
  - Converted `EditorWorkspace` and `TerminalPanel` to `next/dynamic(..., { ssr: false })` and gated `<TerminalPanel />` on `(isOpen || sessions.length > 0)` so initial welcome-screen startup does not eagerly evaluate those subtrees.

### Stage 7: UI Rendering & Animation Performance
- **rAF-throttled split-divider resizing** ([`features/editor/components/editor-workspace.tsx`](../../features/editor/components/editor-workspace.tsx)):
  - Batched `mousemove` split-ratio updates via `requestAnimationFrame` so high-polling mice trigger at most one state/layout update per frame.
- **Reduced Monaco overlay blur radius** ([`app/globals.css`](../../app/globals.css)):
  - Reduced `backdrop-filter` blur radius on `.suggest-widget`, `.suggest-details`, and `.monaco-hover` from `20px`/`16px` to `10px`, preserving the frosted glass appearance at lower GPU compositing cost.

---

## 2. Verification & Test Results

| Check | Command | Outcome |
| :--- | :--- | :--- |
| TypeScript | `npx tsc --noEmit` | **Passed** (0 errors) |
| ESLint | `npm run lint` | **Passed** (0 errors, 0 warnings) |
| Frontend Unit & Integration Tests | `npm test` (Vitest) | **Passed** (29/29 test files, 270/270 tests, `49.37 s`) |
| Rust Typecheck | `cargo check --manifest-path src-tauri/Cargo.toml` | **Passed** (`Finished dev profile [optimized + debuginfo]`) |
| Rust Formatting | `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` | **Passed** (0 diffs) |
| Rust Unit Tests | `cargo test --manifest-path src-tauri/Cargo.toml` | **Blocked in environment** (MSVC `link.exe` not in PATH) |
| Next.js Static Export / Tauri Build | `npm run build` / `npm run tauri build` | **Not run** (`npm run build` excluded per user instruction) |

---

## 3. Before-and-After Measurements & Runtime Validation Status

- **Deterministic Code-Level Improvements Verified:**
  - Workspace close post-cleanup artificial delay: **2,000 ms → 0 ms** (plus **150 ms → 0 ms** on open).
  - Explorer `FileTreeNode` per-keystroke `useEditor()` re-render coupling: **eliminated** via `useDirtyPaths()`.
  - `CommandProvider` per-keystroke/selection re-render coupling: **eliminated** via `<CommandRegistrar />`.
  - `IntelliSenseService.extractDocumentSymbols`: **O(lines) per keystroke → O(1) cache hit** when `model.getVersionId()` is unchanged.
  - PTY read buffer size: **4,096 B → 16,384 B** per read/IPC emit.
- **Runtime Metrics Requiring Local Tauri/WebView2 Profiling:**
  - Cold/warm startup TTI, post-optimization `out/` chunk sizes, React Profiler flamegraphs, live memory/CPU under continuous terminal output, and 30–60 min idle heap snapshots could not be measured in this non-GUI environment (and `npm run build` was not run).
  - Run the local benchmark suite from [`docs/performance/baseline-audit.md`](./baseline-audit.md) after `npm run tauri build` to record live desktop numbers.

---

## 4. Remaining Bottlenecks, Risks & Future Optimizations

1. **Sequential Rust workspace search (`fs_search_workspace`):** Still single-threaded across files; adding `rayon` or bounded worker threads in `src-tauri` can speed up searches in 10k+ file repos.
2. **Eager icon definitions (`simple-icons.ts`):** Still imports ~60+ icons eagerly via `IconThemeProvider`; lazy-loading icon packs on demand can further trim initial JS parse time.
3. **In-memory `fsWatcher` stub (`lib/watcher.ts`):** Currently a no-op stub; integrating Rust `notify` with debounced batched events will enable automatic external change detection without manual refresh.
4. **Risks:**
   - Debounced `updateContent` (`180 ms`) means `document.content` in React state trails the live Monaco buffer by up to 180 ms while typing; `saveDocument` and `handleSaveAs` already read directly from `ModelService.getModel()`, mitigating stale-save risk.
   - Run `npm run build`, `cargo test`, and `npm run tauri build` in a full MSVC-equipped local environment before release.
