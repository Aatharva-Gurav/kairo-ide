# Roo Code Runtime Bundle Provenance

- **Upstream Repository:** `https://github.com/RooCodeInc/Roo-Code.git`
- **Commit Hash:** `b867ec9145750d0ae1ff7f02d35406e9bf2a0b16`
- **Version:** `3.53.0` (`roo-cline`)
- **License:** Apache-2.0 (see `THIRD_PARTY_NOTICES/ROO_CODE_APACHE_2.0_LICENSE`)
- **Build Date:** 2026-12-19
- **Toolchain:** Node `v26.15.0`, pnpm `10.8.1` (via `pnpm.cmd` `12.30.1`)
- **Bundle Output:** `runtime/kairo-ai-host/runtime/dist/extension.js`
- **File Size:** `14,811,952` bytes (verified on disk 2026-12-20; previously recorded `14,806,332` bytes before patch/re-copy — `154` files total including tiktoken WASMs, 35 tree-sitter language WASMs, esbuild-wasm, `workers/`, `bin/esbuild`, and locale files)
- **SHA-256 (`extension.js`):** `56F91DA13979FF76C3A60812EE8D0ADBE9E2DF9ACCC7795C76F3795BFF8916CF` *(previously recorded: `D283316F8F7E9835080741B049AE4B6C2211DF06C94DC4D8F2017FCD664ADE8A` — reconcile by rebuilding from pinned upstream commit in Stage 9 release prep)*
- **ripgrep Binary:** `runtime/kairo-ai-host/runtime/bin/rg.exe` (`ripgrep 15.0.0 rev 3a612f88b8`, MIT OR Unlicense). `extension-host.mjs` ensures it is linked/copied to `runtime/node_modules/@vscode/ripgrep/bin/rg.exe` at runtime if missing so fresh clones require zero committed `node_modules/`.

## Reproducible Build Commands

```powershell
# Inside clean checkout of https://github.com/RooCodeInc/Roo-Code.git @ b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
pnpm install --frozen-lockfile
pnpm --filter "@roo-code/build" --filter "@roo-code/types" --filter "@roo-code/ipc" build
pnpm --filter roo-cline bundle --production
# Copy src/dist/* -> <kairo>/runtime/kairo-ai-host/runtime/dist/
```
