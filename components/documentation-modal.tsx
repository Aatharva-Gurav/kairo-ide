"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Search,
  X,
  FolderTree,
  Code2,
  Terminal,
  Settings,
  Command,
  Compass,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface DocSubsection {
  heading: string;
  body: string;
  bullets?: string[];
}

interface DocSection {
  id: string;
  category: string;
  title: string;
  summary: string;
  icon: React.ComponentType<{ className?: string }>;
  subsections: DocSubsection[];
  docPath: string;
}

const DOC_SECTIONS: DocSection[] = [
  {
    id: "getting-started",
    category: "Overview",
    title: "Getting Started & Workspaces",
    summary:
      "Open local project folders, switch between recent workspaces, and work safely inside native workspace boundaries.",
    icon: Compass,
    docPath: "docs/features/workspace/README.md",
    subsections: [
      {
        heading: "Workspace Lifecycle",
        body: "Kairo IDE manages workspaces through explicit OPEN, CLOSING, and CLOSED states. Closing a workspace checks for unsaved editor buffers and cleans up active terminal sessions.",
        bullets: [
          "Use File > Open Folder to select any local directory as your active workspace.",
          "Recent workspaces are persisted automatically and can be reopened from the Welcome screen or File > Open Recent.",
          "Project technology detection identifies frameworks and languages in the active root.",
        ],
      },
      {
        heading: "Desktop vs Browser Execution",
        body: "In Tauri v2 desktop mode, all file and terminal operations run natively in Rust. In web-only dev mode, Kairo IDE gracefully falls back to browser-safe mock services.",
      },
    ],
  },
  {
    id: "editor",
    category: "Editing",
    title: "Code Editor & Split Views",
    summary:
      "Powered by Monaco Editor with multi-tab management, 2-pane split views, buffer sync, formatting, and binary/media previews.",
    icon: Code2,
    docPath: "docs/features/editor/README.md",
    subsections: [
      {
        heading: "Multi-Tab & Split Panes",
        body: "Open multiple files as tabs and arrange them into horizontal or vertical 2-pane split views with draggable dividers and independent pane focus.",
        bullets: [
          "Split editors right or down from View > Editor Layout or the editor toolbar.",
          "Swap split panes or toggle split orientation without losing cursor position or unsaved state.",
          "The interactive status bar displays Ln/Col, selection count, CRLF/LF line endings, language mode, and zoom level.",
        ],
      },
      {
        heading: "Editing, Sync & Previews",
        body: "BufferSyncService monitors disk changes and resolves conflicts cleanly while preserving line endings.",
        bullets: [
          "Use Edit > Find / Replace for the in-editor search widget, or Edit > Format Document to format supported files.",
          "IntelliSenseService provides built-in language defaults and snippets.",
          "Non-text assets (images, PDFs, binaries) open in BinaryFileView with safe asset:// streaming.",
        ],
      },
    ],
  },
  {
    id: "explorer-search",
    category: "Navigation",
    title: "File Explorer & Search",
    summary:
      "Lazy-loaded file tree with 30-step undo/redo history, drag-and-drop, and Rust-powered workspace search and replace.",
    icon: FolderTree,
    docPath: "docs/features/file-explorer/README.md",
    subsections: [
      {
        heading: "File Explorer",
        body: "Browse directories lazily with in-memory caching and automatic compact folding for single-child folder chains.",
        bullets: [
          "Create files/folders inline, batch rename, move via modal, or filter the tree in place.",
          "ExplorerHistoryService tracks up to 30 undo/redo steps for file operations.",
          "Supports HTML5 drag-and-drop for internal moves, explorer-to-editor opens, and external OS file drops.",
        ],
      },
      {
        heading: "Workspace Search & Replace",
        body: "Workspace search runs in Rust via spawn_blocking for fast scanning across large repositories.",
        bullets: [
          "Toggle Case Sensitive, Whole Word, and Regular Expression matching.",
          "Filter results with Include and Exclude glob patterns and apply atomic multi-file replacements with confirmation.",
        ],
      },
    ],
  },
  {
    id: "terminal",
    category: "Execution",
    title: "Integrated Terminal",
    summary:
      "Multi-tab and split-pane xterm.js terminal backed by real OS ConPTY / POSIX PTY sessions via portable-pty.",
    icon: Terminal,
    docPath: "docs/features/terminal/README.md",
    subsections: [
      {
        heading: "Shell Profiles & Sessions",
        body: "Kairo IDE automatically discovers installed shells (PowerShell 7, Windows PowerShell, CMD, Git Bash, WSL, zsh, bash, fish) and validates custom profiles against allowlisted binaries.",
        bullets: [
          "Create, split, clear, or kill terminal sessions from the Terminal menu or panel toolbar.",
          "Toggling the terminal panel preserves active PTY processes and scrollback state.",
          "TerminalLinkProvider turns file:line:col output into clickable links that jump straight to the editor.",
        ],
      },
      {
        heading: "Appearance & Sizing",
        body: "TerminalThemeService synchronizes ANSI palettes with your active workbench theme, and panel height/maximize preferences persist across sessions.",
      },
    ],
  },
  {
    id: "commands",
    category: "Productivity",
    title: "Commands & Keybindings",
    summary:
      "Central CommandRegistry, fuzzy Command Palette, Quick Open, and capture-phase global KeybindingService.",
    icon: Command,
    docPath: "docs/features/commands/README.md",
    subsections: [
      {
        heading: "Command Palette & Quick Open",
        body: "Access any registered IDE command via View > Command Palette, or jump to workspace files via View > Quick Open.",
      },
      {
        heading: "Keybinding Engine",
        body: "KeybindingService normalizes Ctrl/Cmd across platforms, supports two-step chords, and evaluates focus-aware when clauses (terminalFocus, editorTextFocus, explorerFocus).",
        bullets: [
          "View, search, record custom bindings, or reset defaults in Settings > Keyboard Shortcuts.",
        ],
      },
    ],
  },
  {
    id: "settings-themes",
    category: "Configuration",
    title: "Settings, Themes & About",
    summary:
      "User and Workspace scoped settings, 9 built-in VS Code-inspired themes, icon themes, and About/Updates.",
    icon: Settings,
    docPath: "docs/features/settings/README.md",
    subsections: [
      {
        heading: "Scoped Settings",
        body: "Settings are separated into User (global) and Workspace (per-project) scopes with live search and instant application across the workbench.",
        bullets: [
          "Categories include Appearance, Text Editor, Code Suggestions, Files & Autosave, File Explorer, Search, Terminal, Keyboard Shortcuts, and About.",
        ],
      },
      {
        heading: "Themes & About",
        body: "Choose from 9 built-in themes (4 dark: Dark Modern, Dark+, Visual Studio Dark, High Contrast Dark; 5 light: Light Modern, Light+, Visual Studio Light, High Contrast Light, Warm Sand) or OS System mode.",
        bullets: [
          "Check Kairo IDE version, Monaco Editor version, and update status in Settings > About.",
        ],
      },
    ],
  },
  {
    id: "security-arch",
    category: "Architecture",
    title: "Security & Documentation Map",
    summary:
      "WorkspaceGuard path confinement, SensitivePathPolicy protection, and repository documentation references.",
    icon: ShieldCheck,
    docPath: "docs/architecture/architecture-overview.md",
    subsections: [
      {
        heading: "Security Boundaries",
        body: "Every filesystem and PTY operation is validated in Rust before execution.",
        bullets: [
          "WorkspaceGuard enforces authorized workspace roots and blocks path traversal (..), UNC/device paths, symlinks, and NTFS junctions.",
          "SensitivePathPolicy blocks access to .env*, .git/*, .ssh, .aws, private keys (*.pem, *.key), and credential files.",
        ],
      },
      {
        heading: "Repository Docs",
        body: "Full markdown guides are stored in the repository under docs/:",
        bullets: [
          "docs/README.md — Central documentation index",
          "docs/architecture/architecture-overview.md — Provider layering, event bus, and IPC",
          "docs/development/setup.md — Local development prerequisites and setup",
          "docs/license/LICENSE & docs/license/NOTICE — MIT license and attribution",
        ],
      },
    ],
  },
  {
    id: "release-notes",
    category: "Changelog",
    title: "Release Notes",
    summary:
      "Latest improvements, refinements, and stability updates in Kairo IDE.",
    icon: Sparkles,
    docPath: "CHANGELOG / v0.1.0",
    subsections: [
      {
        heading: "v0.1.0 — Current Release",
        body: "Desktop-first IDE experience powered by Next.js 16, Monaco Editor, integrated xterm.js terminal, and Tauri v2.",
        bullets: [
          "Redesigned Settings workspace with full-height sidebar navigation and centered search bar.",
          "Smooth shared-element tab indicators for Editor tabs and Sidebar segmented controls, with full prefers-reduced-motion support.",
          "Improved Integrated Terminal viewport sizing to prevent bottom-line text clipping and ensure graceful session cleanup.",
          "Faster 2-second workspace closing lifecycle with clear cleanup stage progress.",
          "Built-in application updater with signature verification and direct Release Notes access.",
        ],
      },
      {
        heading: "Core Platform Highlights",
        body: "Foundational capabilities included in the 0.1.0 release:",
        bullets: [
          "Multi-tab Monaco Editor with 2-pane horizontal/vertical split views, Find & Replace, and Markdown live preview.",
          "Lazy-loaded File Explorer with drag-and-drop, batch rename, and 30-step undo/redo history.",
          "Rust-backed workspace search and replace with regex, case-sensitivity, and glob filters.",
          "10+ built-in light, dark, and high-contrast themes synchronized across workbench, Monaco, and terminal.",
        ],
      },
    ],
  },
];

interface DocumentationModalProps {
  open: boolean;
  onClose: () => void;
  initialSectionId?: string;
}

export function DocumentationModal({ open, onClose, initialSectionId }: DocumentationModalProps) {
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<string>(initialSectionId || DOC_SECTIONS[0].id);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevInitialSectionId, setPrevInitialSectionId] = useState(initialSectionId);

  if (open !== prevOpen || initialSectionId !== prevInitialSectionId) {
    setPrevOpen(open);
    setPrevInitialSectionId(initialSectionId);
    if (open && initialSectionId) {
      setActiveId(initialSectionId);
      setQuery("");
    }
  }

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const filteredSections = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return DOC_SECTIONS;

    return DOC_SECTIONS.filter(
      (section) =>
        section.title.toLowerCase().includes(q) ||
        section.category.toLowerCase().includes(q) ||
        section.summary.toLowerCase().includes(q) ||
        section.docPath.toLowerCase().includes(q) ||
        section.subsections.some(
          (sub) =>
            sub.heading.toLowerCase().includes(q) ||
            sub.body.toLowerCase().includes(q) ||
            sub.bullets?.some((b) => b.toLowerCase().includes(q))
        )
    );
  }, [query]);

  const activeSection = useMemo(() => {
    if (query.trim()) {
      return filteredSections.find((s) => s.id === activeId) ?? filteredSections[0] ?? null;
    }
    return DOC_SECTIONS.find((s) => s.id === activeId) ?? DOC_SECTIONS[0];
  }, [activeId, filteredSections, query]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in-0 duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl h-[82vh] rounded-xl border border-border/80 bg-card shadow-2xl text-card-foreground animate-in zoom-in-95 duration-150 flex flex-col overflow-hidden relative"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border/70 shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="size-4 text-primary" />
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Kairo IDE Documentation
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close documentation"
            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Search bar */}
        <div className="px-5 py-2.5 border-b border-border/50 bg-muted/15 flex items-center gap-2 shrink-0">
          <Search className="size-3.5 text-muted-foreground pointer-events-none shrink-0" />
          <input
            type="text"
            placeholder="Search documentation topics, features, or architecture..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            className="flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground/60 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-[11px] text-muted-foreground hover:text-foreground px-2 py-0.5 rounded-full hover:bg-muted/60 transition-colors cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {/* Body: Sidebar + Content */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <aside className="w-56 border-r border-border/60 bg-muted/15 p-3 flex flex-col gap-1 overflow-y-auto shrink-0 select-none">
            <span className="text-[10px] font-semibold text-muted-foreground/70 px-2.5 py-1 uppercase tracking-wider">
              Topics ({filteredSections.length})
            </span>
            {filteredSections.map((section) => {
              const Icon = section.icon;
              const isSelected = activeSection?.id === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveId(section.id)}
                  className={cn(
                    "flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer",
                    isSelected
                      ? "bg-card text-foreground font-semibold shadow-2xs border border-border/60"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  )}
                >
                  <Icon
                    className={cn(
                      "size-3.5 shrink-0",
                      isSelected ? "text-primary" : "text-muted-foreground"
                    )}
                  />
                  <span className="truncate">{section.title}</span>
                </button>
              );
            })}
          </aside>

          <main className="flex-1 min-w-0 p-6 overflow-y-auto space-y-5">
            {activeSection ? (
              <>
                <div className="pb-3.5 border-b border-border/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase text-primary px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                      {activeSection.category}
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      {activeSection.docPath}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold tracking-tight text-foreground mt-2">
                    {activeSection.title}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    {activeSection.summary}
                  </p>
                </div>

                <div className="space-y-4">
                  {activeSection.subsections.map((sub, idx) => (
                    <section
                      key={idx}
                      className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-2"
                    >
                      <h4 className="text-xs font-semibold text-foreground">{sub.heading}</h4>
                      <p className="text-xs text-muted-foreground leading-relaxed">{sub.body}</p>
                      {sub.bullets && sub.bullets.length > 0 && (
                        <ul className="space-y-1.5 pl-4 list-disc text-xs text-foreground/85 leading-relaxed pt-1">
                          {sub.bullets.map((bullet, bIdx) => (
                            <li key={bIdx}>{bullet}</li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>
              </>
            ) : (
              <div className="py-16 text-center text-xs text-muted-foreground">
                No documentation topics match &ldquo;{query}&rdquo;.
              </div>
            )}
          </main>
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 border-t border-border/70 flex items-center justify-between text-xs text-muted-foreground shrink-0">
          <span>
            Press <kbd className="kbd-shortcut text-[9px]">Esc</kbd> anytime to dismiss
          </span>
          <span className="text-[11px] font-mono text-muted-foreground/80">docs/README.md</span>
        </div>
      </div>
    </div>
  );
}
