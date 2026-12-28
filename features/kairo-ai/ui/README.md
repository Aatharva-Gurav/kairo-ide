# `@kairo-ide/ai-ui`

Isolated React 18 Vite build for the Kairo AI Assistant UI (derived from Apache-2.0 licensed Roo Code `webview-ui`, base commit `b867ec9145750d0ae1ff7f02d35406e9bf2a0b16`).

## Why Isolated?

- The AI UI pins **React 18.3.1** + Radix v1 + `styled-components` + `@vscode/webview-ui-toolkit` + `vscrui`.
- Kairo IDE runs **React 19.3.1** + Next.js 16 (`output: "export"`).
- Building here outputs static assets to `../../../public/kairo-ai/`, loaded via a same-origin iframe inside Kairo's dedicated AI panel (`features/kairo-ai/`).

## Commands

- `npm --prefix features/kairo-ai/ui install` — Install isolated dependencies (own `package-lock.json`).
- `npm --prefix features/kairo-ai/ui run check-types` — Typecheck isolated React 18 source.
- `npm --prefix features/kairo-ai/ui run build` — Build static assets into `public/kairo-ai/`.

See `THIRD_PARTY_NOTICES.md` and `THIRD_PARTY_NOTICES/ROO_CODE_APACHE_2.0_LICENSE` for license and attribution details.
