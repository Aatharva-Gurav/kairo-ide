# 06 — Screen-by-Screen Redesign Blueprint

*Plan only — zero implementation code in Stage 0.*

---

## 1. Persistent Workspace Header (New Presentational Shell inside `App.tsx`)
- **Current State:** No in-iframe top navigation bar. Navigation requires parent messages that have no buttons in `RooSidebarView`.
- **Proposed Direction:** Slim `h-10` sticky header rendered inside `App.tsx` when `!showWelcome`, containing: View title/back context, `+ New Task`, `History`, `Tools` dropdown (`Modes`, `MCP`, `Skills`, `Slash Commands`, `Worktrees`), and `Settings`.
- **Component Plan:** New presentational `WorkspaceTopBar.tsx` inside `src/components/common/`. Retain `App.tsx` tab/ref state and `ChatView` always-mounted invariant.
- **Functional Preservation:** `ROO-FUNC-001`, `012`, `016`, `018`, `019`, `020`, `021`, `028`, `031`.
- **Responsive:** Narrow (icon-only with tooltips); Medium/Expanded (icons + concise labels).
- **Risk:** Low — calls existing `switchTab` and `clearTask` message handlers. Ensure `SettingsView`'s `onDone` routes through `switchTab("chat")` for unsaved-change protection.

---

## 2. Chat — Home / Empty State (`ChatView` when `!task`)
- **Current State:** `RooHero`, `RooTips` (if `< 6` tasks), `HistoryPreview`, `WorktreeSelector`, `VersionIndicator` stacked vertically with plain spacing.
- **Proposed Direction:** Calm Manus-inspired launchpad: clean hero greeting, concise recent-task cards (`HistoryPreview`), compact worktree pill (when enabled), collapsible/subtle tips, and elevated bottom composer (`ChatTextArea`).
- **Component Plan:** Restyle `RooHero`, `RooTips`, `HistoryPreview`, `WorktreeSelector`, `VersionIndicator`. Keep `ChatView` state untouched.
- **Functional Preservation:** `ROO-FUNC-001`, `012`, `014`, `015`, `016`, `017`, `021`, `030`.
- **Responsive:** Vertically scrollable above pinned composer; never clips on short panes.
- **Risk:** Low.

---

## 3. Chat — Active Task Canvas (`ChatView` when `task`)
- **Current State:** Dense `TaskHeader`, flat `Virtuoso` message stream (`ChatRow`), inline tool blocks, `FileChangesPanel`, approval buttons, `QueuedMessages`, `ChatTextArea`.
- **Proposed Direction:**
  - **Header (`TaskHeader`):** Compact single-row task summary + status pill; **Todo Checklist (`TodoListDisplay`)** elevated as a clean collapsible plan bar; token/cost metrics tucked into a tidy popover/expandable row.
  - **Message Stream (`ChatRow`):** Clear distinction between **User prompt bubble** (subtle tinted surface), **Assistant narrative** (clean prose), **Reasoning block** (muted collapsible), and **Tool / Terminal / MCP cards** (compact header with status icon + expandable body).
  - **Approval Bar:** High-contrast, elevated sticky strip above composer when `primaryButtonText`/`secondaryButtonText` are active.
  - **File Changes & Queue:** Slim pill strips above composer (`FileChangesPanel`, `QueuedMessages`).
- **Component Plan:** Restyle `TaskHeader`, `TodoListDisplay`, `ChatRow`, `ReasoningBlock`, `CommandExecution`, `McpExecution`, `FileChangesPanel`, `QueuedMessages`, `ErrorRow`, `WarningRow`. Keep `Virtuoso`, `useScrollLifecycle`, `clineAsk`, and message reducers untouched.
- **Functional Preservation:** `ROO-FUNC-002` through `ROO-FUNC-011`, `013`, `022`, `023`, `032`.
- **Responsive:** Narrow (`< 360px`): horizontal scroll inside code/diff blocks only; zero page overflow. Expanded: constrain readable prose width while letting diffs/code breathe.
- **Risk:** **High** — `ChatView` and `ChatRow` drive streaming, approvals, and scroll locking. Test thoroughly after every change.

---

## 4. Unified Composer (`ChatTextArea`)
- **Current State:** Legacy VS Code-styled textarea surrounded by dense selectors (`ModeSelector`, `ApiConfigSelector`, `AutoApproveDropdown`, attach, send/stop).
- **Proposed Direction:** Elevated rounded card composer with soft focus ring, clean autosize textarea, compact bottom toolbar (`Mode`, `Profile/Model`, `Auto-Approve` shield, `Attach` / `@`, and primary `Send` / `Stop` / `Queue` action button).
- **Component Plan:** Restyle `ChatTextArea`, `ModeSelector`, `ApiConfigSelector`, `AutoApproveDropdown`, `Thumbnails`. Preserve `ContextMenu` (`@` mentions, `/` slash commands), `usePromptHistory`, paste/drag-drop images, and `Cmd/Ctrl + .` shortcut.
- **Functional Preservation:** `ROO-FUNC-001`, `007`, `009`, `014`, `015`, `016`, `017`, `018`, `030`.
- **Responsive:** Toolbar wraps gracefully or condenses labels to icons below `340px`.
- **Risk:** High — complex keyboard, IME, and autocomplete interactions.

---

## 5. History Screen (`HistoryView`)
- **Current State:** `VSCodeTextField` search, two selects, `Virtuoso` task list with codicons, selection mode checkbox bar.
- **Proposed Direction:** Clean task library header (search input using shadcn `Input`, workspace/sort compact selects, selection mode button), scannable task cards with timestamp, workspace badge, cost/tokens metadata, and subtask accordion.
- **Component Plan:** Restyle `HistoryView`, `TaskItem`, `TaskGroupItem`, `SubtaskRow`, `TaskItemFooter`, `DeleteTaskDialog`, `BatchDeleteTaskDialog`. Preserve `useTaskSearch` and `useGroupedTasks`.
- **Functional Preservation:** `ROO-FUNC-008`, `012`.
- **Responsive:** Single-column cards; filter dropdowns stack cleanly below `340px`.
- **Risk:** Medium.

---

## 6. Settings & Embedded Capability Views (`SettingsView`, `ModesView`, `McpView`, `SkillsSettings`, `WorktreesView`)
- **Current State:** 16 flat sidebar tabs (`w-48`, collapsing to `w-12` icons only); `ModesView`, `McpView`, `WorktreesView` buried inside Settings.
- **Proposed Direction:**
  - Group the 16 sections into 5 clear visual groups: **Models & Providers**, **Agent Capabilities**, **Safety & Permissions**, **Environment**, **System**.
  - Add responsive narrow-width category switcher (dropdown/select when `< 480px`) instead of an unlabeled `w-12` icon strip.
  - Keep `SettingsSearch` pinned at top; keep unsaved-change `AlertDialog` and Save/Discard controls clearly anchored.
  - Preserve `ApiOptions` and all 30+ provider subcomponents functionally untouched.
- **Functional Preservation:** `ROO-FUNC-014` through `021`, `028`, `031`.
- **Responsive:** Narrow: category dropdown + full-width section body. Wide: grouped sidebar + content pane.
- **Risk:** **High** — `SettingsView` holds unsaved-change caching and provider config persistence.

---

## 7. Welcome Onboarding (`WelcomeViewProvider`)
- **Current State:** Standard Roo onboarding screen.
- **Proposed Direction:** Match Kairo AI visual tokens, calm hero typography, clean card around provider setup.
- **Functional Preservation:** `ROO-FUNC-029`.
- **Risk:** Low.
