<div align="center">

<img src="public/icon.png" alt="Kairo IDE Logo" width="108" height="108" />

# Kairo IDE

**A fast, security-hardened, cross-platform desktop code editor built with Next.js, Monaco Editor, xterm.js, and Tauri v2.**

[![License: MIT](https://img.shields.io/github/license/Aatharva-Gurav/kairo-ide?style=flat-square&color=blue)](docs/license/LICENSE)
[![Latest Release](https://img.shields.io/github/v/release/Aatharva-Gurav/kairo-ide?style=flat-square&color=0078D4)](https://github.com/Aatharva-Gurav/kairo-ide/releases)
[![GitHub Stars](https://img.shields.io/github/stars/Aatharva-Gurav/kairo-ide?style=flat-square)](https://github.com/Aatharva-Gurav/kairo-ide/stargazers)
[![GitHub Issues](https://img.shields.io/github/issues/Aatharva-Gurav/kairo-ide?style=flat-square)](https://github.com/Aatharva-Gurav/kairo-ide/issues)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-informational?style=flat-square)

[Features](#features) · [Installation](#installation) · [Development Setup](#development-setup) · [Architecture](#project-architecture) · [Documentation](#documentation)

</div>

---

## Introduction

**Kairo IDE** is an open-source desktop code editor that combines a modern, themeable React workbench with a native Rust backend powered by **Tauri v2**.

It is built for developers who want a lightweight, responsive editing environment with native filesystem performance, a real integrated PTY terminal, and strict workspace sandboxing—without heavy runtime overhead. Every filesystem and media operation is mediated by a Rust security boundary (`WorkspaceGuard` and `SensitivePathPolicy`), and the frontend also runs cleanly in browser-only development mode with automatic mock fallbacks.

---

## Screenshots

> **Screenshots coming soon.** No application screenshots are currently committed to this repository.
>
> Recommended asset locations for future additions:
> - `docs/assets/screenshots/workbench-dark.png` — Main editor, explorer, and integrated terminal view
> - `docs/assets/screenshots/split-editor.png` — 2-pane split editor with Markdown preview or hex viewer
> - `docs/assets/screenshots/settings.png` — User and workspace settings interface

---

## Features

### Code Editing
- **Monaco Editor Workbench**: Multi-tab editing with breadcrumbs, an interactive status bar (line/column, selection count, CRLF/LF endings, language mode, zoom), and a draggable in-editor Find & Replace widget (`Ctrl+F` / `Ctrl+H`).
- **2-Pane Split Views**: Split editors horizontally or vertically (`Ctrl+\`, `Ctrl+K Ctrl+\`) with draggable dividers, pane swapping, and independent pane focus.
- **Buffer Synchronization & Diffing**: Disk-to-buffer sync (`BufferSyncService`) and conflict detection (`DiffService`) that preserve line endings and undo history.
- **Specialized Viewers**: Built-in Markdown editor with live preview, Hex viewer, and safe media/binary file previews (`BinaryFileView`) streamed via the custom `asset://` protocol.
- **Quick Navigation & Formatting**: Go to Line (`Ctrl+G`), Quick Open (`Ctrl+P`), built-in language snippets (`IntelliSenseService`), JSON formatting, and a floating quick-create menu when the sidebar is collapsed.

### Workspace & File Management
- **Lifecycle-Managed Workspaces**: Explicit `OPEN`, `CLOSING`, `SWITCHING`, and `CLOSED` states with unsaved-buffer confirmation hooks, project technology detection, multi-root backend support, and recent project history.
- **Lazy-Loaded File Explorer**: In-memory directory caching, compact single-child folder folding, inline create/rename, batch rename, move modal, tree filtering (`Ctrl+F` when focused), and a 30-step undo/redo history (`ExplorerHistoryService`).
- **Drag-and-Drop**: Internal file/folder moves, explorer-to-editor opens, and external OS file/folder drops.
- **Rust-Powered Search & Replace**: Debounced workspace search executed on blocking worker threads (`spawn_blocking`) with Case Sensitive (`Alt+C`), Whole Word (`Alt+W`), Regex (`Alt+R`), include/exclude globs, and atomic multi-file replacement.

### Integrated Terminal
- **Real OS PTY Sessions**: Multi-tab and split-pane terminal powered by **xterm.js** (with Fit, Search, WebLinks, Unicode11, and optional WebGL addons) backed by ConPTY on Windows and POSIX PTYs on macOS/Linux via `portable-pty`.
- **Shell Discovery & Custom Profiles**: Automatic detection of host shells (PowerShell 7, Windows PowerShell, CMD, Git Bash, WSL, zsh, bash, fish, sh) plus validated custom shell profiles.
- **Developer Conveniences**: Clickable `file:line:col` links (`TerminalLinkProvider`), local dev-server URL detection (`DevServerDetector`), persistent panel height, maximize toggle (`Alt+F11`), and state preservation across visibility toggles (``Ctrl+` ``).

### Developer Productivity & Desktop Experience
- **Command Palette & Keybindings**: Central `CommandRegistry` with fuzzy Command Palette (`Ctrl+Shift+P`), capture-phase global keybindings, two-step chords (`Ctrl+K ...`), context-aware `when` clauses, and custom shortcut recording.
- **Scoped Settings & In-App Docs**: User- and workspace-scoped Settings (`Ctrl+,`) with search, plus built-in Documentation and Release Notes (`Help > Documentation`).
- **Themes & Icons**: 9 built-in themes (4 dark, 5 light) plus OS `system` mode with pre-hydration anti-flash initialization (`public/theme-init.js`) and cached file/folder icons.
- **Signed In-App Updates**: Built-in update checks, download progress tracking, and Minisign signature verification via `tauri-plugin-updater`.
- **Optional Cloud Auth**: Optional Supabase authentication and onboarding wizard with automatic **Offline Mode** fallback when unconfigured.

---

## Release Notes

### `v0.1.1` (since [`v0.1.0`](https://github.com/Aatharva-Gurav/kairo-ide/releases/tag/v0.1.0))

#### Added
- **Binary Data Inspector & Media Controls**: Added a toggleable Data Inspector strip (`UInt8`, `Int8`, `UInt16`, `Int16`, `UInt32`, `Int32`, `Float32`, binary, and ASCII) in `HexViewer`, a **View Hex / Back to Media Preview** toggle, image zoom/fit/checkerboard controls with natural dimensions, and `0.5x`–`2x` playback speed controls for audio and video in `BinaryFileView`.
- **Markdown Outline & Interactive Task Lists**: Added a collapsible document Outline sidebar (`extractMarkdownHeadings`), reading time estimate (`~Xm`), horizontal rule (`hr`) toolbar action, and interactive GFM task-list checkbox toggling from Preview (`MarkdownEditorView`, `MarkdownToolbar`, `MarkdownPreview`).
- **Monaco Editor Command Palette Actions**: Added `editor:action` event routing and registered 17 Monaco editing, folding, and multi-cursor commands (comments, duplicate/delete/move/join/sort lines, case transforms, trim trailing whitespace, fold/unfold all, select all occurrences, add cursor above/below, toggle word wrap, and toggle minimap) in `CommandRegistry`.
- **Regex Capture Group Expansion**: Added `$&`, `$$`, and `$1`–`$9` backreference substitution and live regex syntax validation to `EditorFindReplace`.

#### Improved
- **Hex Viewer Navigation & Selection**: Added click-and-drag byte range selection, multi-byte search match highlighting, and `Ctrl+F`, `Ctrl+G`, `PageUp`/`PageDown`, and `Escape` shortcuts in `HexViewer`.
- **Markdown Split Editing**: Bound `MarkdownEditorView` formatting and bidirectional scroll sync to the pane's own Monaco instance (`onEditorMount`), added smart unwrap/toggle for inline formatting (`bold`, `italic`, `strike`, `inlineCode`), and made code-block syntax highlighting cache theme-aware.
- **Media Error Fallback**: Added `onError` fallback states in `BinaryFileView` with a direct **Open in Hex Viewer** action for corrupted or unsupported media files.

#### Fixed
- **Monaco Readonly & Legacy Theme Aliases**: Enforced `readOnly: Boolean(document.readonly)` in `MonacoEditorView` and mapped legacy theme aliases (`one-dark-pro`, `dracula`, `tokyo-night`, `monokai`, etc.) through `migrateLegacyTheme()` to their actual `THEME_DEFINITIONS` targets.
- **Find & Replace Cursor & Storage**: Fixed cursor positioning after multi-line replacements and standardized drag-position persistence via `getSafeLocalStorage()` in `EditorFindReplace`.
- **Hex Viewer Scroll Restoration & Paging**: Fixed tab `scrollTop` restoration after metadata/chunk load and eliminated redundant page-fetch effect re-runs via `pagesRef`.
- **Workspace Glob Search & Dotted Directory Duplication (Rust)**: Fixed `matches_pattern` in `src-tauri/src/commands/fs.rs` to strip leading `**/` prefixes (such as `**/*.ts`), and fixed `fs_duplicate_impl` so dotted directories (such as `v1.0`) duplicate as `v1.0 copy`.
- **PTY Spawn Cleanup (Rust)**: Updated `TerminalSession::new` in `src-tauri/src/terminal/session.rs` to drop `pair.slave` immediately after spawning and terminate the child process if writer/reader/thread setup fails.

#### Security
- **Single-File Grant Ancestor Symlink Revalidation (Rust)**: Updated `WorkspaceGuard::revalidate_before_op` in `src-tauri/src/security/workspace_guard.rs` to run `verify_no_symlinks_on_ancestors` for single-file grants.

#### Performance
- **Directory Listing Sort (Rust)**: Switched `fs_read_directory_impl` in `src-tauri/src/commands/fs.rs` to `sort_by_cached_key` to reduce string allocations during sorting.

### `v0.1.0`

- Initial tagged desktop release with Next.js 16 + Tauri v2 workbench, Monaco Editor with 2-pane split views, integrated `portable-pty` + xterm.js terminal, lazy-loaded File Explorer, Rust-backed workspace search/replace, 9 built-in themes, `WorkspaceGuard` + `SensitivePathPolicy` security boundaries, signed GitHub Releases updater, Motion reduced-motion primitives, and in-app Release Notes navigation.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend UI** | Next.js 16 (App Router, static export), React 19, TypeScript 5, Tailwind CSS 4, shadcn/ui (`@base-ui/react`), Lucide Icons, Motion |
| **Editor & Terminal** | Monaco Editor 0.58 (`@monaco-editor/react`), xterm.js 6.0 (`Fit`, `Search`, `WebLinks`, `Unicode11`, `WebGL` addons) |
| **Desktop & Backend** | Tauri v2 (`tauri` 2.12, `protocol-asset`, `updater`, `process`, `log`), Rust (Edition 2021, MSRV 1.77.2), `portable-pty`, `rfd`, `regex` |
| **Auth (Optional)** | Supabase (`@supabase/supabase-js`) with PostgreSQL RLS schema |
| **Testing & Tooling** | Vitest, ESLint, TypeScript (`tsc`), Cargo (`clippy`, `rustfmt`, `cargo test`) |

---

## Installation

### Download a Release

Pre-built desktop installers for **Windows**, **macOS** (Universal), and **Linux** are published via GitHub Actions on tagged releases (`v*.*.*`).

Download the latest installer for your platform from the [GitHub Releases](https://github.com/Aatharva-Gurav/kairo-ide/releases) page.

### Build from Source

To build Kairo IDE locally from source, follow the [Development Setup](#development-setup) prerequisites and run:

```bash
npm install
npx tauri build
```

Bundled installers and updater artifacts are generated under `src-tauri/target/release/bundle/`. See [docs/release/build-and-packaging.md](docs/release/build-and-packaging.md) for packaging details.

---

## Development Setup

### Prerequisites

- **Node.js 20+** and **npm**
- **Rust & Cargo** (`rustup`, Rust `1.77.2+`)
- **Tauri v2 System Dependencies**:
  - **Windows**: Microsoft C++ Build Tools (MSVC) and WebView2 Runtime
  - **macOS**: Xcode Command Line Tools (`xcode-select --install`)
  - **Linux (Debian/Ubuntu)**: `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`, `build-essential`, `libxdo-dev`, `libssl-dev`

### Clone & Run Locally

```bash
# 1. Clone the repository
git clone https://github.com/Aatharva-Gurav/kairo-ide.git
cd kairo-ide

# 2. Install frontend dependencies
npm install

# 3. Launch the native Tauri desktop app (starts Next.js dev server + Rust backend)
npx tauri dev
```

To run only the Next.js frontend in a browser (uses browser mock fallbacks for filesystem and terminal IPC):

```bash
npm run dev
```

### Optional Environment Variables

Kairo IDE runs completely offline out of the box. To enable optional Supabase authentication and profile persistence, create `.env.local` in the repository root:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

Apply the database migration in [supabase/migrations/20260923000000_create_profiles_and_auth_triggers.sql](supabase/migrations/20260923000000_create_profiles_and_auth_triggers.sql) to your Supabase project. Never commit `.env.local` or real credentials.

### Verification Commands

```bash
# Frontend typecheck, lint, and unit tests
npx tsc --noEmit
npm run lint
npm test

# Rust formatting, lints, and backend tests
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## Usage

1. **Open a Project or File**: On the Welcome screen, choose **Open Folder** (`Ctrl+Shift+O`) or **Open File** (`Ctrl+O`), or pick a recent project from the right sidebar.
2. **Browse & Edit**: Use the File Explorer (`Ctrl+Shift+E`) or Quick Open (`Ctrl+P`) to open files in Monaco Editor. Split panes with `Ctrl+\` or `Ctrl+K Ctrl+\`.
3. **Search Across Workspace**: Open the Search panel (`Ctrl+Shift+F`) to run regex, whole-word, or case-sensitive searches and preview multi-file replacements.
4. **Use the Integrated Terminal**: Toggle the bottom terminal panel with ``Ctrl+` ``, open additional shells with ``Ctrl+Shift+` ``, or split terminals with `Ctrl+Shift+5`.
5. **Customize & Navigate**: Open the Command Palette (`Ctrl+Shift+P`) to run any IDE command, or open Settings (`Ctrl+,`) to configure themes, editor behavior, terminal profiles, and keybindings.

---

## Project Architecture

Kairo IDE separates UI state and editing surfaces (Next.js + Monaco + xterm.js) from privileged OS operations (Tauri v2 + Rust). All filesystem and process requests cross the Tauri IPC bridge and are validated against `WorkspaceGuard` and `SensitivePathPolicy`.

```mermaid
flowchart LR
  UI["Next.js 16 + React 19 Workbench"] --> Editor["Monaco Editor & Viewers"]
  UI --> Xterm["xterm.js Terminal"]
  UI --> IPC["Tauri IPC Bridge (lib/tauri-ipc.ts)"]
  IPC --> Commands["Tauri v2 Commands (Rust)"]
  Commands --> Guard["WorkspaceGuard & SensitivePathPolicy"]
  Commands --> PTY["portable-pty Session Manager"]
  Guard --> FS["Local Filesystem & asset:// Protocol"]
  PTY --> Shell["OS Shell (ConPTY / POSIX PTY)"]
```

Key security and performance boundaries:
- **`WorkspaceGuard`**: Enforces authorized workspace roots, single-file dialog grants, and blocks `..` traversal, UNC/device paths, symlinks, and NTFS junctions.
- **`SensitivePathPolicy`**: Blocks `.env*`, `.git/*`, `.ssh`, `.aws`, private keys (`*.pem`, `*.key`, `id_rsa*`), and credential files from IDE filesystem APIs.
- **Performance**: Cursor updates are isolated in `EditorCursorContext`, heavy modals and Monaco are dynamically imported, and PTY stdout chunks are batched per `requestAnimationFrame`.

For full architectural details, see [docs/architecture/architecture-overview.md](docs/architecture/architecture-overview.md).

---

## Project Structure

```text
kairo-ide/
├── app/               # Next.js App Router pages (/, /login, /signup, /onboarding), layout, CSS
├── components/        # Frameless titlebar, sidebar, auth guard, docs modal, shadcn/ui primitives
├── features/          # Feature modules (auth, commands, editor, file-explorer, markdown,
│                      #   onboarding, search, settings, terminal, theme, updater, workspace)
├── lib/               # Tauri IPC bridge, ideEvents bus, DiffService, Supabase client, utilities
├── public/            # Static icons & client scripts (icon.png, theme-init.js, monaco-worker.js)
├── src-tauri/         # Tauri v2 configuration, capabilities, and Rust backend (commands, security, terminal)
├── supabase/          # PostgreSQL profiles schema, RLS policies, and auth triggers
└── docs/              # Architecture, feature, development, release, and license documentation
```

---

## Documentation

- [**Documentation Index**](docs/README.md)
- **Architecture**: [Overview](docs/architecture/architecture-overview.md) · [Project Structure](docs/architecture/project-structure.md)
- **Development**: [Setup](docs/development/setup.md) · [Workflow](docs/development/development-workflow.md) · [Troubleshooting](docs/development/troubleshooting.md)
- **Release**: [Build & Packaging](docs/release/build-and-packaging.md)
- **Feature Guides**: Available under [`docs/features/`](docs/README.md#feature-documentation) for Editor, Terminal, File Explorer, Workspace, Search, Commands, Settings, Themes, Icon Theme, Auth, and Onboarding.

---

## Contributing

Contributions are welcome. Before opening a pull request:

1. Fork the repository and create a feature branch from `main`.
2. Follow the setup and coding guidelines in [docs/development/development-workflow.md](docs/development/development-workflow.md).
3. Run all frontend and Rust verification checks (`npx tsc --noEmit`, `npm run lint`, `npm test`, `cargo clippy`, `cargo test`) and confirm they pass.
4. Open a pull request describing your changes clearly.

---

## License

**Kairo IDE** is copyright &copy; 2026 **Aatharva Santosh Gurav** and is licensed under the **MIT License**. See [docs/license/LICENSE](docs/license/LICENSE) for the full license text and [docs/license/NOTICE](docs/license/NOTICE) for brand and third-party attribution notices.

> **Brand Notice:** The MIT License applies to the source code and documentation. The **Kairo IDE** name and brand icons (`public/icon.png`, `src-tauri/icons/*`) remain the property of **Aatharva Santosh Gurav**.

---

## Support & Community

- **Bug Reports & Feature Requests**: [GitHub Issues](https://github.com/Aatharva-Gurav/kairo-ide/issues)
- **Releases & Changelogs**: [GitHub Releases](https://github.com/Aatharva-Gurav/kairo-ide/releases)
- **In-App Help**: Open `Help > Documentation` inside Kairo IDE for searchable topic guides and Release Notes.

---

## Acknowledgments

Kairo IDE is built on top of open-source projects including [Next.js](https://nextjs.org/), [React](https://react.dev/), [Tauri](https://v2.tauri.app/), [Monaco Editor](https://microsoft.github.io/monaco-editor/), [xterm.js](https://xtermjs.org/), [portable-pty](https://crates.io/crates/portable-pty), [shadcn/ui](https://ui.shadcn.com/), [Tailwind CSS](https://tailwindcss.com/), and [Lucide](https://lucide.dev/).
