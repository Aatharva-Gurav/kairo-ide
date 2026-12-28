# 09 — Baseline Test Report (Stage 0)

**Date:** 2026-12-25  
**Git Status at Start:** Branch `main`, up to date with `origin/main`, clean working tree.  
**Constraint Honored:** `npm run build` was **NOT** executed per explicit user instruction. Checks were run one at a time.

---

## 1. Discovered Scripts

### Root (`package.json`)
- `npm run dev` — `next dev`
- `npm run build` — `next build` *(skipped per instruction)*
- `npm run lint` — `eslint`
- `npm run build:roo-ui` — `npm --prefix integrations/roo-ui run build` *(not run in Stage 0)*
- `npm run verify:roo-ui` — `node scripts/verify-roo-ui.mjs`
- `npm test` — `vitest run`

### Roo UI (`integrations/roo-ui/package.json`)
- `npm --prefix integrations/roo-ui run check-types` — `tsc --noEmit`
- `npm --prefix integrations/roo-ui run build` — `vite build` *(not run in Stage 0)*

---

## 2. Executed Checks Summary

| Check | Command | Exit Code | Result | Notes |
|---|---|---|---|---|
| Roo UI Bundle Verification | `npm run verify:roo-ui` | `0` | **PASS** | Verified 3 required assets in `public/roo-ui/` |
| Roo UI Type Check | `npm --prefix integrations/roo-ui run check-types` | `0` | **PASS** | Zero TypeScript errors (1m17s) |
| Kairo Vitest Suite | `npm test` | `0` | **PASS** | **30 test files passed (30), 281 tests passed (281)** — includes `features/roo-ui/services/roo-bridge.test.ts` (9 tests) |
| Kairo ESLint | `npm run lint` | `1` | **PRE-EXISTING FAIL** | 2 errors, 1 warning (see below) |
| Production Next.js Build | `npm run build` | — | **SKIPPED** | Explicitly prohibited by user instruction |
| Roo UI Vite Build | `npm run build:roo-ui` | — | **NOT RUN** | Stage 0 is audit-only; no source changed |
| Rust `cargo test` | `cargo test` | — | **NOT RUN** | No Rust code touched; deferred to baseline verification if requested |

---

## 3. Pre-existing ESLint Issues (Baseline — Do Not Fix in Stage 0)

1. **`components/ui/sidebar.tsx:22`** — Warning: `'SIDEBAR_WIDTH' is assigned a value but never used` (`@typescript-eslint/no-unused-vars`).
2. **`components/ui/sidebar.tsx:100`** — Error: `Calling setState synchronously within an effect can trigger cascading renders` (`react-hooks/set-state-in-effect`).
3. **`features/roo-ui/components/roo-interaction-host.tsx:64`** — Error: `Calling setState synchronously within an effect can trigger cascading renders` (`react-hooks/set-state-in-effect`).

*(Note: Expected stderr/stdout messages appear in `updater.service.test.ts`, `terminal.test.ts`, and `command-registry.test.ts` from negative-path unit tests; all 281 tests pass.)*
