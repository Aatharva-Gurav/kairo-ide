# 04 — Current Architecture and Message Flow

## 1. React & Runtime Isolation

Kairo IDE runs **two completely isolated React applications** in one desktop window:

| Layer | Location | Framework | Styling | Build Output |
|---|---|---|---|---|
| **Kairo Host Shell** | `app/`, `components/`, `features/` | Next.js 16.4.6, **React 19.3.1** | Tailwind CSS 4.3.5, `@base-ui/react`, `shadcn` | Next.js static export (`out/`) |
| **Roo Code AI UI** | `integrations/roo-ui/` | Vite 6.3.6, **React 18.3.1** | Tailwind CSS 4.0.0, `@radix-ui/*`, `kairo-theme.css` (`--vscode-*`) | `public/roo-ui/index.html`, `assets/index.js`, `assets/index.css` |

- **Why isolation matters:** Roo depends on React 18, `@radix-ui/*`, `@vscode/webview-ui-toolkit`, `styled-components`, and VS Code CSS variables. Merging it into Kairo's React 19 / Tailwind 4.3 DOM would break hooks, CSS resets, and third-party libraries.
- **Asset loading:** `RooIframeHost` renders `<iframe src="/roo-ui/index.html?theme=${initialTheme}" />`.
- **Theme sync:** `syncRooTheme()` posts `{ type: "kairo:theme", theme: "dark" | "light" }` inside the versioned bridge envelope; `kairo-theme.css` responds via `:root[data-kairo-theme="dark" | "light"]`.

---

## 2. End-to-End Message Lifecycle

```mermaid
sequenceDiagram
    participant User
    participant RooUI as Roo UI (React 18 iframe)
    participant Host as RooIframeHost (React 19)
    participant Rust as Rust Backend (src-tauri/src/roo/)
    participant Node as Node Extension Host (integrations/roo-runtime-host/)

    RooUI->>Host: window.parent.postMessage(envelope: roo-to-kairo, webviewDidLaunch)
    Host->>Host: parseRooMessageEvent (checks event.source, event.origin, protocol, version)
    alt First launch before real state arrives
        Host->>RooUI: postToRooIframe(createEmptyIdleBootstrapState())
    end
    Host->>Rust: invoke("roo_send_message", { message })
    Rust->>Node: Forward over stdio/IPC
    Node-->>Rust: ExtensionMessage (state / partial / ask / tool)
    Rust-->>Host: emit("roo://message", payload)
    Host->>RooUI: postToRooIframe(payload) (envelope: kairo-to-roo)

    User->>RooUI: Submit prompt / approve tool / switch setting
    RooUI->>Host: postMessage(envelope: roo-to-kairo)
    Host->>Rust: invoke("roo_send_message", { message })
    Rust->>Node: Execute agent / tool call
    opt Editor or UI tool requested
        Node-->>Rust: Editor/clipboard/dialog request
        Rust-->>Host: emit("roo://editor-request", request)
        Host->>Host: Handle via Monaco / Clipboard / RooInteractionHost
        Host->>Rust: invoke("roo_tool_result", { requestId, response })
    end
    opt Native filesystem mutation succeeded
        Rust-->>Host: emit("roo://fs-changed", { path })
        Host->>Host: fileExplorerRef.current.refresh()
    end
```

---

## 3. Tauri IPC Command Surface (`src-tauri/src/roo/commands.rs`)

| Command | Purpose | Security Guards |
|---|---|---|
| `roo_start` | Spawns managed Node extension host | `WorkspaceGuard`, `TerminalManager` |
| `roo_stop` | Stops managed runtime | `RooRuntimeManager` |
| `roo_send_message` | Forwards validated WebviewMessage payload | Active runtime check |
| `roo_get_status` | Returns `RooRuntimeStatus` | Read-only state |
| `roo_set_workspace` | Updates authorized workspace root | `WorkspaceGuard` |
| `roo_cancel_operation` | Cancels active task/operation | `RooRuntimeManager` |
| `roo_tool_result` | Resolves pending Monaco/clipboard/UI request | `request_id` correlation |
| `roo_health_ping` | Liveness check | `RooRuntimeManager` |
| `roo_validate_provider` | Validates provider reachability | `RooRuntimeManager` |

**Tauri Event Channels (`features/roo-ui/services/roo-runtime.service.ts`):**
- `roo://message` — Backend `ExtensionMessage` stream to iframe.
- `roo://status` — Runtime lifecycle state updates.
- `roo://editor-request` — Validated Monaco / clipboard / dialog requests.
- `roo://fs-changed` — Triggers Kairo File Explorer refresh after native FS writes.

---

## 4. Security Boundaries (Must Not Be Weakened)

1. **Iframe Source & Origin Validation (`roo-bridge.ts`):**
   - `parseRooMessageEvent` checks `event.source === expectedSource`, `event.origin === expectedOrigin`, `protocol === KAIRO_ROO_BRIDGE_PROTOCOL`, `version === KAIRO_ROO_BRIDGE_VERSION`, `direction === "roo-to-kairo"`, and non-empty string `payload.type`.
   - `postToRooIframe` passes explicit `window.location.origin` (never `"*"`).
2. **Workspace Authorization (`WorkspaceGuard` in Rust):**
   - All native filesystem and terminal operations run through Rust/Node guards scoped to the active workspace root.
3. **Trusted UI Bridge (`RooInteractionHost`):**
   - Clipboard and interactive confirmation/input dialogs execute in Kairo's trusted React 19 host (`document.body` portal), never directly from untrusted iframe code.
4. **Secret Storage (`vscode-shim/secret-storage.mjs` & `src-tauri/src/roo/secrets.rs`):**
   - API keys remain in the runtime/Rust secret boundary, not hardcoded or logged in UI state.
5. **Bootstrap Safety (`shouldPostEmptyBootstrapState`):**
   - Empty idle bootstrap state is posted **only** before real `ClineProvider` state has arrived — never overwriting live backend state.

**Redesign Implication:** All Stage 1–6 visual and navigation changes should stay strictly inside `integrations/roo-ui/src/` so none of these security or IPC boundaries are touched.

---

## 5. Build Architecture (`integrations/roo-ui/vite.config.ts`)

- `base: "./"` for relative iframe asset loading.
- `outDir: "../../public/roo-ui"`, `emptyOutDir: true`.
- `assets/index.js`, `assets/index.css`, `assets/mermaid-bundle.js` (manual chunk for `mermaid`, `dagre`, `cytoscape`).
- `scripts/verify-roo-ui.mjs` validates the 3 required assets in `public/roo-ui/`.
- Aliases: `@` / `@src` → `./src`, `@roo` → `./shared`, `@roo-code/types` → `./packages/types/src/index.ts`, `@roo-code/core/browser` → `./packages/core/src/browser.ts`.
