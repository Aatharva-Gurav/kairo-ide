# Roo UI Redesign — Baseline Report (Phase 0)

**Date:** 2026-12-25  
**Scope:** Baseline before Phase 1–8 changes (no visual changes in Phase 0).

---

## Automated Baseline Results

| Check | Command | Result | Details |
|---|---|---|---|
| Roo Type Check | `npm --prefix integrations/roo-ui run check-types` | **PASS** (exit `0`) | 2m 2s |
| Root Vitest | `npm test` | **PASS** (exit `0`) | **30 files / 281 tests passed** (85.84s) |
| Root ESLint | `npm run lint` | **2 errors, 1 warning** (pre-existing) | See exact locations below |
| Root Next.js Build | `npm run build` | **SKIPPED** | Explicitly skipped per user instruction |
| Roo Test Runner Setup | `vitest.config.ts`, `src/setupTests.ts`, `vite@6.4.6` | **ADDED** | Full 111+ test run recorded at final Phase 8 gate |

---

## Pre-existing ESLint Issues (Not Introduced by Redesign)

1. `components/ui/sidebar.tsx:22:7` — Warning: `'SIDEBAR_WIDTH' is assigned a value but never used` (`@typescript-eslint/no-unused-vars`).
   - *Proposed fix:* Export or remove unused constant `SIDEBAR_WIDTH`.
2. `components/ui/sidebar.tsx:100:11` — Error: `Calling setState synchronously within an effect can trigger cascading renders` (`react-hooks/set-state-in-effect`).
   - *Proposed fix:* Lazy-initialize `_setSidebarWidth` via `useState(() => ...)` or hydrate via `useSyncExternalStore` / async callback.
3. `features/roo-ui/components/roo-interaction-host.tsx:64:5` — Error: `Calling setState synchronously within an effect can trigger cascading renders` (`react-hooks/set-state-in-effect`).
   - *Proposed fix:* Key the dialog form body by `pending.id` (resetting local `inputValue` and `selectedMany` via React remount instead of `useEffect`). *(Not edited here because `features/` is outside allowed write scope.)*

---

## Reference Screenshot Note

`docs/roo-ui-redesign/refs/` was empty / missing prior to Phase 0. Per user instruction, public web design research on the Manus AI iOS app (App Store listing and `manus.im` docs) informed the calm single-screen navigation, composer card, bottom sheets, step progress rows, and inset grouped Settings design, using the neutral light/dark palette tokens specified by the user. Exact pixel screenshots of live Kairo rendering at 300px, 420px, and 800px are verified manually inside the Kairo desktop app.
