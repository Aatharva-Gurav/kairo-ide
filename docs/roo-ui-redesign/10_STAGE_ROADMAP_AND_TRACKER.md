# 10 — Stage Roadmap and Tracker

| Stage | Title | Status |
|---|---|---|
| **Stage 0** | Audit, Research & Transformation Blueprint | **COMPLETED** |
| **Stage 1** | Design Tokens & In-Iframe Navigation Shell | **COMPLETED — USER VERIFIED** |
| **Stage 2** | Home / New Task Launchpad & Unified Composer | **COMPLETED — USER VERIFIED** |
| **Stage 3** | Active Task Workspace & Execution Visibility | **COMPLETED — USER APPROVED** |
| **Stage 4** | History & Task Management Redesign | **NEEDS VERIFICATION** *(automated checks passed; live desktop UI check pending)* |
| **Stage 5** | Grouped Settings & Capability Views (`Modes`, `MCP`, `Skills`, `Worktrees`) | **NOT STARTED** |
| **Stage 6** | Responsiveness, Accessibility, Performance & Full Regression Sign-off | **NOT STARTED** |

---

## Stage Details

### Stage 0 — Audit, Research & Transformation Blueprint
- **Status:** `AUDIT COMPLETE — PENDING USER REVIEW`
- **Objective:** Research Manus references, audit Roo UI & Kairo integration, assign `ROO-FUNC-*` IDs, establish baseline checks, and produce redesign blueprint.
- **Exit Condition:** User reviews `11_FINAL_STAGE_0_REPORT.md`, `01_MANUS_REFERENCE_AUDIT.md`, `03_FUNCTIONALITY_TRACEABILITY_MATRIX.md`, and `05_PROPOSED_INFORMATION_ARCHITECTURE.md`, and approves Stage 1.

### Stage 1 — Design Tokens & In-Iframe Navigation Shell
- **Status:** `COMPLETED (PENDING MANUAL UI CHECK)` — automated checks (`check-types`, `build:roo-ui`, `verify:roo-ui`, `npm test`, `npm run lint` baseline match, 102/102 `--vscode-*` variables) all passed. Live desktop UI matrix requires user visual inspection inside running Kairo IDE.
- **Files Changed:** `integrations/roo-ui/src/kairo-theme.css`, `integrations/roo-ui/src/App.tsx`, `integrations/roo-ui/src/components/common/WorkspaceTopBar.tsx`, rebuilt `public/roo-ui/*`.
- **Report:** `docs/roo-ui-redesign/12_STAGE_1_IMPLEMENTATION_REPORT.md`

### Stage 2 — Home / New Task Launchpad & Unified Composer
- **Status:** `NEEDS VERIFICATION` — automated checks (`check-types`, `build:roo-ui`, `verify:roo-ui`, `npm test`, `npm run lint` baseline match) all passed. Live desktop UI matrix pending user inspection alongside Stage 1.
- **Files Changed:** `RooHero.tsx`, `RooTips.tsx`, `HistoryPreview.tsx`, `WorktreeSelector.tsx`, `ChatView.tsx` (empty-task branch only), `ChatTextArea.tsx`, `ModeSelector.tsx`, `ApiConfigSelector.tsx`, `AutoApproveDropdown.tsx`, rebuilt `public/roo-ui/*`.
- **Report:** `docs/roo-ui-redesign/13_STAGE_2_IMPLEMENTATION_REPORT.md`

### Stage 3 — Active Task Workspace & Execution Visibility
- **Status:** `NEEDS VERIFICATION` — automated checks (`check-types`, `build:roo-ui`, `verify:roo-ui`, `npm test`, `npm run lint` baseline match) all passed. Live desktop UI matrix & screenshots pending user review.
- **Files Changed:** `TaskHeader.tsx`, `TodoListDisplay.tsx`, `ReasoningBlock.tsx`, `CommandExecution.tsx`, `TerminalOutput.tsx`, `McpExecution.tsx`, `FileChangesPanel.tsx`, `QueuedMessages.tsx`, `WarningRow.tsx`, `ErrorRow.tsx`, `ChatView.tsx` (active-task wrapper & approval bar only), rebuilt `public/roo-ui/*`.
- **Report:** `docs/roo-ui-redesign/14_STAGE_3_IMPLEMENTATION_REPORT.md`

### Stage 4 — History & Task Management Redesign
- **Status:** `NEEDS VERIFICATION` — automated checks (`check-types`, `build:roo-ui`, `verify:roo-ui`, `npm test`, `npm run lint` baseline match) all passed. Live desktop UI check pending before Stage 5 starts.
- **Files Changed:** `HistoryView.tsx`, `TaskItem.tsx`, `TaskItemFooter.tsx`, rebuilt `public/roo-ui/*`.
- **Report:** `docs/roo-ui-redesign/15_STAGE_4_IMPLEMENTATION_REPORT.md`

### Stage 5 — Grouped Settings & Capability Views
- **Status:** `NOT STARTED`
- **Objective:** Group the 16 `SettingsView` sections into 5 clear categories, add responsive narrow-width switcher, and polish `ModesView`, `McpView`, `SkillsSettings`, and `WorktreesView` without altering provider/config logic.
- **Files Likely to Change:** `src/components/settings/SettingsView.tsx`, `src/components/modes/ModesView.tsx`, `src/components/mcp/McpView.tsx`, `src/components/settings/SkillsSettings.tsx`, `src/components/worktrees/WorktreesView.tsx`.
- **Dependencies:** Stage 1.
- **Preserved IDs:** `ROO-FUNC-014`–`021`, `028`, `031`.
- **Acceptance Criteria:** All 16 settings sections accessible, searchable, dirty-state guarded, and verified with `providers/*` untouched.

### Stage 6 — Responsiveness, Accessibility, Performance & Regression Sign-off
- **Status:** `NOT STARTED`
- **Objective:** Audit narrow (`300–360px`), medium (`480px`), and expanded (`800px+`) widths, keyboard/focus/contrast/reduced-motion, long-conversation scrolling, and verify all 32 `ROO-FUNC-*` IDs.
- **Acceptance Criteria:** Zero functional regressions across all `ROO-FUNC-001` through `ROO-FUNC-032`; `check-types`, `npm test`, and `verify:roo-ui` green; no new lint errors over Stage 0 baseline.
