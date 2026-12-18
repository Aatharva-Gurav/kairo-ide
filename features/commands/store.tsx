"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { CommandRegistry } from "./command-registry";
import { KeybindingContext, KeybindingService } from "./keybinding.service";
import { useWorkspace } from "@/features/workspace/store";
import { useFileExplorer } from "@/features/file-explorer/store";
import { useEditor } from "@/features/editor/store";
import { useSettings } from "@/features/settings/store";
import { useSidebar } from "@/components/ui/sidebar";
import dynamic from "next/dynamic";
import { ideEvents } from "@/lib/events";

const CommandPaletteModal = dynamic(
  () => import("@/features/command-palette/components/command-palette-modal").then((m) => m.CommandPaletteModal),
  { ssr: false }
);
const QuickOpenModal = dynamic(
  () => import("@/features/editor/components/quick-open-modal").then((m) => m.QuickOpenModal),
  { ssr: false }
);
const SettingsModal = dynamic(
  () => import("@/features/settings/components/settings-modal").then((m) => m.SettingsModal),
  { ssr: false }
);
import { isTauriEnvironment, invokeCommand, writeFileContent } from "@/lib/tauri-ipc";
import { WorkspaceService } from "@/features/workspace/service";
import { isDarkTheme } from "@/features/theme";

export interface CommandContextValue {
  isCommandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  openCommandPalette: (initialQuery?: string) => void;
  closeCommandPalette: () => void;

  isQuickOpenOpen: boolean;
  setQuickOpenOpen: (open: boolean) => void;
  openQuickOpen: () => void;
  closeQuickOpen: () => void;

  executeCommand: (id: string) => Promise<boolean>;
}

const CommandContext = createContext<CommandContextValue | null>(null);

interface CommandRegistrarProps {
  openCommandPalette: (initialQuery?: string) => void;
  openQuickOpen: () => void;
  modalOpenRef: React.MutableRefObject<boolean>;
}

const CommandRegistrar = React.memo(function CommandRegistrar({
  openCommandPalette,
  openQuickOpen,
  modalOpenRef,
}: CommandRegistrarProps) {
  // Subsystem hooks isolated in a leaf component so store updates do not re-render CommandProvider
  const { activeWorkspace, openFolder, closeWorkspace, openWorkspacePath, addFolderToWorkspace, removeFolderFromWorkspace } = useWorkspace();
  const fileExplorer = useFileExplorer();
  const editor = useEditor();
  const { openSettings, updateSetting, settings } = useSettings();
  const { toggleSidebar } = useSidebar();

  // Keep references to prevent stale closures in registered commands
  const workspaceRef = useRef({ activeWorkspace, openFolder, closeWorkspace, openWorkspacePath, addFolderToWorkspace, removeFolderFromWorkspace });
  useEffect(() => {
    workspaceRef.current = { activeWorkspace, openFolder, closeWorkspace, openWorkspacePath, addFolderToWorkspace, removeFolderFromWorkspace };
  }, [activeWorkspace, openFolder, closeWorkspace, openWorkspacePath, addFolderToWorkspace, removeFolderFromWorkspace]);

  const explorerRef = useRef(fileExplorer);
  useEffect(() => {
    explorerRef.current = fileExplorer;
  }, [fileExplorer]);

  const editorRef = useRef(editor);
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const settingsRef = useRef({ openSettings, updateSetting, settings });
  useEffect(() => {
    settingsRef.current = { openSettings, updateSetting, settings };
  }, [openSettings, updateSetting, settings]);

  const sidebarRef = useRef({ toggleSidebar });
  useEffect(() => {
    sidebarRef.current = { toggleSidebar };
  }, [toggleSidebar]);

  // Initialize KeybindingService
  useEffect(() => {
    KeybindingService.init();
  }, [modalOpenRef]);

  // Register all core IDE commands
  useEffect(() => {
    const unsubs: Array<() => void> = [];

    // ─── WORKBENCH COMMANDS ────────────────────────────────────────────────
    unsubs.push(
      CommandRegistry.register({
        id: "workbench.openFile",
        title: "File: Open File...",
        description: "Open a file from the local filesystem",
        category: "workbench",
        keywords: ["open", "file"],
        execute: async () => {
          await editorRef.current.openFileDialog();
        },
      }),

      CommandRegistry.register({
        id: "workbench.openFolder",
        title: "Open Folder...",
        description: "Open a folder workspace from the local filesystem",
        category: "workbench",
        keywords: ["open", "project", "folder", "workspace"],
        execute: async () => {
          await workspaceRef.current.openFolder();
        },
      }),

      CommandRegistry.register({
        id: "workbench.closeWorkspace",
        title: "Close Workspace",
        description: "Close the currently active folder workspace",
        category: "workbench",
        keywords: ["close", "exit", "workspace"],
        enabled: () => Boolean(workspaceRef.current.activeWorkspace),
        execute: async () => {
          await workspaceRef.current.closeWorkspace();
        },
      }),

      CommandRegistry.register({
        id: "workbench.action.addRootFolder",
        title: "Workspaces: Add Folder to Workspace...",
        description: "Add an additional root folder to the active workspace",
        category: "workbench",
        keywords: ["add", "folder", "root", "workspace", "multi-root"],
        enabled: () => Boolean(workspaceRef.current.activeWorkspace),
        execute: async () => {
          await workspaceRef.current.addFolderToWorkspace();
        },
      }),

      CommandRegistry.register({
        id: "workbench.toggleSidebar",
        title: "Toggle Primary Sidebar",
        description: "Show or hide the primary sidebar",
        category: "workbench",
        keywords: ["sidebar", "view", "toggle", "hide"],
        execute: () => {
          sidebarRef.current.toggleSidebar();
        },
      }),

      CommandRegistry.register({
        id: "workbench.commandPalette",
        title: "Command Palette...",
        description: "Open the command palette to search and run commands",
        category: "workbench",
        keywords: ["command", "palette", "action"],
        execute: () => {
          openCommandPalette();
        },
      }),

      CommandRegistry.register({
        id: "workbench.quickOpen",
        title: "Quick Open (Go to File)...",
        description: "Quickly find and open files by name in the active workspace",
        category: "workbench",
        keywords: ["file", "quick", "open", "find"],
        execute: () => {
          openQuickOpen();
        },
      }),

      CommandRegistry.register({
        id: "workbench.openSettings",
        title: "Preferences: Open Settings",
        description: "Open IDE configuration and settings editor",
        category: "settings",
        keywords: ["settings", "preferences", "config", "options"],
        execute: () => {
          settingsRef.current.openSettings();
        },
      }),

      CommandRegistry.register({
        id: "workbench.openKeyboardShortcuts",
        title: "Preferences: Open Keyboard Shortcuts",
        description: "Customize and view keyboard shortcuts",
        category: "settings",
        keywords: ["keyboard", "shortcuts", "keybindings", "keys"],
        execute: () => {
          settingsRef.current.openSettings("shortcuts");
        },
      }),

      CommandRegistry.register({
        id: "workbench.checkForUpdates",
        title: "Help: Check for Updates",
        description: "Check GitHub Releases for a newer version of Kairo IDE",
        category: "settings",
        keywords: ["update", "upgrade", "version", "release", "about"],
        execute: () => {
          settingsRef.current.openSettings("about");
          ideEvents.emit("updater:check");
        },
      })
    );

    // ─── EXPLORER COMMANDS ─────────────────────────────────────────────────
    unsubs.push(
      CommandRegistry.register({
        id: "explorer.focus",
        title: "Explorer: Focus on Files Explorer",
        description: "Open and focus the file explorer tree",
        category: "explorer",
        keywords: ["explorer", "files", "focus", "sidebar"],
        execute: () => {
          ideEvents.emit("sidebar:switch-tab", "explorer");
          ideEvents.emit("explorer:focus");
        },
      }),

      CommandRegistry.register({
        id: "explorer.focusFilter",
        title: "Explorer: Focus File Filter",
        description: "Focus the file explorer search filter input",
        category: "explorer",
        keywords: ["explorer", "filter", "find", "search"],
        enabled: () => Boolean(workspaceRef.current.activeWorkspace),
        execute: () => {
          ideEvents.emit("sidebar:switch-tab", "explorer");
          ideEvents.emit("explorer:focus-filter");
        },
      }),

      CommandRegistry.register({
        id: "explorer.newFile",
        title: "Explorer: New File",
        description: "Create a new file in the explorer",
        category: "explorer",
        keywords: ["create", "file", "new"],
        enabled: () => Boolean(workspaceRef.current.activeWorkspace),
        execute: () => {
          ideEvents.emit("sidebar:switch-tab", "explorer");
          setTimeout(() => {
            explorerRef.current.startCreateFile();
          }, 0);
        },
      }),

      CommandRegistry.register({
        id: "explorer.newFolder",
        title: "Explorer: New Folder",
        description: "Create a new directory in the explorer",
        category: "explorer",
        keywords: ["create", "folder", "directory", "new"],
        enabled: () => Boolean(workspaceRef.current.activeWorkspace),
        execute: () => {
          ideEvents.emit("sidebar:switch-tab", "explorer");
          setTimeout(() => {
            explorerRef.current.startCreateFolder();
          }, 0);
        },
      }),

      CommandRegistry.register({
        id: "explorer.refresh",
        title: "Explorer: Refresh",
        description: "Reload directory entries from disk",
        category: "explorer",
        keywords: ["refresh", "reload", "explorer"],
        enabled: () => Boolean(workspaceRef.current.activeWorkspace),
        execute: async () => {
          await explorerRef.current.refresh();
        },
      }),

      CommandRegistry.register({
        id: "explorer.collapseAll",
        title: "Explorer: Collapse All Folders",
        description: "Collapse all open folders in the file tree",
        category: "explorer",
        keywords: ["collapse", "folders", "tree"],
        enabled: () => Boolean(workspaceRef.current.activeWorkspace),
        execute: () => {
          explorerRef.current.collapseAll();
        },
      }),

      CommandRegistry.register({
        id: "explorer.toggleHidden",
        title: "Explorer: Toggle Hidden Files",
        description: "Toggle visibility of hidden dotfiles in the tree",
        category: "explorer",
        keywords: ["hidden", "dotfiles", "files"],
        execute: () => {
          const current = explorerRef.current.showHidden;
          explorerRef.current.setShowHidden(!current);
          settingsRef.current.updateSetting("explorer.showHidden", !current);
        },
      })
    );

    // ─── EDITOR COMMANDS ───────────────────────────────────────────────────
    unsubs.push(
      CommandRegistry.register({
        id: "editor.save",
        title: "File: Save",
        description: "Save active document to disk",
        category: "editor",
        keywords: ["save", "write", "disk"],
        enabled: () => Boolean(editorRef.current.focusedDocument || editorRef.current.activeDocument),
        execute: async () => {
          const targetPath = editorRef.current.focusedDocument?.path || editorRef.current.activeDocument?.path;
          await editorRef.current.saveDocument(targetPath);
        },
      }),

      CommandRegistry.register({
        id: "editor.saveAll",
        title: "File: Save All",
        description: "Save all modified documents to disk",
        category: "editor",
        keywords: ["save", "all", "dirty"],
        enabled: () => editorRef.current.documents.length > 0,
        execute: async () => {
          await editorRef.current.saveAllDocuments();
        },
      }),

      CommandRegistry.register({
        id: "editor.close",
        title: "View: Close Active Editor Tab",
        description: "Close current open file tab",
        category: "editor",
        keywords: ["close", "tab", "file"],
        enabled: () => Boolean(editorRef.current.focusedDocument || editorRef.current.activeDocumentId),
        execute: async () => {
          const targetId = editorRef.current.focusedDocument?.id || editorRef.current.activeDocumentId;
          if (targetId) {
            await editorRef.current.closeDocument(targetId);
          }
        },
      }),

      CommandRegistry.register({
        id: "editor.closeAll",
        title: "View: Close All Editor Tabs",
        description: "Close all open file tabs",
        category: "editor",
        keywords: ["close", "all", "tabs"],
        enabled: () => editorRef.current.documents.length > 0,
        execute: async () => {
          await editorRef.current.closeAllDocuments();
        },
      }),

      CommandRegistry.register({
        id: "editor.closeOthers",
        title: "View: Close Other Editor Tabs",
        description: "Close all file tabs except active document",
        category: "editor",
        keywords: ["close", "other", "tabs"],
        enabled: () => editorRef.current.documents.length > 1,
        execute: async () => {
          if (editorRef.current.activeDocumentId) {
            await editorRef.current.closeOtherDocuments(editorRef.current.activeDocumentId);
          }
        },
      }),

      CommandRegistry.register({
        id: "editor.find",
        title: "Find in Current File",
        description: "Open the find tool to search text in active editor",
        category: "editor",
        keywords: ["find", "search", "match"],
        enabled: () => Boolean(editorRef.current.focusedDocument || editorRef.current.activeDocument),
        execute: () => {
          const targetDoc = editorRef.current.focusedDocument || editorRef.current.activeDocument;
          ideEvents.emit("editor:find", {
            path: targetDoc?.path,
            paneId: editorRef.current.focusedPane,
            mode: "find",
          });
        },
      }),

      CommandRegistry.register({
        id: "editor.replace",
        title: "Replace in Current File",
        description: "Open the replace tool to search and replace text in active editor",
        category: "editor",
        keywords: ["replace", "substitute", "swap"],
        enabled: () => Boolean(editorRef.current.focusedDocument || editorRef.current.activeDocument),
        execute: () => {
          const targetDoc = editorRef.current.focusedDocument || editorRef.current.activeDocument;
          ideEvents.emit("editor:replace", {
            path: targetDoc?.path,
            paneId: editorRef.current.focusedPane,
          });
        },
      }),

      CommandRegistry.register({
        id: "editor.formatDocument",
        title: "Format Document",
        description: "Format active document using registered language formatter",
        category: "editor",
        keywords: ["format", "prettier", "indent", "beautify"],
        enabled: () => Boolean(editorRef.current.activeDocument),
        execute: async () => {
          await editorRef.current.formatActiveDocument();
        },
      }),

      CommandRegistry.register({
        id: "editor.goToLine",
        title: "Go to Line / Column...",
        description: "Jump to a specific line and column in the active editor",
        category: "navigation",
        keywords: ["line", "jump", "go", "navigate"],
        enabled: () => Boolean(editorRef.current.activeDocument),
        execute: () => {
          editorRef.current.setGoToLineVisible(true);
        },
      }),

      CommandRegistry.register({
        id: "editor.goToDefinition",
        title: "Go to Definition",
        description: "Navigate to symbol definition",
        category: "navigation",
        keywords: ["definition", "symbol", "f12"],
        enabled: () => Boolean(editorRef.current.activeDocument),
        execute: () => {
          const ed = editorRef.current.monacoEditorRef.current;
          if (ed) {
            ed.trigger("keyboard", "editor.action.revealDefinition", null);
          }
        },
      }),

      CommandRegistry.register({
        id: "editor.peekDefinition",
        title: "Peek Definition",
        description: "Open inline preview of symbol definition",
        category: "navigation",
        keywords: ["peek", "definition", "symbol"],
        enabled: () => Boolean(editorRef.current.activeDocument),
        execute: () => {
          const ed = editorRef.current.monacoEditorRef.current;
          if (ed) {
            ed.trigger("keyboard", "editor.action.peekDefinition", null);
          }
        },
      }),

      ...(
        [
          { id: "editor.toggleLineComment", title: "Edit: Toggle Line Comment", actionId: "editor.action.commentLine", keywords: ["comment", "toggle", "line"] },
          { id: "editor.toggleBlockComment", title: "Edit: Toggle Block Comment", actionId: "editor.action.blockComment", keywords: ["comment", "block"] },
          { id: "editor.duplicateLineDown", title: "Edit: Duplicate Line Down", actionId: "editor.action.copyLinesDownAction", keywords: ["duplicate", "copy", "line"] },
          { id: "editor.deleteLine", title: "Edit: Delete Line", actionId: "editor.action.deleteLines", keywords: ["delete", "remove", "line"] },
          { id: "editor.moveLineUp", title: "Edit: Move Line Up", actionId: "editor.action.moveLinesUpAction", keywords: ["move", "line", "up"] },
          { id: "editor.moveLineDown", title: "Edit: Move Line Down", actionId: "editor.action.moveLinesDownAction", keywords: ["move", "line", "down"] },
          { id: "editor.sortLinesAsc", title: "Edit: Sort Lines Ascending", actionId: "editor.action.sortLinesAscending", keywords: ["sort", "lines", "ascending"] },
          { id: "editor.sortLinesDesc", title: "Edit: Sort Lines Descending", actionId: "editor.action.sortLinesDescending", keywords: ["sort", "lines", "descending"] },
          { id: "editor.transformUppercase", title: "Transform to Uppercase", actionId: "editor.action.transformToUppercase", keywords: ["uppercase", "transform", "case"] },
          { id: "editor.transformLowercase", title: "Transform to Lowercase", actionId: "editor.action.transformToLowercase", keywords: ["lowercase", "transform", "case"] },
          { id: "editor.trimTrailingWhitespace", title: "Edit: Trim Trailing Whitespace", actionId: "editor.action.trimTrailingWhitespace", keywords: ["trim", "whitespace", "clean"] },
          { id: "editor.joinLines", title: "Edit: Join Lines", actionId: "editor.action.joinLines", keywords: ["join", "lines", "merge"] },
          { id: "editor.foldAll", title: "View: Fold All Regions", actionId: "editor.foldAll", keywords: ["fold", "collapse", "all"] },
          { id: "editor.unfoldAll", title: "View: Unfold All Regions", actionId: "editor.unfoldAll", keywords: ["unfold", "expand", "all"] },
          { id: "editor.selectAllOccurrences", title: "Selection: Select All Occurrences", actionId: "editor.action.selectHighlights", keywords: ["select", "occurrences", "multicursor"] },
          { id: "editor.addCursorAbove", title: "Selection: Add Cursor Above", actionId: "editor.action.insertCursorAbove", keywords: ["cursor", "above", "multicursor"] },
          { id: "editor.addCursorBelow", title: "Selection: Add Cursor Below", actionId: "editor.action.insertCursorBelow", keywords: ["cursor", "below", "multicursor"] },
        ] as const
      ).map((item) =>
        CommandRegistry.register({
          id: item.id,
          title: item.title,
          category: "editor",
          keywords: [...item.keywords],
          enabled: () => Boolean(editorRef.current.focusedDocument || editorRef.current.activeDocument),
          execute: () => {
            ideEvents.emit("editor:action", {
              actionId: item.actionId,
              paneId: editorRef.current.focusedPane,
            });
          },
        })
      ),

      CommandRegistry.register({
        id: "editor.toggleWordWrap",
        title: "View: Toggle Word Wrap",
        description: "Toggle word wrapping in the editor",
        category: "view",
        keywords: ["word", "wrap", "toggle"],
        execute: () => {
          const current = editorRef.current.settings.wordWrap;
          editorRef.current.updateSettings({
            wordWrap: current === "off" ? "on" : "off",
          });
        },
      }),

      CommandRegistry.register({
        id: "editor.toggleMinimap",
        title: "View: Toggle Editor Minimap",
        description: "Show or hide the Monaco editor minimap",
        category: "view",
        keywords: ["minimap", "toggle", "view"],
        execute: () => {
          const current = editorRef.current.settings.minimap ?? true;
          editorRef.current.updateSettings({ minimap: !current });
        },
      }),

      CommandRegistry.register({
        id: "workbench.action.splitEditor",
        title: "View: Split Editor Right",
        description: "Split editor pane side-by-side (2 columns)",
        category: "view",
        keywords: ["split", "pane", "side", "view", "column"],
        enabled: () => Boolean(editorRef.current.activeDocument),
        execute: () => {
          editorRef.current.openSplitRight();
        },
      }),

      CommandRegistry.register({
        id: "workbench.action.splitEditorDown",
        title: "View: Split Editor Down",
        description: "Split editor pane horizontally (2 rows)",
        category: "view",
        keywords: ["split", "pane", "down", "horizontal", "view", "row"],
        enabled: () => Boolean(editorRef.current.activeDocument),
        execute: () => {
          editorRef.current.openSplitDown();
        },
      }),

      CommandRegistry.register({
        id: "workbench.action.toggleEditorLayout",
        title: "View: Toggle Split Layout Orientation",
        description: "Toggle between vertical (columns) and horizontal (rows) split",
        category: "view",
        keywords: ["split", "flip", "orientation", "vertical", "horizontal"],
        enabled: () => Boolean(editorRef.current.isSplit),
        execute: () => {
          editorRef.current.toggleSplitOrientation();
        },
      }),

      CommandRegistry.register({
        id: "workbench.action.swapEditorPanes",
        title: "View: Swap Editor Panes",
        description: "Swap documents between active and split panes",
        category: "view",
        keywords: ["swap", "panes", "switch", "split"],
        enabled: () => Boolean(editorRef.current.isSplit),
        execute: () => {
          editorRef.current.swapSplitDocuments();
        },
      }),

      CommandRegistry.register({
        id: "workbench.action.closeSplitEditor",
        title: "View: Close Split Editor",
        description: "Close split editor panes and restore single pane",
        category: "view",
        keywords: ["close", "split", "restore", "single"],
        enabled: () => Boolean(editorRef.current.isSplit),
        execute: () => {
          editorRef.current.closeSplitView();
        },
      }),

      CommandRegistry.register({
        id: "editor.zoomIn",
        title: "View: Zoom In Editor",
        description: "Increase Monaco editor font size",
        category: "view",
        keywords: ["zoom", "in", "font", "larger"],
        execute: () => {
          editorRef.current.zoomIn();
        },
      }),

      CommandRegistry.register({
        id: "editor.zoomOut",
        title: "View: Zoom Out Editor",
        description: "Decrease Monaco editor font size",
        category: "view",
        keywords: ["zoom", "out", "font", "smaller"],
        execute: () => {
          editorRef.current.zoomOut();
        },
      }),

      CommandRegistry.register({
        id: "editor.zoomReset",
        title: "View: Reset Editor Zoom",
        description: "Reset Monaco editor font size to 100%",
        category: "view",
        keywords: ["zoom", "reset", "normal"],
        execute: () => {
          editorRef.current.zoomReset();
        },
      })
    );

    // ─── SEARCH COMMANDS ───────────────────────────────────────────────────
    unsubs.push(
      CommandRegistry.register({
        id: "search.findInWorkspace",
        title: "Search: Find in Workspace Files",
        description: "Open workspace search view and find text in files",
        category: "search",
        keywords: ["search", "find", "grep", "workspace"],
        execute: () => {
          ideEvents.emit("sidebar:switch-tab", "search");
        },
      })
    );

    // ─── VIEW COMMANDS ─────────────────────────────────────────────────────
    unsubs.push(
      CommandRegistry.register({
        id: "view.toggleTheme",
        title: "Preferences: Toggle Light / Dark Theme",
        description: "Toggle workbench and editor theme between light and dark",
        category: "view",
        keywords: ["theme", "color", "dark", "light"],
        execute: () => {
          const current = settingsRef.current.settings.appearance.theme;
          const isDark = isDarkTheme(current);
          const next = isDark ? "light-modern" : "dark-modern";
          settingsRef.current.updateSetting("appearance.theme", next);
        },
      })
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [openCommandPalette, openQuickOpen]);

  // Global Keydown Dispatcher (capture phase so Monaco/xterm don't swallow IDE shortcuts)
  useEffect(() => {
    let pendingChord: string | null = null;
    let pendingChordTimer: ReturnType<typeof setTimeout> | null = null;

    const clearPendingChord = () => {
      pendingChord = null;
      if (pendingChordTimer) {
        clearTimeout(pendingChordTimer);
        pendingChordTimer = null;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== "undefined" && document.querySelector('[data-shortcut-recorder="true"]')) {
        clearPendingChord();
        return;
      }

      if (modalOpenRef.current) {
        clearPendingChord();
        return;
      }

      const rawKey = KeybindingService.normalizeKeyboardEvent(e);
      if (!rawKey || !KeybindingService.hasNonModifierKey(rawKey)) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const isXterm = Boolean(target?.closest?.(".xterm"));
      const isTerminalPanel = Boolean(target?.closest?.('[data-terminal-panel="true"]'));
      const isMonacoEditor = Boolean(target?.closest?.(".monaco-editor"));
      const isExplorerPanel = Boolean(target?.closest?.('[data-explorer-panel="true"]'));
      const isInputTag = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable)
      );
      const isPlainTextInput = isInputTag && !isXterm && !isMonacoEditor;

      const context: KeybindingContext = {
        terminalFocus: isXterm || (isTerminalPanel && !isPlainTextInput),
        editorTextFocus: isMonacoEditor,
        explorerFocus: isExplorerPanel,
      };

      // Accelerators that should work even inside plain text inputs (e.g. search/rename/settings):
      const isGlobalAccelerator = (cmdId: string) =>
        [
          "workbench.openFile",
          "workbench.openFolder",
          "workbench.commandPalette",
          "workbench.quickOpen",
          "workbench.openSettings",
          "workbench.toggleSidebar",
          "explorer.focus",
          "search.findInWorkspace",
          "editor.save",
          "editor.saveAll",
          "workbench.action.terminal.toggleTerminal",
          "workbench.action.terminal.new",
          "workbench.action.terminal.split",
          "workbench.action.terminal.focus",
        ].includes(cmdId);

      // 1. Complete pending two-key chord (e.g. Ctrl+K Ctrl+\, Ctrl+K Ctrl+W, Ctrl+K Ctrl+S)
      if (pendingChord && !isPlainTextInput) {
        const chordKey = `${pendingChord} ${rawKey}`;
        clearPendingChord();
        const chordCommandId = KeybindingService.getCommandIdForKeybinding(chordKey, context);
        if (chordCommandId && CommandRegistry.isEnabled(chordCommandId)) {
          e.preventDefault();
          e.stopPropagation();
          CommandRegistry.execute(chordCommandId);
          return;
        }
      } else if (pendingChord) {
        clearPendingChord();
      }

      const commandId = KeybindingService.getCommandIdForKeybinding(rawKey, context);

      if (!commandId) {
        if (!isPlainTextInput && KeybindingService.isChordPrefix(rawKey, context)) {
          pendingChord = rawKey;
          pendingChordTimer = setTimeout(() => {
            pendingChord = null;
            pendingChordTimer = null;
          }, 1500);
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }

      if (
        isPlainTextInput &&
        !isGlobalAccelerator(commandId) &&
        !(commandId === "explorer.focusFilter" && context.explorerFocus)
      ) {
        return;
      }

      if (CommandRegistry.isEnabled(commandId)) {
        e.preventDefault();
        e.stopPropagation();
        CommandRegistry.execute(commandId);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      clearPendingChord();
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [modalOpenRef]);

  // Synchronize recent workspaces with native Tauri menu
  useEffect(() => {
    if (!isTauriEnvironment()) return;
    const recents = WorkspaceService.getRecentWorkspaces();
    invokeCommand("menu_sync_recent_workspaces", {
      paths: recents.map((r) => r.rootPath),
    }).catch(() => {});
  }, [activeWorkspace]);

  // Native Tauri Menu Event Listener
  useEffect(() => {
    if (!isTauriEnvironment()) return;

    let unlisten: (() => void) | undefined;

    import("@tauri-apps/api/event").then(({ listen }) => {
      listen<{ id: string; payload?: string }>("menu:action", async (event) => {
        const { id, payload } = event.payload;

        switch (id) {
          case "file.new": {
            if (workspaceRef.current.activeWorkspace) {
              explorerRef.current.startCreateFile();
            }
            break;
          }
          case "file.open": {
            try {
              await editorRef.current.openFileDialog();
            } catch (err) {
              console.error("[NativeMenu] Failed to open file:", err);
            }
            break;
          }
          case "file.openFolder": {
            await workspaceRef.current.openFolder();
            break;
          }
          case "file.openRecent": {
            if (payload) {
              await workspaceRef.current.openWorkspacePath(payload);
            }
            break;
          }
          case "file.clearRecent": {
            WorkspaceService.clearRecentWorkspaces();
            invokeCommand("menu_sync_recent_workspaces", { paths: [] }).catch(() => {});
            break;
          }
          case "file.save": {
            await editorRef.current.saveDocument();
            break;
          }
          case "file.saveAs": {
            const doc = editorRef.current.activeDocument;
            if (!doc) break;
            try {
              const targetPath = await invokeCommand<string | null>("workspace_save_file_as", {
                defaultPath: doc.path,
              });
              if (targetPath) {
                await writeFileContent(targetPath, doc.content);
                await editorRef.current.openDocument(targetPath);
              }
            } catch (err) {
              console.error("[NativeMenu] Failed to Save As:", err);
            }
            break;
          }
          case "file.saveAll": {
            await editorRef.current.saveAllDocuments();
            break;
          }
          case "file.closeEditor": {
            if (editorRef.current.activeDocumentId) {
              await editorRef.current.closeDocument(editorRef.current.activeDocumentId);
            }
            break;
          }
          case "file.closeWorkspace": {
            await workspaceRef.current.closeWorkspace();
            break;
          }
          case "edit.undo": {
            const isMonacoFocused = Boolean(document.activeElement?.closest?.(".monaco-editor"));
            const monaco = isMonacoFocused ? editorRef.current.monacoEditorRef.current : null;
            if (monaco) {
              monaco.trigger("nativeMenu", "undo", null);
            } else {
              document.execCommand("undo");
            }
            break;
          }
          case "edit.redo": {
            const isMonacoFocused = Boolean(document.activeElement?.closest?.(".monaco-editor"));
            const monaco = isMonacoFocused ? editorRef.current.monacoEditorRef.current : null;
            if (monaco) {
              monaco.trigger("nativeMenu", "redo", null);
            } else {
              document.execCommand("redo");
            }
            break;
          }
          case "edit.cut": {
            const isMonacoFocused = Boolean(document.activeElement?.closest?.(".monaco-editor"));
            const monaco = isMonacoFocused ? editorRef.current.monacoEditorRef.current : null;
            if (monaco) {
              monaco.trigger("nativeMenu", "editor.action.clipboardCutAction", null);
            } else {
              document.execCommand("cut");
            }
            break;
          }
          case "edit.copy": {
            const isMonacoFocused = Boolean(document.activeElement?.closest?.(".monaco-editor"));
            const monaco = isMonacoFocused ? editorRef.current.monacoEditorRef.current : null;
            if (monaco) {
              monaco.trigger("nativeMenu", "editor.action.clipboardCopyAction", null);
            } else {
              document.execCommand("copy");
            }
            break;
          }
          case "edit.paste": {
            const isMonacoFocused = Boolean(document.activeElement?.closest?.(".monaco-editor"));
            const monaco = isMonacoFocused ? editorRef.current.monacoEditorRef.current : null;
            if (monaco) {
              monaco.trigger("nativeMenu", "editor.action.clipboardPasteAction", null);
            } else {
              document.execCommand("paste");
            }
            break;
          }
          case "edit.selectAll":
          case "selection.selectAll": {
            const isMonacoFocused = Boolean(document.activeElement?.closest?.(".monaco-editor"));
            const monaco = isMonacoFocused ? editorRef.current.monacoEditorRef.current : null;
            if (monaco) {
              monaco.trigger("nativeMenu", "editor.action.selectAll", null);
            } else {
              document.execCommand("selectAll");
            }
            break;
          }
          case "selection.expand": {
            editorRef.current.monacoEditorRef.current?.trigger(
              "nativeMenu",
              "editor.action.smartSelect.expand",
              null
            );
            break;
          }
          case "selection.shrink": {
            editorRef.current.monacoEditorRef.current?.trigger(
              "nativeMenu",
              "editor.action.smartSelect.shrink",
              null
            );
            break;
          }
          case "selection.copyLineUp": {
            editorRef.current.monacoEditorRef.current?.trigger(
              "nativeMenu",
              "editor.action.copyLinesUpAction",
              null
            );
            break;
          }
          case "selection.copyLineDown": {
            editorRef.current.monacoEditorRef.current?.trigger(
              "nativeMenu",
              "editor.action.copyLinesDownAction",
              null
            );
            break;
          }
          case "selection.moveLineUp": {
            editorRef.current.monacoEditorRef.current?.trigger(
              "nativeMenu",
              "editor.action.moveLinesUpAction",
              null
            );
            break;
          }
          case "selection.moveLineDown": {
            editorRef.current.monacoEditorRef.current?.trigger(
              "nativeMenu",
              "editor.action.moveLinesDownAction",
              null
            );
            break;
          }
          case "view.commandPalette": {
            openCommandPalette();
            break;
          }
          case "view.editorLayout.splitRight": {
            editorRef.current.openSplitRight();
            break;
          }
          case "view.editorLayout.splitDown": {
            editorRef.current.openSplitDown();
            break;
          }
          case "view.explorer": {
            ideEvents.emit("sidebar:switch-tab", "explorer");
            break;
          }
          case "view.search": {
            ideEvents.emit("sidebar:switch-tab", "search");
            break;
          }
          case "help.welcome": {
            if (workspaceRef.current.activeWorkspace) {
              workspaceRef.current.closeWorkspace();
            }
            break;
          }
          case "help.keyboardShortcuts": {
            settingsRef.current.openSettings("shortcuts");
            break;
          }
          case "help.checkForUpdates": {
            settingsRef.current.openSettings("about");
            ideEvents.emit("updater:check");
            break;
          }
          default:
            break;
        }
      }).then((fn) => {
        unlisten = fn;
      });
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, [openCommandPalette]);

  return null;
});

export function CommandProvider({ children }: { children: React.ReactNode }) {
  const [isCommandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [paletteInitialQuery, setPaletteInitialQuery] = useState("");
  const [isQuickOpenOpen, setQuickOpenOpen] = useState(false);

  const modalOpenRef = useRef(false);
  useEffect(() => {
    modalOpenRef.current = isCommandPaletteOpen || isQuickOpenOpen;
  }, [isCommandPaletteOpen, isQuickOpenOpen]);

  // Modal open helpers
  const openCommandPalette = useCallback((initialQuery = "") => {
    setPaletteInitialQuery(initialQuery);
    setQuickOpenOpen(false);
    setCommandPaletteOpen(true);
  }, []);

  const closeCommandPalette = useCallback(() => {
    setCommandPaletteOpen(false);
  }, []);

  const openQuickOpen = useCallback(() => {
    setCommandPaletteOpen(false);
    setQuickOpenOpen(true);
  }, []);

  const closeQuickOpen = useCallback(() => {
    setQuickOpenOpen(false);
  }, []);

  const executeCommand = useCallback(async (id: string): Promise<boolean> => {
    return await CommandRegistry.execute(id);
  }, []);

  const value = useMemo<CommandContextValue>(
    () => ({
      isCommandPaletteOpen,
      setCommandPaletteOpen,
      openCommandPalette,
      closeCommandPalette,
      isQuickOpenOpen,
      setQuickOpenOpen,
      openQuickOpen,
      closeQuickOpen,
      executeCommand,
    }),
    [
      isCommandPaletteOpen,
      openCommandPalette,
      closeCommandPalette,
      isQuickOpenOpen,
      openQuickOpen,
      closeQuickOpen,
      executeCommand,
    ]
  );

  return (
    <CommandContext.Provider value={value}>
      <CommandRegistrar
        openCommandPalette={openCommandPalette}
        openQuickOpen={openQuickOpen}
        modalOpenRef={modalOpenRef}
      />
      {children}

      {/* Global Command Palette */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={closeCommandPalette}
        initialQuery={paletteInitialQuery}
      />

      {/* Global Quick Open */}
      <QuickOpenModal
        isOpen={isQuickOpenOpen}
        onClose={closeQuickOpen}
        onSwitchToCommandPalette={openCommandPalette}
      />

      {/* Master Settings Dialog */}
      <SettingsModal />
    </CommandContext.Provider>
  );
}

export function useCommands(): CommandContextValue {
  const context = useContext(CommandContext);
  if (!context) {
    throw new Error("useCommands must be used within a CommandProvider");
  }
  return context;
}
