# 02 — Roo Current UI Inventory

**Root:** `integrations/roo-ui/src/`  
**Framework:** React 18.3.1, Vite 6.3.6, Tailwind CSS 4.0.0, `@radix-ui/*`, `@vscode/codicons`, `@vscode/webview-ui-toolkit`, `lucide-react`, `styled-components`.

---

## 1. Current Screen Inventory

| Screen Name | Entry Point | Navigation Method | Main Components | Empty / Loading / Error States | Related Settings | Backend Dependency |
|---|---|---|---|---|---|---|
| **Loading / Hydration Gate** | App boot | `!didHydrateState` returns `null` | `App.tsx` | Parent `RooIframeHost` shows `"Loading Kairo AI…"` overlay until `onLoad` | N/A | Waits for `state` message (`didHydrateState: true`) |
| **Welcome / Onboarding** | First run / `showWelcome === true` | Conditional render in `App.tsx` | `WelcomeViewProvider.tsx`, `RooHero.tsx` | Provider configuration onboarding | `providers` | `upsertApiConfiguration` |
| **Chat — Home (Empty Task)** | Default tab `"chat"` when `!task` | Always mounted (`isHidden`) | `ChatView.tsx`, `RooHero.tsx`, `RooTips.tsx`, `HistoryPreview.tsx`, `WorktreeSelector.tsx`, `VersionIndicator.tsx`, `ChatTextArea.tsx` | Shows hero + tips (`taskHistory.length < 6`) + recent tasks preview + optional worktree selector | `showWorktreesInHomeScreen`, `providers`, `modes` | `newTask`, `showTaskWithId`, `listWorktrees` |
| **Chat — Active Task** | Default tab `"chat"` when `task` exists | Always mounted (`isHidden`) | `TaskHeader.tsx`, `CheckpointWarning.tsx`, `Virtuoso` → `ChatRow.tsx`, `FileChangesPanel.tsx`, Action Buttons bar, `QueuedMessages.tsx`, `WarningRow.tsx`, `ChatTextArea.tsx`, `ProfileViolationWarning.tsx` | Streaming partial rows, `InProgressRow`, `CondensationErrorRow`, `ErrorRow`, `CommandExecutionError` | `autoApprove`, `checkpoints`, `contextManagement`, `ui`, `notifications` | `askResponse`, `cancelTask`, `clearTask`, `queueMessage`, `condenseTaskContextRequest`, `checkpointRestore` |
| **History** | `action: "historyButtonClicked"` or `switchTab("history")` | Mounted when `tab === "history"` | `HistoryView.tsx`, `TaskGroupItem.tsx`, `TaskItem.tsx`, `SubtaskCollapsibleRow.tsx`, `SubtaskRow.tsx`, `DeleteTaskDialog.tsx`, `BatchDeleteTaskDialog.tsx`, `ExportButton.tsx`, `CopyButton.tsx`, `DeleteButton.tsx` | Search empty state, multi-select batch delete, workspace filter (`current`/`all`), 5 sort options | N/A | `showTaskWithId`, `deleteTaskWithId`, `deleteMultipleTasksWithIds`, `exportTaskWithId` |
| **Settings (16 Sections)** | `action: "settingsButtonClicked"` or `switchTab("settings")` | Mounted when `tab === "settings"` | `SettingsView.tsx` + `SettingsSearch.tsx` + 16 section views (below) | Unsaved changes `AlertDialog`, indexing opacity fade during search | All 16 sections | `updateSettings`, `upsertApiConfiguration`, `loadApiConfiguration`, `deleteApiConfiguration`, `renameApiConfiguration`, `resetState`, `importSettings`, `exportSettings` |
| **Settings → Modes (Sub-view)** | `SettingsView` tab `"modes"` | Internal tab | `ModesView.tsx`, `DeleteModeDialog.tsx` | Custom modes list + editor | `modes` | `updateCustomMode`, `deleteCustomMode`, `openCustomModesSettings` |
| **Settings → MCP (Sub-view)** | `SettingsView` tab `"mcp"` | Internal tab | `McpView.tsx`, `McpEnabledToggle.tsx`, `McpErrorRow.tsx`, `McpResourceRow.tsx`, `McpToolRow.tsx` | Disabled toggle, server error rows | `mcp` | `toggleMcpServer`, `restartMcpServer`, `deleteMcpServer`, `toggleToolAlwaysAllow`, `refreshAllMcpServers` |
| **Settings → Worktrees (Sub-view)** | `SettingsView` tab `"worktrees"` | Internal tab | `WorktreesView.tsx`, `CreateWorktreeModal.tsx`, `DeleteWorktreeModal.tsx` | Worktree list / create / delete modals | `worktrees`, `showWorktreesInHomeScreen` | `listWorktrees`, `createWorktree`, `deleteWorktree`, `switchWorktree` |
| **Global Confirmation Dialogs** | Message events | Overlay in `App.tsx` | `DeleteMessageDialog`, `EditMessageDialog`, `CheckpointRestoreDialog` | Checkpoint-aware vs plain delete/edit dialogs | `checkpoints` | `deleteMessageConfirm`, `editMessageConfirm` |

---

## 2. Core Component Inventory

| Component | Path | Category | Current Screen | Key Dependencies / State | Regression Risk | Redesign Opportunity |
|---|---|---|---|---|---|---|
| `App` | `src/App.tsx` | Stateful, Message-driven | Root | `ExtensionStateContext`, `tab`, `currentSection`, `settingsRef`, `chatViewRef` | **Critical** | Add compact in-iframe nav bar without changing `ChatView` mount invariant |
| `ChatView` | `src/components/chat/ChatView.tsx` | Stateful, Runtime-dependent | Chat | `Virtuoso`, `clineMessages`, `clineAsk`, `messageQueue`, `apiMetrics`, `latestTodos` | **Critical** | Elevate active task framing, cleaner spacing & empty state |
| `ChatTextArea` | `src/components/chat/ChatTextArea.tsx` | Stateful, Message-driven | Chat | Input text, image attachments, `ContextMenu`, `ModeSelector`, `ApiConfigSelector`, `AutoApproveDropdown`, `usePromptHistory` | **Critical** | Cleaner Manus-inspired composer hierarchy, cohesive icon toolbar |
| `TaskHeader` | `src/components/chat/TaskHeader.tsx` | Stateful, Shared | Chat | `task`, tokens, cost, `ContextWindowProgress`, `TodoListDisplay`, `TaskActions`, `handleCondenseContext` | High | Pin compact status + plan progress; reduce visual density |
| `ChatRow` | `src/components/chat/ChatRow.tsx` | Message-driven | Chat | `ClineMessage` types, `ReasoningBlock`, `CommandExecution`, `McpExecution`, `CodebaseSearchResultsDisplay`, `UpdateTodoListToolBlock`, `FollowUpSuggest`, `CheckpointSaved`, `ErrorRow` | **Critical** | Calmer cards, clearer user vs assistant vs tool hierarchy |
| `FileChangesPanel` | `src/components/chat/FileChangesPanel.tsx` | Message-driven | Chat | `fileChangesFromMessages.ts` | Medium | Integrate cleanly as a compact pill/drawer above composer |
| `QueuedMessages` | `src/components/chat/QueuedMessages.tsx` | Message-driven | Chat | `messageQueue`, `removeQueuedMessage`, `editQueuedMessage` | High | Keep visible, style as clean stacked pill bar |
| `TaskActions` | `src/components/chat/TaskActions.tsx` | Runtime-dependent | Chat | `ShareButton`, export/delete/copy actions | Medium | Cleaner icon-button group |
| `TodoListDisplay` | `src/components/chat/TodoListDisplay.tsx` | Presentation / State | Chat | `latestTodos` | Medium | Primary Manus-inspired execution checklist |
| `HistoryView` | `src/components/history/HistoryView.tsx` | Stateful, Message-driven | History | `useTaskSearch`, `useGroupedTasks`, `Virtuoso` | High | Replace `VSCodeTextField` with shadcn `Input`; clearer task rows |
| `HistoryPreview` | `src/components/history/HistoryPreview.tsx` | Stateful, Shared | Chat Home | `taskHistory` | Low | Card-based recent tasks launcher |
| `SettingsView` | `src/components/settings/SettingsView.tsx` | Stateful, Message-driven | Settings | `cachedState`, 16 sections, `SettingsSearch`, `AlertDialog` | **Critical** | Group 16 sections logically; better narrow-width layout |
| `ApiConfigManager` / `ApiOptions` | `src/components/settings/ApiConfigManager.tsx`, `ApiOptions.tsx` | Stateful, Runtime-dependent | Settings | 30+ provider subcomponents (`src/components/settings/providers/*`) | **Critical** | Preserve every provider component & field untouched |
| `ModesView` | `src/components/modes/ModesView.tsx` | Stateful, Message-driven | Settings → Modes | `customModes`, `DeleteModeDialog` | High | Surface under top-level **Tools → Modes** shortcut |
| `McpView` | `src/components/mcp/McpView.tsx` | Stateful, Runtime-dependent | Settings → MCP | `mcpServers`, `mcpEnabled` | High | Surface under top-level **Tools → MCP** shortcut |
| `WorktreesView` | `src/components/worktrees/WorktreesView.tsx` | Stateful, Runtime-dependent | Settings → Worktrees | `CreateWorktreeModal`, `DeleteWorktreeModal` | High | Surface under top-level **Tools → Worktrees** shortcut |
| `SkillsSettings` | `src/components/settings/SkillsSettings.tsx` | Stateful, Message-driven | Settings → Skills | `CreateSkillDialog` | Medium | Surface under top-level **Tools → Skills** shortcut |
| `WelcomeViewProvider` | `src/components/welcome/WelcomeViewProvider.tsx` | Stateful | Welcome | Onboarding API provider setup | High | Visual polish only; preserve onboarding logic |
| `ErrorBoundary` | `src/components/ErrorBoundary.tsx` | Shared | Root | React error boundary | Low | Keep intact |

*(Full component file list verified recursively across `src/components/chat`, `common`, `history`, `mcp`, `modes`, `settings`, `settings/providers`, `ui`, `welcome`, and `worktrees`.)*

---

## 3. Current Navigation Structure (Actual)

```mermaid
flowchart TD
    Host["Kairo Host: RooSidebarView (status strip only: Stop/Restart runtime)"] --> Iframe["Isolated Roo Iframe (App.tsx)"]
    Iframe -->|"!didHydrateState"| Null["Blank / Parent Loading Overlay"]
    Iframe -->|"showWelcome"| Welcome["WelcomeViewProvider"]
    Iframe -->|"tab === 'chat' (always mounted)"| Chat["ChatView"]
    Chat -->|"!task"| ChatHome["Empty Home: RooHero + RooTips + HistoryPreview + WorktreeSelector"]
    Chat -->|"task"| ChatActive["Active Task: TaskHeader + Virtuoso(ChatRow) + FileChangesPanel + Actions + ChatTextArea"]
    Host -.->|"action: switchTab / historyButtonClicked (no UI button in Kairo bar)"| History["HistoryView"]
    Host -.->|"action: switchTab / settingsButtonClicked (no UI button in Kairo bar)"| Settings["SettingsView (16 flat sidebar tabs)"]
    History -->|"onDone()"| Chat
    Settings -->|"onDone() / checkUnsaveChanges"| Chat
    Settings --> S1["providers"]
    Settings --> S2["autoApprove"]
    Settings --> S3["slashCommands"]
    Settings --> S4["skills"]
    Settings --> S5["checkpoints"]
    Settings --> S6["notifications"]
    Settings --> S7["contextManagement"]
    Settings --> S8["terminal"]
    Settings --> S9["modes (ModesView)"]
    Settings --> S10["mcp (McpView)"]
    Settings --> S11["worktrees (WorktreesView)"]
    Settings --> S12["prompts / ui / experimental / language / about"]
    Chat -->|"WarningRow action"| Settings
    Iframe --> Dialogs["DeleteMessageDialog / EditMessageDialog / CheckpointRestoreDialog"]
```

### Navigation Inconsistencies & Friction
1. **No visible navigation chrome** inside `RooSidebarView` or `App.tsx` to reach `History`, `Settings`, `New Task`, `Modes`, `MCP`, `Skills`, or `Worktrees`.
2. **Flat 16-item Settings list** mixes operational agent capabilities (`modes`, `mcp`, `skills`, `worktrees`, `slashCommands`) with configuration (`language`, `about`, `notifications`, `ui`).
3. **Inconsistent `onDone` / unsaved-change behavior:** `HistoryView` calls `switchTab("chat")` (checks unsaved changes); `SettingsView` calls `setTab("chat")` directly in `onDone` (bypasses `switchTab`).
4. **Mixed icon families** (`codicon`, `lucide-react`, `@radix-ui/react-icons`, `react-icons`).
5. **Narrow-panel clipping:** `SettingsView`'s `w-48` sidebar collapses into icon-only `w-12` mode with hidden labels; `VSCodeTextField` in `HistoryView` has legacy VS Code styling.
