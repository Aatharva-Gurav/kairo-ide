# Roo Code Integration — Stage 7: Root Test Suite, Roo UI Typechecking & Dependency Consistency

**Date:** 2026-12-20  
**Scope:** Fixed **P3-1**, **P3-2**, **P3-3**, **P3-4**, and reviewed **P3-5** (`allowScripts` for `esbuild@0.25.12`).  
**Build Restriction Honored:** Did **not** run `npm run build`, `npm run tauri build`, or any installer/packaging build.  
**Uncommitted User Changes Preserved:** `integrations/roo-ui/package.json` and `integrations/roo-ui/package-lock.json` were untouched.

---

## 1. Files Modified / Added

- **[MODIFY]** [vitest.config.mts](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/vitest.config.mts) — Updated `exclude` to `["node_modules", "dist", ".next", "integrations", "src-tauri"]` (matching root `tsconfig.json:33`).
- **[MODIFY]** [integrations/roo-ui/tsconfig.json](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-ui/tsconfig.json) — Excluded `**/__tests__`, `**/*.test.{ts,tsx}`, `**/*.spec.{ts,tsx}`, `src/utils/test-utils.tsx` (imports uninstalled `@testing-library/react`), and generator-only `packages/types/src/roomodes-schema.ts` (imports uninstalled `zod-to-json-schema`, unused by UI). Zero production UI code excluded.
- **[NEW]** [integrations/roo-ui/src/types/vscode-minimal.d.ts](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-ui/src/types/vscode-minimal.d.ts) — Strictly typed ambient declaration for `LanguageModelChatSelector` (the only type imported from `"vscode"` in `integrations/roo-ui/`).
- **[NEW]** [integrations/roo-ui/src/types/anthropic-minimal.d.ts](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-ui/src/types/anthropic-minimal.d.ts) — Strictly typed ambient declaration for `Anthropic.{TextBlockParam,ImageBlockParam}` referenced by `shared/tools.ts`.
- **[MODIFY]** [integrations/roo-ui/src/components/common/CodeBlock.tsx](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-ui/src/components/common/CodeBlock.tsx) — Resolved the verified `csstype` `3.2.4` (`@types/react`) vs `3.2.3` (`styled-components@6.7.0`) mismatch with a single targeted cast to `import("styled-components").CSSObject` (no risky lockfile churn).
- **[MODIFY]** [integrations/roo-ui/src/utils/empty-browser-stub.ts](file:///c:/Users/Aatharva%20Gurav/Desktop/work/kairo-ide/integrations/roo-ui/src/utils/empty-browser-stub.ts) — Typed the 5 optional parameters on `addCustomInstructions` to match `shared/modes.ts:204-210`.

---

## 2. `esbuild` Install-Script Permission Review (`P3-5`)

- Confirmed installed version in `integrations/roo-ui/node_modules/esbuild/package.json` is **`0.25.12`**.
- The uncommitted `allowScripts` entry in `integrations/roo-ui/package.json` (`"esbuild@0.25.12": true`) and its matching `package-lock.json` update allow Vite 6's `esbuild` binary post-install check without globally enabling install scripts for other packages.
- Preserved untouched and not committed.

---

## 3. Excluded Directories & Justification

| Config | Exclusion | Reason |
| :--- | :--- | :--- |
| `vitest.config.mts` | `integrations` | Independent Node (`node --test`) and React 18 Vite packages with separate `node_modules`. Prevents scanning 3P test suites (`zod`, `cytoscape`). |
| `vitest.config.mts` | `src-tauri` | Rust crate tested via `cargo test`. |
| `integrations/roo-ui/tsconfig.json` | `**/__tests__`, `**/*.{test,spec}.{ts,tsx}`, `src/utils/test-utils.tsx` | Test runner types / `@testing-library/react` not installed in the production UI package. |
| `integrations/roo-ui/tsconfig.json` | `packages/types/src/roomodes-schema.ts` | Build-time JSON-schema generator file importing `zod-to-json-schema`; not imported by UI. |

---

## 4. Verification Results

| Check | Command | Before Stage 7 | After Stage 7 |
| :--- | :--- | :--- | :--- |
| **Root Vitest suite** | `npm test` | 163 failed / 524 files (275s) | **PASS: 30/30 files, 281/281 tests (52.4s)** |
| **Roo UI typecheck** | `npm --prefix integrations/roo-ui run check-types` | Hundreds of TS errors | **PASS: 0 errors (19s)** |
| **Root Next.js typecheck** | `npx tsc --noEmit` | PASS | **PASS: 0 errors (23s)** |
| **Roo runtime host & tools tests** | `node --test integrations/roo-runtime-host/host.test.mjs integrations/roo-runtime-host/extension-host.test.mjs integrations/roo-runtime-host/kairo-tools/kairo-tools.test.mjs integrations/roo-runtime-host/real-bundle.test.mjs` | PASS (20/20) | **PASS: 20/20 (3.5s)** |

---

*Stage 7 complete. Stopping here for review before beginning Stage 8.*
