# 05 — Proposed Information Architecture (Unapproved Proposal — Stage 0)

> [!IMPORTANT]
> All navigation proposals below are **Stage 0 recommendations awaiting user approval**. Zero implementation has occurred.

---

## 1. Design Principle

Instead of stretching a mobile bottom tab bar across a desktop IDE or cramming a wide left sidebar inside Kairo's ~320–480px right AI panel, introduce a **slim, persistent in-iframe Workspace Header** (`h-10`, compact icons + clear labels/tooltips) right below Kairo's runtime status strip.

This works identically in **narrow sidebar mode** and **expanded panel mode**, and requires **zero protocol or backend changes** because it calls existing `App.tsx` `switchTab` / `setCurrentSection` / `vscode.postMessage({ type: "clearTask" })` pathways.

---

## 2. Proposed Information Architecture Tree

```text
Kairo AI Panel (Iframe)
├── Top Navigation Bar (Persistent when !showWelcome)
│   ├── Brand / Current View Context (left)
│   ├── New Task (+)                     → clearTask / switchTab("chat") [ROO-FUNC-001]
│   ├── History (Clock)                  → switchTab("history")            [ROO-FUNC-012]
│   ├── Capabilities / Tools (Dropdown)  → switchTab("settings", section)
│   │   ├── Modes                        → ModesView                     [ROO-FUNC-016]
│   │   ├── MCP Servers                  → McpView                       [ROO-FUNC-020]
│   │   ├── Skills                       → SkillsSettings                [ROO-FUNC-019]
│   │   ├── Slash Commands               → SlashCommandsSettings         [ROO-FUNC-018]
│   │   └── Worktrees                    → WorktreesView                 [ROO-FUNC-021]
│   └── Settings (Sliders/Gear)          → switchTab("settings")           [ROO-FUNC-014..028]
│
├── View: Chat (ALWAYS MOUNTED, toggled via isHidden)
│   ├── Home / New Task (!task)
│   │   ├── Compact Kairo AI Hero
│   │   ├── Recent Tasks Preview (HistoryPreview)
│   │   ├── Active Worktree Chip (if showWorktreesInHomeScreen)
│   │   ├── Optional Onboarding Tips (new users)
│   │   └── Unified Composer (ChatTextArea)
│   └── Active Task (task)
│       ├── Compact Task Header (title, status, collapsible Todo Plan, metrics popover)
│       ├── Checkpoint Warning (conditional)
│       ├── Virtualized Execution Stream (Virtuoso → ChatRow)
│       ├── File Changes Pill/Drawer (FileChangesPanel)
│       ├── Queued Messages Pills (QueuedMessages)
│       ├── Contextual Action / Approval Bar (Approve / Reject / Resume / Scroll)
│       └── Unified Composer (ChatTextArea: Mode, Profile, Auto-Approve, Attach, Send/Stop)
│
├── View: History
│   ├── Header (Back to Chat, Search, Selection Mode toggle)
│   ├── Filters (Workspace scope, Sort)
│   ├── Virtualized Grouped Task List (TaskGroupItem / TaskItem)
│   └── Batch Action Bar (Delete selected)
│
└── View: Settings (Grouped Categories, Searchable)
    ├── Search Bar (SettingsSearch)
    ├── Group: Models & Providers        → providers
    ├── Group: Agent Capabilities        → modes, skills, mcp, slashCommands, worktrees
    ├── Group: Safety & Permissions      → autoApprove, checkpoints, contextManagement
    ├── Group: Environment               → terminal, notifications, ui, language
    └── Group: System                    → prompts, experimental, about
```

---

## 3. Existing vs Relocated vs New UI Organization

| Item | Classification | Backend Changes Needed? |
|---|---|---|
| `New Task`, `Chat`, `History`, `Settings` | Existing functionality, surfaced in new in-iframe top nav | **No** |
| `Modes`, `MCP`, `Skills`, `Slash Commands`, `Worktrees` | Existing Settings sub-views, given direct `Tools` menu shortcuts | **No** |
| Grouped `SettingsView` categories (5 groups covering all 16 sections) | Reorganized UI grouping; every section preserved | **No** |
| Compact `TaskHeader` with collapsible execution checklist | Visual reorganization of existing `TaskHeader` + `TodoListDisplay` | **No** |
| Full persistent "Projects" database | **Explicitly deferred / not proposed** (uses existing Workspace + Worktrees) | Would require backend (out of scope) |

---

## 4. Core User Journeys (Proposed)

1. **Start a New Task:** Click `+ New Task` (or type in Home Composer) → select Mode/Profile inside Composer → Submit → transitions to Active Task canvas with live checklist.
2. **Monitor & Approve Active Execution:** Watch `TodoListDisplay` progress + collapsible tool cards → Approve/Reject in elevated Action Bar above composer → inspect diffs in `FileChangesPanel` or open in Monaco.
3. **Interrupt & Redirect:** Click Stop in Composer (or queue follow-up via `QueuedMessages`) → adjust prompt → Resume.
4. **Revisit Past Task:** Click `History` in top nav → search/filter → click task → returns to Active Task view with full history.
5. **Manage Capabilities:** Click `Tools` dropdown → jump straight to `MCP Servers`, `Modes`, `Skills`, `Slash Commands`, or `Worktrees` → click `Back` to return cleanly to active Chat (preserving draft state).
6. **Configure Providers / Safety:** Click `Settings` → search or pick grouped category → `checkUnsaveChanges` guards dirty edits on exit (fixing current `onDone` inconsistency).
