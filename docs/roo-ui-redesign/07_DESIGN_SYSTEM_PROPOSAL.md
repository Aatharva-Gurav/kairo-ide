# 07 — Design System Proposal (Stage 0 — Not Implemented)

*Proposal only. No CSS files or dependencies were modified in Stage 0.*

---

## 1. Visual Direction

Move Roo away from legacy **VS Code extension styling** (`#007fd4` blue focus rings, sharp `4px` corners, flat `#1e1e1e` surfaces, heavy horizontal dividers) toward a **calm, modern Kairo AI workspace** inspired by Manus's clarity and task-first ergonomics:
- Layered neutral surfaces with subtle hairline borders instead of heavy divider lines.
- Generous breathing room inside cards, rounded corners (`8px–12px` for cards/composer, `6px` for controls).
- Unified **`lucide-react`** iconography (gradually retiring mixed codicon usage inside redesigned chrome while keeping `@vscode/codicons` installed until fully replaced).
- Full **dark (default) and light** parity strictly isolated inside `integrations/roo-ui/src/kairo-theme.css`.

---

## 2. Token Mapping Strategy (Preserving All 102 `--vscode-*` Variables)

Keep all 102 `--vscode-*` custom properties in `kairo-theme.css` so unmodified third-party/provider subcomponents never break. Refine their **values** plus semantic shadcn tokens:

| Token Role | Dark Mode (Proposed) | Light Mode (Proposed) | Usage |
|---|---|---|---|
| Canvas Background (`--vscode-sideBar-background` / `--background`) | `#111113` (soft obsidian) | `#f8f9fa` | Primary iframe backdrop |
| Elevated Surface (`--vscode-editor-background` / `--card`) | `#18181b` | `#ffffff` | Composer, tool cards, modals |
| Subtle Surface (`--vscode-sideBarSectionHeader-background`) | `#1f1f23` | `#f1f3f5` | User prompt bubble, nested sections |
| Hairline Border (`--vscode-panel-border` / `--border`) | `rgba(255,255,255,0.08)` | `rgba(0,0,0,0.08)` | Soft separation |
| Primary Text (`--vscode-foreground`) | `#e4e4e7` | `#18181b` | Body prose, headings |
| Secondary Text (`--vscode-descriptionForeground`) | `#a1a1aa` | `#52525b` | Metadata, timestamps |
| Primary Accent (`--vscode-button-background` / `--primary`) | Kairo accent aligned (`#2563eb` or existing Kairo primary token) | `#1d4ed8` | Send button, Approve CTA, active ring |
| Semantic Success / Warning / Error | `#22c55e` / `#f59e0b` / `#ef4444` (soft 12% bg tints) | `#16a34a` / `#d97706` / `#dc2626` | Status pills, diffs, errors |
| Radius (`--radius`) | `0.5rem` (`8px`), composer `0.75rem` (`12px`) | Same | Modern card feel |

*(Note: Verify WCAG AA ≥ 4.5:1 contrast for all text/background pairs during Stage 1.)*

---

## 3. Typography & Spacing Rhythm

- **Sans:** Existing system stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`) — zero extra font bundle weight.
- **Mono:** Existing monospace stack for code, diffs, terminal output, and token metrics.
- **Scale:** `11px` metadata/pills, `12px` compact tool headers & code, `13px` base UI & chat prose, `14–16px` view headers & hero greeting.
- **Spacing:** `4px` base grid; `8px` tight control gap; `12px` card padding; `16px` section rhythm.

---

## 4. Motion & Accessibility

- Respect `prefers-reduced-motion: reduce` for all collapsible/fade/transition effects.
- Preserve visible `:focus-visible` outlines on every interactive element, button, tab, and dialog control.
- Ensure icon-only buttons in the narrow top bar carry `aria-label` + tooltip.
- Ensure no text or tool output triggers horizontal page overflow on narrow (`300px–360px`) sidebars.
