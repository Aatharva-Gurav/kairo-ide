# 00 — Executive Audit: Kairo IDE Roo Frontend Redesign (Stage 0)

**Status:** `AUDIT COMPLETE — PENDING USER REVIEW`  
**Date:** 2026-12-25  
**Scope:** Strictly audit, research, architecture mapping, and redesign planning. Zero application code, styles, runtime hosts, protocols, or dependencies were modified.

---

## 1. Project Overview

Kairo IDE is a cross-platform desktop IDE built with:
- **Host Shell:** Next.js 16.4.6, React 19.3.1, TypeScript 5, Tailwind CSS 4.3.5, `@base-ui/react`, `shadcn`, Monaco Editor, xterm.js, Tauri v2, Rust.
- **Embedded AI Agent UI:** Isolated **React 18.3.1** + Vite 6.3.6 + Tailwind CSS 4.0.0 + `@radix-ui/*` + `@vscode/codicons` + `@vscode/webview-ui-toolkit` + `styled-components` build of Roo Code's original webview UI (`integrations/roo-ui/`), built to `public/roo-ui/` and mounted inside a same-origin `<iframe>` managed by `features/roo-ui/components/roo-iframe-host.tsx`.
- **AI Runtime & Security Layer:** Node.js extension host (`integrations/roo-runtime-host/`) orchestrated by Rust (`src-tauri/src/roo/`), with validated IPC commands, native workspace-guarded filesystem/terminal tools, and a trusted UI bridge for clipboard/dialog operations.

---

## 2. Audit Scope

- Publicly accessible **Manus** iOS App Store listing and official `manus.im` product documentation.
- Recursive inventory of `integrations/roo-ui/src/` (root, chat, history, settings, MCP, modes, worktrees, welcome, common, UI primitives).
- Theme & styling layer (`integrations/roo-ui/src/kairo-theme.css`, `integrations/roo-ui/src/index.css`, `integrations/roo-ui/vite.config.ts`).
- Host integration (`features/roo-ui/components/roo-ai-panel.tsx`, `roo-iframe-host.tsx`, `services/roo-bridge.ts`, `services/roo-runtime.service.ts`).
- Backend IPC & runtime layer (`src-tauri/src/roo/commands.rs`, `integrations/roo-runtime-host/`).
- Baseline checks (excluding `npm run build` per explicit instruction).

---

## 3. Main Findings

1. **No Internal Top-Level Navigation in Roo UI (`App.tsx`):**
   - `App.tsx` only switches between `"chat" | "history" | "settings"` via parent/host messages (`action: "switchTab" | "chatButtonClicked" | "settingsButtonClicked" | "historyButtonClicked"`), with `WelcomeView` gated on `showWelcome`.
   - Meanwhile, Kairo's `RooSidebarView` (`features/roo-ui/components/roo-ai-panel.tsx`) only renders a compact runtime status strip (status badge, Stop Runtime, Restart Runtime) with **no** navigation buttons to reach History, Settings, New Task, MCP, Modes, Skills, or Worktrees inside the panel itself.
2. **High-Value Features Buried Inside `SettingsView.tsx`:**
   - `SettingsView.tsx` contains **16 sections**: `providers`, `autoApprove`, `slashCommands`, `skills`, `checkpoints`, `notifications`, `contextManagement`, `terminal`, `modes`, `mcp`, `worktrees`, `prompts`, `ui`, `experimental`, `language`, `about`.
   - Full sub-views (`ModesView`, `McpView`, `WorktreesView`, `SkillsSettings`) are nested inside Settings rather than surfaced as first-class workspace/agent destinations.
3. **Strong Isolation & Architecture Must Be Preserved:**
   - React 19 (Kairo host) and React 18 (Roo iframe) are cleanly separated by an `<iframe>` boundary and a versioned `postMessage` envelope (`KAIRO_ROO_BRIDGE_PROTOCOL`, `KAIRO_ROO_BRIDGE_VERSION`) validated on `event.source` and `event.origin`.
   - `ChatView` is intentionally **never unmounted** (`isHidden={tab !== "chat"}`) so draft input, `sendingDisabled`, `clineAsk`, and scroll state survive tab switches.
4. **VS Code Legacy Visual Language:**
   - `kairo-theme.css` faithfully maps 102 `--vscode-*` variables, which makes the UI feel like an embedded VS Code extension panel rather than a modern, calm, task-oriented Kairo AI workspace.
   - Mixed iconography (`@vscode/codicons`, `lucide-react`, `@radix-ui/react-icons`, `react-icons`) and `@vscode/webview-ui-toolkit` web components create visual inconsistency.
5. **Pre-existing Lint Issues (Unrelated to Stage 0):**
   - `npm run lint` reports 2 errors (`react-hooks/set-state-in-effect` in `components/ui/sidebar.tsx:100` and `features/roo-ui/components/roo-interaction-host.tsx:64`) and 1 warning (`SIDEBAR_WIDTH` unused in `components/ui/sidebar.tsx:22`).

---

## 4. Most Important UX Problems

1. **Discoverability Gap (P0):** Users cannot easily switch between Chat, New Task, History, MCP, Modes, Worktrees, Skills, and Settings from an obvious in-panel navigation rail or header.
2. **Flat Hierarchy for Active Agent Execution (P0):** Tool blocks, API request metrics, command outputs, diffs, todos, and approvals share a dense VS Code-style stream without a calm, Manus-inspired task/plan framing.
3. **Settings Overload (P1):** Operational agent features (MCP servers, Modes, Skills, Git Worktrees, Slash Commands) are mixed together with configuration (Language, About, Experimental, Notifications).
4. **Desktop Narrow-Panel Ergonomics (P1):** Inside a resizable right sidebar, `SettingsView`'s `w-48` tab list collapses aggressively and the home screen (`ChatView` empty state) mixes `RooHero`, `RooTips`, `HistoryPreview`, and `WorktreeSelector` with limited visual calm.

---

## 5. Overall Redesign Opportunity

Transform Roo's presentation inside `integrations/roo-ui/` into a **Manus-inspired, desktop-native AI Task Workspace** that:
- Preserves **100% of Roo's React 18 runtime, `App.tsx` mounted `ChatView` invariant, `ExtensionStateContext`, `vscode.postMessage` contracts, iframe security boundary, and Rust tool bridge**.
- Introduces a clean, compact, Kairo-native top/rail navigation system inside the iframe so **New Task**, **History**, **Workspace Tools (Modes / MCP / Skills / Worktrees)**, and **Settings** are immediately reachable without altering Kairo's host protocol.
- Elevates the **Active Task experience** with clearer step/todo visibility, calmer surface hierarchy, unified `lucide-react` iconography, and polished composer ergonomics.
- Adapts design tokens in `kairo-theme.css` to harmonize with Kairo's dark/light palette while remaining 100% isolated inside the iframe.

---

## 6. Architectural Constraints (Non-Negotiable)

- **Zero Functional Regressions:** Every existing Roo feature receives a stable `ROO-FUNC-*` ID in `03_FUNCTIONALITY_TRACEABILITY_MATRIX.md` and must be preserved across all future stages.
- **Keep React 19 / React 18 Isolation:** Do not merge `integrations/roo-ui/` into Next.js. Build output stays `public/roo-ui/`.
- **Keep `ChatView` Always Mounted:** Never conditionally unmount `ChatView` when switching views.
- **No Unapproved Backend/Protocol Changes:** Do not alter `src-tauri/src/roo/*`, `integrations/roo-runtime-host/*`, or `features/roo-ui/services/roo-bridge.ts` without explicit justification and approval.

---

## 7. Recommended Direction

Adopt a **phased, UI-layer-first redesign** inside `integrations/roo-ui/`:
1. **Stage 1:** Navigation Shell & Design Tokens (`kairo-theme.css` + compact in-iframe header/rail in `App.tsx`).
2. **Stage 2:** Home / New Task Screen & Composer (`ChatTextArea`, `RooHero`, `HistoryPreview`, `WorktreeSelector`).
3. **Stage 3:** Active Task Workspace (`TaskHeader`, `TodoListDisplay`, `ChatRow`, `CommandExecution`, `McpExecution`, `FileChangesPanel`, approval bar).
4. **Stage 4:** History & Task Management (`HistoryView`, `TaskItem`, `TaskGroupItem`, search/sort/batch dialogs).
5. **Stage 5:** Grouped Settings & Capability Views (`SettingsView`, `ModesView`, `McpView`, `SkillsSettings`, `WorktreesView`).
6. **Stage 6:** Accessibility, Responsiveness, Performance & Regression Sign-off.

---

## 8. Unavailable Research References

- No authenticated **Mobbin** account or user-provided Manus iOS screenshots/video recordings were available during Stage 0.
- All Manus observations in `01_MANUS_REFERENCE_AUDIT.md` come strictly from **public App Store listings** and **official `manus.im` documentation**. Pixel-level iOS spacing, animations, gesture curves, and bottom-sheet dimensions are marked **Unverified** rather than fabricated.
