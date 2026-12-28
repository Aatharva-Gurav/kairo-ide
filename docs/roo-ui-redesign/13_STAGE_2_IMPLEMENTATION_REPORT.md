# 13 — Stage 2 Implementation Report: Home Launchpad & Unified Composer

**Stage Status:** `NEEDS VERIFICATION` *(All automated checks passed; live Kairo desktop manual verification pending user inspection alongside Stage 1)*  
**Stage 1 Gate Status:** `NEEDS VERIFICATION` *(User explicitly approved Stage 2 plan and noted: "i will check after stage 2 is complete")*  
**Date:** 2026-12-25  
**Scope:** Strictly `integrations/roo-ui/src/` home launchpad + shared composer components + rebuilt `public/roo-ui/` + Stage 2 docs. Zero edits to `src-tauri/`, `integrations/roo-runtime-host/`, `features/roo-ui/`, `package.json`, `vite.config.ts`, `providers/*`, or Stage 3 active-task components.

---

## 1. Stage Objective
Transform Roo's empty-task home screen into a calm, Manus-inspired Kairo AI task launchpad and redesign the shared `ChatTextArea` composer into a unified, elevated card with a horizontal bottom toolbar — preserving 100% of existing Roo controls, handlers, state, and active-task compatibility.

---

## 2. Stage 1 Approval Status
- Stage 1 remains marked `NEEDS VERIFICATION` (not silently marked `COMPLETED`).
- User explicitly approved `implementation_plan_stage_2.md` and elected to perform Stage 1 + Stage 2 live desktop checks together after Stage 2 completes.

---

## 3. Pre-Implementation Findings
- `ChatTextArea.tsx` floated 4 action buttons (`Image`, `Enhance Prompt`/`Cancel`, `Queue Message`, `Send`/`Stop`) in a cramped vertical column inside the textarea with a `delay-750 duration-1000` fade.
- `ChatTextArea.tsx`, `ModeSelector.tsx`, `ApiConfigSelector.tsx`, `AutoApproveDropdown.tsx`, and `WorktreeSelector.tsx` all had hardcoded dark-only `rgba(255,255,255,...)` borders/hovers that were invisible or broken in light mode.
- `ApiConfigSelector.tsx` and `WorktreeSelector.tsx` still used `codicon-check`, `codicon-pin`, and `codicon-settings-gear`.

---

## 4. Before / After Design Overview
- **Home Launchpad:** Replaced bouncing hover hero, dashed line, and sun blur with a calm **Kairo AI** icon/heading + concise `@` / `/` hint. Contained tips in a subtle bordered panel. Refined recent tasks header and compact spacing. Centered expanded content cleanly at `max-w-[680px]`.
- **Unified Composer:** Replaced flat textarea + vertical floating button stack with a single elevated `rounded-[12px]` card featuring a subtle focus ring (`border-vscode-focusBorder ring-1 ring-vscode-focusBorder/35`) and a single cohesive horizontal bottom toolbar.

---

## 5. Component Changes

### Home Screen
- **`RooHero.tsx`:** Crisp `Sparkles` mark + `Kairo AI` heading + concise `@` / `/` keyboard hint; zero bounce animations or gradients.
- **`RooTips.tsx`:** Preserved exact `chat:about`, `rooTips.customizableModes.*`, `rooTips.modelAgnostic.*`, `chat:docs` keys, `buildDocLink` URLs, and `taskHistory.length < 6` visibility condition; styled in a clean hairline-bordered card.
- **`HistoryPreview.tsx`:** Preserved `useTaskSearch`, `useGroupedTasks`, `groups.slice(0, 4)`, `TaskGroupItem` (`variant="compact"`), and `switchTab("history")`; refined uppercase header and spacing.
- **`WorktreeSelector.tsx`:** Preserved `listWorktrees`, `switchWorktree`, `CreateWorktreeModal`, `handleSettingsClick`, and `!isGitRepo || worktrees.length <= 1` guard; replaced hardcoded dark-only hovers with semantic tokens and `codicon-settings-gear` with `lucide-react` `Settings`.
- **`ChatView.tsx` (empty-task branch only):** Centered `!task` scroll area and `WorktreeSelector` at `max-w-[680px] mx-auto`; balanced padding and `VersionIndicator` placement. Zero edits to active-task branch, `Virtuoso`, `TaskHeader`, `FileChangesPanel`, `QueuedMessages`, or approval bar.

### Unified Composer & Controls
- **`ChatTextArea.tsx`:**
  - Elevated rounded card with semantic border/focus/drag-over states.
  - Preserved `highlightLayerRef` + `DynamicTextArea` exact alignment (`px-3 pt-3 pb-2`, matching font/size/line-height), `@` mentions, `/` commands, `usePromptHistory`, paste/drag-drop images (max 20), `Thumbnails`, `Enter`/`Shift+Enter`, `isEditMode` + `Escape`.
  - Moved `Attach Image`, `Enhance Prompt` (or `Cancel` in edit mode), `Queue Message` (when streaming + has input + `onEnqueueMessage`), `Stop TTS` (when `isTtsPlaying`), `IndexingStatusBadge`, and primary circular `Send`/`Stop` button into the right side of one horizontal bottom toolbar alongside `ModeSelector`, `ApiConfigSelector`, and `AutoApproveDropdown` on the left.
  - All composer tooltips use `side="top"` to avoid bottom-edge clipping; every icon-only button carries an `aria-label`.
- **`ModeSelector.tsx`:** Preserved fuzzy search, custom modes, fallback mode logic, `hasOpenedModeSelector`, and `Cmd/Ctrl + .`; updated trigger to `h-7 rounded-[6px]` semantic tokens.
- **`ApiConfigSelector.tsx`:** Preserved fuzzy search, pin/unpin, lock-across-modes, and `switchTab("settings")`; replaced hardcoded dark-only borders/hovers and replaced `codicon-check` / `codicon-pin` with `lucide-react` `Check` / `Pin`.
- **`AutoApproveDropdown.tsx`:** Preserved all permission toggles, `Select All`/`Select None`, master toggle, and settings link (zero default permission changes); aligned trigger to `h-7 rounded-[6px]` semantic tokens.

---

## 6. Files Changed
- `integrations/roo-ui/src/components/welcome/RooHero.tsx`
- `integrations/roo-ui/src/components/welcome/RooTips.tsx`
- `integrations/roo-ui/src/components/history/HistoryPreview.tsx`
- `integrations/roo-ui/src/components/chat/WorktreeSelector.tsx`
- `integrations/roo-ui/src/components/chat/ChatView.tsx` *(empty-task branch only)*
- `integrations/roo-ui/src/components/chat/ChatTextArea.tsx`
- `integrations/roo-ui/src/components/chat/ModeSelector.tsx`
- `integrations/roo-ui/src/components/chat/ApiConfigSelector.tsx`
- `integrations/roo-ui/src/components/chat/AutoApproveDropdown.tsx`
- Rebuilt `public/roo-ui/*` (via `npm run build:roo-ui`)
- Updated `docs/roo-ui-redesign/10_STAGE_ROADMAP_AND_TRACKER.md`
- Created `docs/roo-ui-redesign/13_STAGE_2_IMPLEMENTATION_REPORT.md`

---

## 7. Verification Results vs Stage 0 / Stage 1 Baseline

| Check | Command | Baseline | Stage 2 Result | Status |
|---|---|---|---|---|
| Roo Type Check | `npm --prefix integrations/roo-ui run check-types` | Exit `0` | Exit `0` (53s) | **PASS** |
| Roo Vite Build | `npm run build:roo-ui` *(outside sandbox)* | Exit `0` | Exit `0` (5,638 modules, 1m25s) | **PASS** *(pre-existing >500kB chunk warning)* |
| Asset Verification | `npm run verify:roo-ui` | Exit `0` (3 assets) | Exit `0` (3 assets) | **PASS** |
| Root Vitest | `npm test` | 30 files / 281 tests | **30 files / 281 tests passed** | **PASS** |
| Root ESLint | `npm run lint` | 2 errors, 1 warning | **2 errors, 1 warning** (identical lines) | **PASS (no new issues)** |
| Root Next.js Build | `npm run build` | Skipped | **Skipped** (per user instruction) | **SKIPPED** |

---

## 8. Security & Architecture Review
`git diff --stat -- . ':!public/roo-ui'` confirms **zero edits** to:
- `src-tauri/`
- `integrations/roo-runtime-host/`
- `features/roo-ui/`
- `package.json` / `package-lock.json`
- `integrations/roo-ui/vite.config.ts`
- `integrations/roo-ui/src/components/settings/providers/*`
- Stage 3 active-task components (`TaskHeader`, `TodoListDisplay`, `ChatRow`, `CommandExecution`, `McpExecution`, `FileChangesPanel`, `QueuedMessages`)

---

## 9. `ROO-FUNC-*` Traceability (Stage 2 Affected IDs)
- `ROO-FUNC-001` (New Task Creation) — preserved (`onSend`, `clearTask`)
- `ROO-FUNC-007` (Task Cancellation / Stop) — preserved (`onStop`)
- `ROO-FUNC-009` (Message Queueing) — preserved (`onEnqueueMessage`)
- `ROO-FUNC-014` / `015` (API Profile / Model Selector) — preserved (`ApiConfigSelector`)
- `ROO-FUNC-016` (Built-in & Custom Modes) — preserved (`ModeSelector`, `Cmd/Ctrl + .`)
- `ROO-FUNC-017` (Auto-Approve Rules & Limits) — preserved (`AutoApproveDropdown`, zero default changes)
- `ROO-FUNC-018` (Slash Commands) — preserved (`ContextMenu`, `/` trigger)
- `ROO-FUNC-021` (Git Worktrees) — preserved (`WorktreeSelector`)
- `ROO-FUNC-029` (Welcome Onboarding) — untouched (`WelcomeViewProvider`)
- `ROO-FUNC-030` (Context Mentions & Image Attachments) — preserved (`@`, `highlightLayerRef`, max 20 images, paste/drop, `Thumbnails`)

---

## 10. Pending Live Verification (Combined Stage 1 + Stage 2 Manual Check)
Inside a running Kairo desktop window, please verify:
1. **Stage 1 checks:** Dark/light toggle, no host CSS leakage, `WorkspaceTopBar` (`300px–800px`), `Chat` / `New Task` / `History` / `Tools` (all 5 items) / `Settings`, draft preservation, unsaved-changes dialog (Cancel vs Discard), `WelcomeView` hidden top bar, fixed-position dialogs.
2. **Stage 2 Home checks:** Hero clarity, `RooTips` readability (`< 6` tasks), real `HistoryPreview` task opening, `WorktreeSelector` visibility & switching.
3. **Stage 2 Composer checks (BOTH Home & Active Task):** prompt submit, `@` mention highlighting & alignment, `/` commands, image attach/paste/drop/remove/viewer (max 20), `usePromptHistory`, `Enhance Prompt`, `Queue Message`, `Stop`, `Stop TTS`, `ModeSelector` + `Cmd/Ctrl + .`, `ApiConfigSelector` (pin/lock/switch), `AutoApproveDropdown` (toggles intact).
4. **Responsiveness & Theme:** Light & dark themes (crisp borders/hovers everywhere), `300px–800px` widths with zero horizontal overflow, keyboard focus & `Escape`.

---

## 11. Next Step
All changes are left unstaged for your review. Please run the combined Stage 1 + Stage 2 live check inside Kairo IDE and share feedback / approval before **Stage 3 (Active Task Workspace & Execution Visibility)** begins.
