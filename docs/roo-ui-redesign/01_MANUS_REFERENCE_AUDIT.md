# 01 — Manus iOS Reference Audit

**Date Accessed:** 2026-12-25  
**Research Policy:** Only legitimate, publicly accessible sources were consulted. No paywalls, logins, or access restrictions were bypassed. No screenshots were fabricated.

---

## 1. Source Log

| Source ID | Source | Platform | Screen / Flow Covered | Visibly Verified / Documented | Inferred | Confidence | Relevance to Kairo |
|---|---|---|---|---|---|---|---|
| `MANUS-SRC-01` | Apple App Store listing for Manus (`apps.apple.com`, via public web search) | iOS | App positioning, App Store screenshot showcase, core feature modes (Free Chat, Agent Mode, Slides, Spreadsheets, Design View, Remote Control / Manus Studio), asynchronous multi-step to-do execution | Core capability-first framing, multi-step checklist progress visibility, quick-launch `+` / mode selector, task & artifact monitoring | Exact mobile tab bar item count, exact hex codes, spacing values | Medium (text/metadata verified; raw images not directly viewed) | High — validates task/checklist framing & composer mode toggle |
| `MANUS-SRC-02` | Official Manus documentation (`manus.im` — Projects, Tasks, Skills, Agent Mode) | Web / Cross-device (informs iOS conceptual model) | Projects (workspaces), Tasks (execution units), Skills (modular workflow guides), left-hand navigation menu, Agent Mode vs Chat | Projects bundle shared instructions, files/sources, connectors, and skills; Tasks run multi-step autonomous execution asynchronously; Skills can be saved/reused per project; left-hand nav menu surfaces Skills, Projects, Tasks | Exact iOS drawer vs tab transition mechanics | High (official product docs) | Very High — maps directly onto Roo's Workspace, Modes, Skills, MCP, Tasks, and History |
| `MANUS-SRC-03` | Mobbin / User-provided iOS screenshots / Screen recordings | iOS | Pixel-level layout, motion curves, sheets, exact typography, dark/light surfaces | **Unavailable** (no Mobbin access or user-provided recordings) | None | N/A (Unverified) | Deferred — can be incorporated later if user supplies screenshots |

---

## 2. Screen & Flow Inventory

### A. Primary Entry and Navigation
- **Verified (High/Medium):**
  - Home centers on a clean conversational command interface rather than a cluttered settings dashboard.
  - Navigation exposes **Tasks**, **Projects**, and **Skills** (official web/platform IA; mirrored conceptually on mobile via drawer/tabs).
  - Quick-launch action (`+` or feature selector) lets users pick intent/mode right from the prompt surface.
- **Unverified:**
  - Exact iOS launch splash screen, exact bottom navigation tab bar labels/icons, exact gesture mechanics for opening/closing the drawer.

### B. Chat and Task Creation
- **Verified:**
  - Unified prompt composer acts as the primary launchpad.
  - Clear distinction between **Free Chat** and **Agent Mode** / specialized task modes.
- **Unverified:**
  - Exact attachment picker sheet, exact voice input placement, exact prompt-enhancement UI on iOS.

### C. Active Task Experience
- **Verified:**
  - Complex requests break down into **transparent, step-by-step checklists (to-do lists)**.
  - Users can monitor active execution, inspect tool/sub-agent progress, and review generated artifacts/outputs.
  - Asynchronous execution framing communicates clearly whether a task is running, waiting, completed, or failed.
- **Unverified:**
  - Exact iOS stop/redirect/edit sheet animation, exact collapsible tool card density, exact inline error card design.

### D. Task Management
- **Verified:**
  - Tasks are treated as durable **execution units** (not disposable chat threads) with active vs historical separation and result inspection.
- **Unverified:**
  - Exact mobile search bar placement, swipe-to-delete gestures, filter chips.

### E. Project Organization
- **Verified (Official `manus.im` docs):**
  - **Projects** act as persistent workspaces bundling instructions, files/sources, connectors/tools, and project-specific **Skills**.
- **Mapping Note for Kairo:** Kairo already has a real IDE **Workspace** (plus Git **Worktrees**), **Skills** (`SkillsSettings`), **Custom Modes** (`ModesView`), and **MCP Servers** (`McpView`). We do **not** need a new backend "Projects" database to adapt this organizational model.

### F. Supporting Screens
- **Unverified:** Exact iOS Settings layout, account screens, confirmation dialogs, and empty-state illustrations.

---

## 3. Navigation Journeys (Conceptual, Evidence-Based)

1. **Launch → New Task → Submit:** Home command surface → pick mode/intent → enter prompt → submit → transition to active task execution canvas with checklist.
2. **Active Task → Monitor → Inspect Output:** Active task view → observe step checklist & progress → expand tool/artifact outputs → review final deliverable.
3. **Return to Past Work:** Navigation menu → Tasks/History → select task → review result or resume.
4. **Workspace Capabilities:** Navigation menu → Skills / Connectors (MCP) / Projects (Workspace context) → configure → return to task canvas.

---

## 4. iOS-Native vs Product-Specific Manus Decisions

| Pattern | Type | Keep/Adapt for Kairo Desktop |
|---|---|---|
| Single-thumb bottom navigation bar | iOS-native convention | **Replace** with compact top header / collapsible icon rail (desktop ergonomics, narrow right sidebar) |
| Full-screen bottom sheets for pickers | iOS-native convention | **Replace** with Radix Popovers, Dropdown Menus, and centered Dialogs |
| Task-oriented execution framing (prompt → plan checklist → outputs) | Product-specific Manus decision | **Adopt** as the centerpiece of `ChatView` & `TaskHeader` |
| Unified clean composer with mode/action quick launcher | Product-specific Manus decision | **Adopt** for `ChatTextArea` (consolidate Mode, Model/Config, Attach, Queue/Send/Stop) |
| First-class separation of **Tasks**, **Skills**, and **Workspace/Project Context** | Product-specific Manus decision | **Adopt** by promoting existing `HistoryView`, `ModesView`, `McpView`, `SkillsSettings`, and `WorktreesView` out of buried Settings |
| Calm, low-clutter visual hierarchy | Product-specific Manus decision | **Adopt** via refined surface layers, reduced border noise, unified `lucide-react` icons |

---

## 5. Desktop Adaptation Analysis

| Manus Mobile Pattern | Usability Purpose | Desktop Equivalent | Proposed Kairo Implementation | Risks / Narrow-Panel Notes |
|---|---|---|---|---|
| Home command composer + mode selector | Fast task initiation with zero navigation friction | Centered/anchored workspace launchpad | Clean `ChatView` empty state with compact Kairo hero, recent tasks, worktree chip (if enabled), and polished composer | Keep vertically compact inside ~320–420px sidebar |
| Step-by-step checklist during execution | Trust and orientation during long autonomous runs | Pinned collapsible plan bar | Elevated, always-scannable `TodoListDisplay` integrated into `TaskHeader` | Must collapse cleanly to 1 line when narrow |
| Left navigation drawer (Tasks / Projects / Skills) | Access secondary destinations without crowding the chat | Compact icon bar or collapsible slim rail | Slim top navigation strip inside iframe (`New Task`, `Chat`, `History`, `Tools` menu for Modes/MCP/Skills/Worktrees, `Settings`) | Avoid persistent wide left rail inside a 360px right sidebar! Use top bar or popover drawer |
| Full-screen artifact viewer | Read generated outputs without chat noise | Side panel / modal / Monaco editor | Keep `FileChangesPanel` & "Open in Kairo Editor" actions; avoid duplicating Monaco | Never replace existing diff/editor bridge |
| Touch-friendly action buttons | Prevent mis-taps | Compact buttons with tooltips + keyboard shortcuts | Preserve `Cmd/Ctrl + .` mode switching, `Enter` behavior, clear hover states & `focus-visible` rings | Keep hit targets >= 28–32px on desktop |

---

## 6. Reference Limitations & Unverified Areas

- **Visual pixels unverified:** Colors, corner radii, exact typography scale, shadows, and motion timings proposed in `07_DESIGN_SYSTEM_PROPOSAL.md` are **original Kairo desktop adaptations** inspired by modern AI workspace principles — **not** claimed measurements of Manus iOS pixels.
- If the user later provides Manus iOS screenshots or a screen recording, `01_MANUS_REFERENCE_AUDIT.md` can be updated before or during Stage 1.
