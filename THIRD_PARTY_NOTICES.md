# Third-Party Notices

Kairo IDE itself is licensed under the **MIT License**. Certain integrated frontend, runtime, and native components are derived from upstream open-source projects and remain subject to their respective licenses.

## Roo Code (`features/kairo-ai/ui/`, `runtime/kairo-ai-host/`, and `public/kairo-ai/`)

- **Project:** Roo Code (`RooCodeInc/Roo-Code`)
- **Upstream Repository:** https://github.com/RooCodeInc/Roo-Code.git
- **Source Commit:** `b867ec9145750d0ae1ff7f02d35406e9bf2a0b16` (v3.53.0)
- **License:** Apache License, Version 2.0
- **Full License Copy:** [THIRD_PARTY_NOTICES/ROO_CODE_APACHE_2.0_LICENSE](./THIRD_PARTY_NOTICES/ROO_CODE_APACHE_2.0_LICENSE)
- **Compiled Runtime Bundle:** `runtime/kairo-ai-host/runtime/dist/extension.js` (`14,811,952` bytes, SHA-256: `56F91DA13979FF76C3A60812EE8D0ADBE9E2DF9ACCC7795C76F3795BFF8916CF`). See `runtime/kairo-ai-host/runtime/PROVENANCE.md`.
- **Modifications for Kairo IDE (Apache-2.0 §4(b)):**
  - `features/kairo-ai/ui/src/utils/vscode.ts` — Replaced `acquireVsCodeApi()` transport with Kairo's versioned `kairo-ai-bridge` v1 iframe `postMessage` adapter and inbound `roocode://` normalization.
  - `features/kairo-ai/ui/src/kairo-theme.css` — Added `--vscode-*` CSS custom property compatibility mappings (light & dark themes) synced with Kairo IDE.
  - `features/kairo-ai/ui/src/index.tsx` — Imported `kairo-theme.css` and initialized theme class from URL/parent message.
  - `features/kairo-ai/ui/index.html` — Updated `<title>` to `Kairo AI`.
  - `features/kairo-ai/ui/src/components/welcome/KairoHero.tsx` — Replaced visible Roo hero logo/wordmark with Kairo logo and branding while preserving layout.
  - `features/kairo-ai/ui/src/i18n/locales/**` — Rebranded user-facing UI strings across all 18 locales to Kairo AI.
  - `features/kairo-ai/ui/src/utils/docLinks.ts`, `About.tsx`, `ErrorBoundary.tsx`, `ChatRow.tsx`, `Announcement.tsx` — Updated external links and announcements to Kairo IDE.
  - `features/kairo-ai/ui/shared/modes.ts` & `shared/package.ts` — Browser-safe stubs for compilation inside the isolated Vite frontend.
  - `features/kairo-ai/ui/vite.config.ts`, `tsconfig.json`, `vitest.config.ts` — Configured standalone relative-path static build into `../../../public/kairo-ai` and renamed internal aliases (`@kairo-shared/*`, `@kairo-ai/*`).
  - `runtime/kairo-ai-host/vscode-shim/` — Minimal standalone VS Code API shim adapted from `packages/vscode-shim/` (replaced plaintext `FileSecretStorage` with `BridgeSecretStorage`).
  - `runtime/kairo-ai-host/extension-host.mjs` — Extension-host loader adapted from `apps/cli/src/agent/extension-host.ts`.
  - All modified Roo files carry an Apache-2.0 modification header comment.

## ripgrep (`runtime/kairo-ai-host/runtime/bin/rg.exe`)

- **Project:** ripgrep (`BurntSushi/ripgrep`)
- **Version:** `15.0.0` (`rev 3a612f88b8`)
- **License:** Dual-licensed under **MIT License** or **Unlicense** (at user's option).
- **Source in dev packaging:** Signed x64 binary copied from Visual Studio 18 Community (`Common7\IDE\CopilotCli\rg.exe`).

## Rust `keyring` Crate (`src-tauri/Cargo.toml`)

- **Project:** `keyring` (`open-source-cooperative/keyring-rs`)
- **Version:** `3.6.3`
- **License:** Dual-licensed under **MIT OR Apache-2.0**.
- **Usage:** Persistent OS-keychain storage (`windows-native`, `apple-native`, `sync-secret-service`).

## Node.js Runtime (Release CI Staging)

- **Project:** Node.js (`nodejs/node`)
- **Tested Version:** `v26.15.0` (x64)
- **License:** **MIT License** (and bundled OpenSSL/V8/libuv notices included in official Node.js distribution).
- **Note:** Release CI should stage the verified `node.exe` / `node` binary alongside `kairo-ai-host/host.mjs` (not committed to Git due to ~95 MB binary size).

## Transitive Open-Source Dependencies

The isolated `features/kairo-ai/ui/` package bundles third-party libraries including React, React DOM, Radix UI, Lucide Icons, Shiki, Mermaid, KaTeX, react-markdown, styled-components, `@vscode/codicons`, `@vscode/webview-ui-toolkit`, `vscrui`, Tailwind CSS, i18next, and Zod. Refer to `features/kairo-ai/ui/package.json` and `features/kairo-ai/ui/package-lock.json` for exact versions and licenses.
