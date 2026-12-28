"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/store";
import { useWorkspace } from "@/features/workspace/store";
import { Workspace } from "@/features/workspace/types";
import { useEditor } from "@/features/editor/store";
import { ModelService } from "@/features/editor/services/model.service";
import { EditorDocument } from "@/features/editor/types";
import { useSettings } from "@/features/settings/store";
import { useCommands } from "@/features/commands/store";
import { useFileExplorer } from "@/features/file-explorer/store";
import { useSidebar } from "@/components/ui/sidebar";
import { KairoBrandIcon } from "@/components/kairo-brand-icon";
import { DocumentationModal } from "@/components/documentation-modal";
import { isTauriEnvironment, invokeCommand, basename, writeFileContent } from "@/lib/tauri-ipc";
import { ideEvents } from "@/lib/events";
import { isDarkTheme } from "@/features/theme";
import { useTerminalOptional } from "@/features/terminal";
import { useKairoAiPanelOptional } from "@/features/kairo-ai";
import {
  ChevronRight,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface MenuItemDef {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  action?: () => void | Promise<void>;
  submenu?: MenuItemDef[];
}

export interface MenuDefinitionParams {
  activeWorkspace: Workspace | null;
  activeDocument?: EditorDocument | null;
  terminal?: {
    activeSplitSessionId?: string | null;
    activeSessionId?: string | null;
    killTerminal?: (id: string) => Promise<unknown> | unknown;
  } | null;
  actions?: {
    startCreateFile?: () => void;
  };
}

export function getMenuDefinitions(params: MenuDefinitionParams): Record<string, MenuItemDef[]> {
  const hasWorkspace = Boolean(params.activeWorkspace);

  return {
    file: [
      {
        id: "file.new",
        label: "New Text File",
        shortcut: "Ctrl+N",
        disabled: !hasWorkspace,
        action: async () => {
          if (hasWorkspace && params.actions?.startCreateFile) {
            params.actions.startCreateFile();
          }
        },
      },
    ],
    view: [
      {
        id: "view.terminal",
        label: "Terminal",
        shortcut: "Ctrl+`",
        disabled: !hasWorkspace,
      },
    ],
    terminal: [
      {
        id: "terminal.new",
        label: "New Terminal",
        shortcut: "Ctrl+Shift+`",
        disabled: !hasWorkspace,
      },
      {
        id: "terminal.split",
        label: "Split Terminal",
        shortcut: "Ctrl+Shift+5",
        disabled: !hasWorkspace,
      },
      {
        id: "terminal.toggle",
        label: "Toggle Terminal Panel",
        shortcut: "Ctrl+`",
        disabled: !hasWorkspace,
      },
      { id: "sep-term-1", label: "", separator: true },
      {
        id: "terminal.clear",
        label: "Clear Terminal",
        disabled: !hasWorkspace,
      },
      {
        id: "terminal.kill",
        label: "Kill Active Terminal",
        disabled:
          !hasWorkspace ||
          !(params.terminal && (params.terminal.activeSplitSessionId || params.terminal.activeSessionId)),
      },
    ],
    help: [
      {
        id: "help.welcome",
        label: "Welcome / Get Started",
      },
      {
        id: "help.documentation",
        label: "Documentation",
      },
      {
        id: "help.checkForUpdates",
        label: "Check for Updates",
      },
    ],
  };
}

export function AppTitleBar() {
  const { activeWorkspace, openFolder, closeWorkspace, recentWorkspaces, openWorkspacePath, clearRecent } = useWorkspace();
  const {
    activeDocument,
    activeDocumentId,
    focusedDocument,
    focusedPane,
    documents,
    saveDocument,
    saveAllDocuments,
    closeDocument,
    closeAllDocuments,
    formatActiveDocument,
    isSplit,
    splitDirection,
    openSplitRight,
    openSplitDown,
    closeSplitView,
    toggleSplitOrientation,
    swapSplitDocuments,
    openDocument,
    zoomIn,
    zoomOut,
    zoomReset,
    monacoEditorRef,
  } = useEditor();
  const { settings, updateSetting, openSettings } = useSettings();
  const { openCommandPalette, openQuickOpen } = useCommands();
  const { startCreateFile } = useFileExplorer();
  const { toggleSidebar } = useSidebar();
  const terminal = useTerminalOptional();
  const aiPanel = useKairoAiPanelOptional();

  const router = useRouter();
  const { user, profile, isOffline, logout, exitOfflineMode } = useAuth();
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const [isMaximized, setIsMaximized] = useState(true);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [activeSubmenu, setActiveSubmenu] = useState<string | null>(null);
  const [isDocOpen, setIsDocOpen] = useState(false);
  const [docInitialSection, setDocInitialSection] = useState<string | undefined>(undefined);

  useEffect(() => {
    return ideEvents.on("docs:open", (payload) => {
      setDocInitialSection(payload?.sectionId);
      setIsDocOpen(true);
    });
  }, []);

  const menuBarRef = useRef<HTMLDivElement>(null);
  const isTauri = isTauriEnvironment();

  // Check window maximized state on mount and resize
  useEffect(() => {
    if (!isTauri) return;

    let isMounted = true;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const checkMaximized = async () => {
      try {
        const max = await invokeCommand<boolean>("window_is_maximized");
        if (isMounted) {
          setIsMaximized(Boolean(max));
        }
      } catch {
        // Ignored in non-window contexts
      }
    };

    checkMaximized();

    const handleResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        checkMaximized();
      }, 50);
    };

    window.addEventListener("resize", handleResize);
    return () => {
      isMounted = false;
      if (resizeTimer) clearTimeout(resizeTimer);
      window.removeEventListener("resize", handleResize);
    };
  }, [isTauri]);

  // Dismiss menus on outside click or escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setActiveMenu(null);
        setActiveSubmenu(null);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveMenu(null);
        setActiveSubmenu(null);
        setIsProfileMenuOpen(false);
      }
    };

    if (activeMenu || isProfileMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
        document.removeEventListener("keydown", handleKeyDown);
      };
    }
  }, [activeMenu, isProfileMenuOpen]);

  // Window control handlers
  const handleMinimize = useCallback(async () => {
    if (isTauri) {
      try {
        await invokeCommand("window_minimize");
      } catch (err) {
        console.error("[AppTitleBar] Failed to minimize window:", err);
      }
    }
  }, [isTauri]);

  const handleToggleMaximize = useCallback(async () => {
    if (isTauri) {
      try {
        await invokeCommand("window_toggle_maximize");
        const max = await invokeCommand<boolean>("window_is_maximized");
        setIsMaximized(Boolean(max));
      } catch (err) {
        console.error("[AppTitleBar] Failed to toggle maximize window:", err);
      }
    } else {
      setIsMaximized((prev) => !prev);
    }
  }, [isTauri]);

  const handleClose = useCallback(async () => {
    if (isTauri) {
      try {
        await invokeCommand("window_close");
      } catch (err) {
        console.error("[AppTitleBar] Failed to close window:", err);
      }
    } else {
      window.close();
    }
  }, [isTauri]);



  // Save As handler
  const handleSaveAs = useCallback(async () => {
    if (!activeDocument) return;
    try {
      const liveModel = ModelService.getModel(activeDocument.path);
      const liveContent = liveModel ? liveModel.getValue() : activeDocument.content;
      if (isTauri) {
        const targetPath = await invokeCommand<string | null>("workspace_save_file_as", {
          defaultPath: activeDocument.path,
        });
        if (targetPath) {
          await writeFileContent(targetPath, liveContent);
          await openDocument(targetPath);
        }
      } else {
        const blob = new Blob([liveContent], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = activeDocument.title;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error("[AppTitleBar] Failed to Save As:", err);
    }
  }, [activeDocument, isTauri, openDocument]);

  // Pick file handler
  const handleOpenFile = useCallback(async () => {
    try {
      if (isTauri) {
        const picked = await invokeCommand<string | null>("workspace_pick_file");
        if (picked) {
          await openDocument(picked);
        }
      } else {
        const input = document.createElement("input");
        input.type = "file";
        input.onchange = async () => {
          const file = input.files?.[0];
          if (file) {
            await openDocument(file.name);
          }
        };
        input.click();
      }
    } catch (err) {
      console.error("[AppTitleBar] Failed to pick file:", err);
    }
  }, [isTauri, openDocument]);

  // Monaco editor action triggers (ensures editor gets focus before executing)
  const triggerEditorAction = useCallback(
    async (actionId: string) => {
      const ed = monacoEditorRef.current;
      if (!ed) return;
      ed.focus();
      const action = typeof ed.getAction === "function" ? ed.getAction(actionId) : null;
      if (action && typeof action.run === "function") {
        try {
          await action.run();
          return;
        } catch {
          // Fallback to trigger
        }
      }
      ed.trigger("menu", actionId, null);
    },
    [monacoEditorRef]
  );

  const getSelectedOrLineRange = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (ed: any) => {
      const model = ed.getModel?.();
      const selection = ed.getSelection?.();
      if (!model || !selection) return null;

      if (!selection.isEmpty()) {
        return {
          range: selection,
          text: model.getValueInRange(selection) as string,
        };
      }

      // Match VS Code behavior: copy/cut the entire current line when selection is empty
      const lineNumber = selection.positionLineNumber;
      const lineCount = model.getLineCount();
      const range =
        lineNumber < lineCount
          ? {
              startLineNumber: lineNumber,
              startColumn: 1,
              endLineNumber: lineNumber + 1,
              endColumn: 1,
            }
          : {
              startLineNumber: lineNumber,
              startColumn: 1,
              endLineNumber: lineNumber,
              endColumn: model.getLineMaxColumn(lineNumber),
            };
      return {
        range,
        text: model.getValueInRange(range) as string,
      };
    },
    []
  );

  const handleCopy = useCallback(async () => {
    const ed = monacoEditorRef.current;
    if (!ed) return;
    ed.focus();
    try {
      const target = getSelectedOrLineRange(ed);
      if (target && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(target.text);
        return;
      }
    } catch {
      // Fallback to triggerEditorAction
    }
    await triggerEditorAction("editor.action.clipboardCopyAction");
  }, [monacoEditorRef, getSelectedOrLineRange, triggerEditorAction]);

  const handleCut = useCallback(async () => {
    const ed = monacoEditorRef.current;
    if (!ed) return;
    ed.focus();
    try {
      const target = getSelectedOrLineRange(ed);
      if (target && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(target.text);
        ed.executeEdits("menu-cut", [
          { range: target.range, text: "", forceMoveMarkers: true },
        ]);
        return;
      }
    } catch {
      // Fallback to triggerEditorAction
    }
    await triggerEditorAction("editor.action.clipboardCutAction");
  }, [monacoEditorRef, getSelectedOrLineRange, triggerEditorAction]);

  const handlePaste = useCallback(async () => {
    const ed = monacoEditorRef.current;
    if (ed) {
      ed.focus();
      try {
        if (navigator.clipboard?.readText) {
          const text = await navigator.clipboard.readText();
          if (text) {
            const selection = ed.getSelection();
            ed.executeEdits("menu-paste", [
              { range: selection, text, forceMoveMarkers: true },
            ]);
            return;
          }
        }
      } catch {
        // Fallback to trigger
      }
      await triggerEditorAction("editor.action.clipboardPasteAction");
    }
  }, [monacoEditorRef, triggerEditorAction]);

  const targetDocument = focusedDocument || activeDocument;

  // Menu structure definition
  const menuDefinitions: Record<string, MenuItemDef[]> = {
    file: [
      {
        id: "file.new",
        label: "New Text File",
        shortcut: "Ctrl+N",
        disabled: !activeWorkspace,
        action: async () => {
          if (activeWorkspace) {
            startCreateFile();
          }
        },
      },
      {
        id: "file.open",
        label: "Open File...",
        shortcut: "Ctrl+O",
        action: handleOpenFile,
      },
      {
        id: "file.openFolder",
        label: "Open Folder...",
        shortcut: "Ctrl+Shift+O",
        action: async () => {
          await openFolder();
        },
      },
      {
        id: "file.openRecent",
        label: "Open Recent",
        submenu: [
          ...(recentWorkspaces.length === 0
            ? [{ id: "file.openRecentEmpty", label: "(No Recent Workspaces)", disabled: true }]
            : recentWorkspaces.slice(0, 8).map((r) => ({
                id: `recent:${r.rootPath}`,
                label: r.name,
                action: async () => {
                  await openWorkspacePath(r.rootPath);
                },
              }))),
          { id: "sep-recent", label: "", separator: true },
          {
            id: "file.clearRecent",
            label: "Clear Recently Opened",
            disabled: recentWorkspaces.length === 0,
            action: () => clearRecent(),
          },
        ],
      },
      { id: "sep1", label: "", separator: true },
      {
        id: "file.save",
        label: "Save",
        shortcut: "Ctrl+S",
        disabled: !activeDocument,
        action: async () => {
          await saveDocument();
        },
      },
      {
        id: "file.saveAs",
        label: "Save As...",
        shortcut: "Ctrl+Shift+S",
        disabled: !activeDocument,
        action: handleSaveAs,
      },
      {
        id: "file.saveAll",
        label: "Save All",
        shortcut: "Ctrl+Alt+S",
        disabled: documents.length === 0,
        action: async () => {
          await saveAllDocuments();
        },
      },
      { id: "sep2", label: "", separator: true },
      {
        id: "file.closeEditor",
        label: "Close Editor",
        shortcut: "Ctrl+W",
        disabled: !activeDocumentId,
        action: async () => {
          if (activeDocumentId) await closeDocument(activeDocumentId);
        },
      },
      {
        id: "file.closeAllEditors",
        label: "Close All Editors",
        shortcut: "Ctrl+K Ctrl+W",
        disabled: documents.length === 0,
        action: async () => {
          await closeAllDocuments();
        },
      },
      {
        id: "file.closeWorkspace",
        label: "Close Workspace",
        disabled: !activeWorkspace,
        action: async () => {
          await closeWorkspace();
        },
      },
      { id: "sep3", label: "", separator: true },
      {
        id: "file.exit",
        label: "Exit",
        shortcut: "Alt+F4",
        action: handleClose,
      },
    ],
    edit: [
      {
        id: "edit.undo",
        label: "Undo",
        shortcut: "Ctrl+Z",
        disabled: !targetDocument,
        action: () => triggerEditorAction("undo"),
      },
      {
        id: "edit.redo",
        label: "Redo",
        shortcut: "Ctrl+Y",
        disabled: !targetDocument,
        action: () => triggerEditorAction("redo"),
      },
      { id: "sep-edit1", label: "", separator: true },
      {
        id: "edit.cut",
        label: "Cut",
        shortcut: "Ctrl+X",
        disabled: !targetDocument,
        action: handleCut,
      },
      {
        id: "edit.copy",
        label: "Copy",
        shortcut: "Ctrl+C",
        disabled: !targetDocument,
        action: handleCopy,
      },
      {
        id: "edit.paste",
        label: "Paste",
        shortcut: "Ctrl+V",
        disabled: !targetDocument,
        action: handlePaste,
      },
      { id: "sep-edit2", label: "", separator: true },
      {
        id: "edit.find",
        label: "Find",
        shortcut: "Ctrl+F",
        disabled: !targetDocument,
        action: () =>
          ideEvents.emit("editor:find", {
            path: targetDocument?.path,
            paneId: focusedPane,
            mode: "find",
          }),
      },
      {
        id: "edit.replace",
        label: "Replace",
        shortcut: "Ctrl+H",
        disabled: !targetDocument,
        action: () =>
          ideEvents.emit("editor:replace", {
            path: targetDocument?.path,
            paneId: focusedPane,
          }),
      },
      { id: "sep-edit3", label: "", separator: true },
      {
        id: "edit.formatDocument",
        label: "Format Document",
        shortcut: "Shift+Alt+F",
        disabled: !targetDocument,
        action: async () => {
          await formatActiveDocument();
        },
      },
    ],
    selection: [
      {
        id: "selection.selectAll",
        label: "Select All",
        shortcut: "Ctrl+A",
        disabled: !targetDocument,
        action: () => triggerEditorAction("editor.action.selectAll"),
      },
      {
        id: "selection.expand",
        label: "Expand Selection",
        shortcut: "Shift+Alt+Right",
        disabled: !targetDocument,
        action: () => triggerEditorAction("editor.action.smartSelect.expand"),
      },
      {
        id: "selection.shrink",
        label: "Shrink Selection",
        shortcut: "Shift+Alt+Left",
        disabled: !targetDocument,
        action: () => triggerEditorAction("editor.action.smartSelect.shrink"),
      },
      { id: "sep-sel", label: "", separator: true },
      {
        id: "selection.copyLineUp",
        label: "Copy Line Up",
        shortcut: "Shift+Alt+Up",
        disabled: !targetDocument,
        action: () => triggerEditorAction("editor.action.copyLinesUpAction"),
      },
      {
        id: "selection.copyLineDown",
        label: "Copy Line Down",
        shortcut: "Shift+Alt+Down",
        disabled: !targetDocument,
        action: () => triggerEditorAction("editor.action.copyLinesDownAction"),
      },
      {
        id: "selection.moveLineUp",
        label: "Move Line Up",
        shortcut: "Alt+Up",
        disabled: !targetDocument,
        action: () => triggerEditorAction("editor.action.moveLinesUpAction"),
      },
      {
        id: "selection.moveLineDown",
        label: "Move Line Down",
        shortcut: "Alt+Down",
        disabled: !targetDocument,
        action: () => triggerEditorAction("editor.action.moveLinesDownAction"),
      },
      {
        id: "selection.duplicateSelection",
        label: "Duplicate Selection",
        shortcut: "Ctrl+Shift+D",
        disabled: !targetDocument,
        action: () => triggerEditorAction("editor.action.duplicateSelection"),
      },
    ],
    view: [
      {
        id: "view.commandPalette",
        label: "Command Palette...",
        shortcut: "Ctrl+Shift+P",
        action: () => openCommandPalette(),
      },
      {
        id: "view.quickOpen",
        label: "Quick Open / Go to File...",
        shortcut: "Ctrl+P",
        action: () => openQuickOpen(),
      },
      { id: "sep-v1", label: "", separator: true },
      {
        id: "view.terminal",
        label: "Terminal",
        shortcut: "Ctrl+`",
        disabled: !activeWorkspace,
        action: () => ideEvents.emit("terminal:toggle"),
      },
      {
        id: "view.appearance",
        label: "Appearance",
        submenu: [
          {
            id: "view.appearance.toggleSidebar",
            label: "Toggle Primary Sidebar",
            shortcut: "Ctrl+B",
            action: toggleSidebar,
          },
          {
            id: "view.appearance.toggleTheme",
            label: "Toggle Dark / Light Theme",
            action: () => {
              const cur = settings.appearance.theme;
              const isDark = isDarkTheme(cur);
              updateSetting("appearance.theme", isDark ? "light-modern" : "dark-modern");
            },
          },
          { id: "sep-app1", label: "", separator: true },
          {
            id: "view.appearance.zoomIn",
            label: "Zoom In Editor",
            shortcut: "Ctrl+=",
            action: () => zoomIn(),
          },
          {
            id: "view.appearance.zoomOut",
            label: "Zoom Out Editor",
            shortcut: "Ctrl+-",
            action: () => zoomOut(),
          },
          {
            id: "view.appearance.zoomReset",
            label: "Reset Editor Zoom",
            shortcut: "Ctrl+0",
            action: () => zoomReset(),
          },
        ],
      },
      {
        id: "view.editorLayout",
        label: "Editor Layout",
        submenu: [
          {
            id: "view.editorLayout.splitRight",
            label: "Split Editor Right (2 Columns)",
            shortcut: "Ctrl+\\",
            action: () => openSplitRight(),
          },
          {
            id: "view.editorLayout.splitDown",
            label: "Split Editor Down (2 Rows)",
            shortcut: "Ctrl+K Ctrl+\\",
            action: () => openSplitDown(),
          },
          { id: "sep-el-1", label: "", separator: true },
          {
            id: "view.editorLayout.flipOrientation",
            label: `Flip Layout (${splitDirection === "horizontal" ? "Columns → Rows" : "Rows → Columns"})`,
            action: () => toggleSplitOrientation(),
            disabled: !isSplit,
          },
          {
            id: "view.editorLayout.swapPanes",
            label: "Swap Editor Panes",
            action: () => swapSplitDocuments(),
            disabled: !isSplit,
          },
          { id: "sep-el-2", label: "", separator: true },
          {
            id: "view.editorLayout.closeSplit",
            label: "Close Split Editor",
            action: () => closeSplitView(),
            disabled: !isSplit,
          },
        ],
      },
      { id: "sep-v2", label: "", separator: true },
      {
        id: "view.explorer",
        label: "Explorer",
        shortcut: "Ctrl+Shift+E",
        action: () => ideEvents.emit("sidebar:switch-tab", "explorer"),
      },
      {
        id: "view.search",
        label: "Search",
        shortcut: "Ctrl+Shift+F",
        action: () => ideEvents.emit("sidebar:switch-tab", "search"),
      },
      { id: "sep-v3", label: "", separator: true },
      {
        id: "view.settings",
        label: "Settings",
        shortcut: "Ctrl+,",
        action: () => openSettings(),
      },
    ],
    help: [
      {
        id: "help.welcome",
        label: "Welcome / Get Started",
        action: () => {
          if (activeWorkspace) closeWorkspace();
        },
      },
      {
        id: "help.documentation",
        label: "Documentation",
        action: () => setIsDocOpen(true),
      },
      {
        id: "help.checkForUpdates",
        label: "Check for Updates",
        action: () => {
          openSettings("about");
          ideEvents.emit("updater:check");
        },
      },
    ],
    terminal: [
      {
        id: "terminal.new",
        label: "New Terminal",
        shortcut: "Ctrl+Shift+`",
        disabled: !activeWorkspace,
        action: () => ideEvents.emit("terminal:new"),
      },
      {
        id: "terminal.split",
        label: "Split Terminal",
        shortcut: "Ctrl+Shift+5",
        disabled: !activeWorkspace,
        action: () => ideEvents.emit("terminal:split", "horizontal"),
      },
      {
        id: "terminal.toggle",
        label: "Toggle Terminal Panel",
        shortcut: "Ctrl+`",
        disabled: !activeWorkspace,
        action: () => ideEvents.emit("terminal:toggle"),
      },
      { id: "sep-term-1", label: "", separator: true },
      {
        id: "terminal.clear",
        label: "Clear Terminal",
        disabled: !activeWorkspace,
        action: () => ideEvents.emit("terminal:clear"),
      },
      {
        id: "terminal.kill",
        label: "Kill Active Terminal",
        disabled:
          !activeWorkspace ||
          !(terminal && (terminal.activeSplitSessionId || terminal.activeSessionId)),
        action: () => {
          const sid = terminal?.activeSplitSessionId || terminal?.activeSessionId;
          if (sid && terminal?.killTerminal) {
            Promise.resolve(terminal.killTerminal(sid)).catch(() => {});
          }
        },
      },
    ],
  };

  const TOP_MENU_BUTTONS = [
    { id: "file", label: "File" },
    { id: "edit", label: "Edit" },
    { id: "selection", label: "Selection" },
    { id: "view", label: "View" },
    { id: "terminal", label: "Terminal" },
    { id: "help", label: "Help" },
  ] as const;

  const handleMenuClick = (menuId: string) => {
    if (activeMenu === menuId) {
      setActiveMenu(null);
      setActiveSubmenu(null);
    } else {
      setActiveMenu(menuId);
      setActiveSubmenu(null);
    }
  };

  const handleMenuMouseEnter = (menuId: string) => {
    if (activeMenu !== null && activeMenu !== menuId) {
      setActiveMenu(menuId);
      setActiveSubmenu(null);
    }
  };

  const handleItemClick = (item: MenuItemDef) => {
    if (item.disabled || item.separator || item.submenu) return;
    setActiveMenu(null);
    setActiveSubmenu(null);
    if (item.action) {
      item.action();
    }
  };

  // Window title computation
  const titleText = activeDocument
    ? `${basename(activeDocument.path)} - ${activeWorkspace?.name || "Kairo IDE"}`
    : activeWorkspace
    ? `${activeWorkspace.name} - Kairo IDE`
    : "Kairo IDE";

  return (
    <header
      ref={menuBarRef}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement;
        if (
          target.closest("button") ||
          target.closest("input") ||
          target.closest("[role='menuitem']") ||
          target.closest("nav")
        ) {
          return;
        }
        handleToggleMaximize();
      }}
      className="relative h-[30px] w-full bg-sidebar border-b border-sidebar-border/80 flex items-center justify-between select-none z-50 shrink-0 text-xs shadow-xs"
      data-tauri-drag-region
    >
      {/* Left section: Brand Icon & Top-Level Menus */}
      <div className="flex items-center h-full pl-2 gap-0.5 z-20">
        <div className="flex items-center justify-center mr-1.5 pointer-events-none transition-transform duration-200 hover:scale-105">
          <KairoBrandIcon size={16} />
        </div>

        <nav className="flex items-center gap-0.5 h-full" aria-label="Application Menu">
          {TOP_MENU_BUTTONS.map((menu) => {
            const isOpen = activeMenu === menu.id;
            return (
              <div key={menu.id} className="relative h-full flex items-center">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleMenuClick(menu.id)}
                  onMouseEnter={() => handleMenuMouseEnter(menu.id)}
                  className={cn(
                    "h-[22px] px-2 rounded-sm text-[12px] font-medium transition-all duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] flex items-center focus:outline-none focus-visible:ring-1 focus-visible:ring-sidebar-ring cursor-pointer select-none",
                    isOpen
                      ? "bg-sidebar-accent text-sidebar-foreground shadow-2xs font-semibold"
                      : "text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent/70"
                  )}
                >
                  {menu.label}
                </button>

                {/* Dropdown Menu Popup */}
                {isOpen && (
                  <div
                    className="absolute top-[28px] left-0 z-50 min-w-[210px] rounded-lg border border-border/80 bg-popover/98 backdrop-blur-md p-1 shadow-2xl text-xs text-popover-foreground animate-in fade-in-0 zoom-in-[0.97] slide-in-from-top-1 duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] origin-top-left"
                    style={{
                      boxShadow: "var(--shadow-elevation-high)",
                    }}
                  >
                    {menuDefinitions[menu.id]?.map((item) => {
                      if (item.separator) {
                        return <div key={item.id} className="h-px bg-border/70 my-1 mx-1" />;
                      }

                      const hasSubmenu = Boolean(item.submenu && item.submenu.length > 0);
                      const isSubOpen = activeSubmenu === item.id;

                      return (
                        <div
                          key={item.id}
                          className="relative"
                          onMouseEnter={() => {
                            if (hasSubmenu) setActiveSubmenu(item.id);
                            else setActiveSubmenu(null);
                          }}
                        >
                          <button
                            type="button"
                            disabled={item.disabled}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleItemClick(item)}
                            className={cn(
                              "flex w-full items-center justify-between px-2.5 py-1.5 rounded-md text-left transition-colors duration-120 ease-out select-none cursor-pointer",
                              item.disabled
                                ? "opacity-40 cursor-not-allowed text-muted-foreground"
                                : item.danger
                                ? "text-destructive hover:bg-destructive/15"
                                : isSubOpen
                                ? "bg-accent text-accent-foreground font-medium"
                                : "hover:bg-accent hover:text-accent-foreground text-popover-foreground/90"
                            )}
                          >
                            <span className="truncate">{item.label}</span>
                            <div className="flex items-center gap-1.5 shrink-0 ml-3">
                              {item.shortcut && (
                                <span className="kbd-shortcut font-mono text-[9px] text-muted-foreground/80">
                                  {item.shortcut}
                                </span>
                              )}
                              {hasSubmenu && (
                                <ChevronRight
                                  className="size-3 text-muted-foreground/60"
                                />
                              )}
                            </div>
                          </button>

                          {/* Submenu flyout */}
                          {hasSubmenu && isSubOpen && (
                            <div
                              className="absolute top-0 left-[calc(100%+2px)] z-50 min-w-[190px] rounded-lg border border-border/80 bg-popover/98 backdrop-blur-md p-1 shadow-2xl text-xs text-popover-foreground animate-in fade-in-0 zoom-in-[0.97] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] origin-top-left"
                              style={{
                                boxShadow: "var(--shadow-elevation-high)",
                              }}
                            >
                              {item.submenu?.map((sub) => {
                                if (sub.separator) {
                                  return <div key={sub.id} className="h-px bg-border/70 my-1 mx-1" />;
                                }
                                return (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    disabled={sub.disabled}
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => handleItemClick(sub)}
                                    className={cn(
                                      "flex w-full items-center justify-between px-2.5 py-1.5 rounded-md text-left transition-colors duration-100 select-none cursor-pointer",
                                      sub.disabled
                                        ? "opacity-40 cursor-not-allowed text-muted-foreground"
                                        : "hover:bg-accent hover:text-accent-foreground text-popover-foreground/90"
                                    )}
                                  >
                                    <span className="truncate">{sub.label}</span>
                                    {sub.shortcut && (
                                      <span className="kbd-shortcut font-mono text-[9px] text-muted-foreground/80 ml-3 shrink-0">
                                        {sub.shortcut}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Middle section: Window Title & Draggable Area */}
      <div
        className="flex-1 h-full flex items-center justify-center px-4 overflow-hidden cursor-default z-10"
        data-tauri-drag-region
        onDoubleClick={handleToggleMaximize}
      >
        <span
          className="text-[11.5px] text-muted-foreground/80 font-normal truncate tracking-tight pointer-events-none select-none max-w-[500px]"
          title={titleText}
        >
          {titleText}
        </span>
      </div>

      {/* Right section: Window Controls & Top-Right User Profile */}
      <div className="flex items-center h-full z-20">
        {/* User Profile Pill / Menu */}
        <div ref={profileMenuRef} className="relative h-full flex items-center mr-1">
          <button
            type="button"
            onClick={() => setIsProfileMenuOpen((prev) => !prev)}
            title={
              isOffline
                ? "Offline / Local Developer Mode"
                : user
                ? `Signed in as ${profile?.displayName || user.email}`
                : "Account"
            }
            className={cn(
              "h-[22px] px-2 rounded-sm text-[11px] font-medium transition-all duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] flex items-center gap-1.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-sidebar-ring cursor-pointer select-none",
              isProfileMenuOpen
                ? "bg-sidebar-accent text-sidebar-foreground shadow-2xs font-semibold"
                : "text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent/70"
            )}
          >
            {isOffline ? (
              <span className="size-2 rounded-full bg-amber-500 ring-2 ring-amber-500/20" />
            ) : (
              <span className="size-2 rounded-full bg-emerald-500 ring-2 ring-emerald-500/20" />
            )}
            <span className="max-w-[120px] truncate">
              {isOffline
                ? "Offline Mode"
                : profile?.displayName ||
                  user?.user_metadata?.full_name ||
                  (user?.email ? user.email.split("@")[0] : "Account")}
            </span>
          </button>

          {/* Profile Dropdown Popup */}
          {isProfileMenuOpen && (
            <div
              className="absolute top-[28px] right-0 z-50 min-w-[210px] rounded-lg border border-border/80 bg-popover/98 backdrop-blur-md p-1.5 shadow-2xl text-xs text-popover-foreground animate-in fade-in-0 zoom-in-[0.97] slide-in-from-top-1 duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] origin-top-right"
              style={{
                boxShadow: "var(--shadow-elevation-high)",
              }}
            >
              <div className="px-2 py-1.5 mb-1 border-b border-border/60">
                <div className="flex items-center gap-2 mb-0.5">
                  <div className="size-6 rounded-full bg-primary/10 text-primary font-bold text-[10px] flex items-center justify-center shrink-0">
                    {(profile?.displayName || user?.email || "U")[0].toUpperCase()}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-semibold text-foreground truncate text-xs">
                      {isOffline ? "Local Developer" : profile?.displayName || "Developer"}
                    </span>
                    <span className="text-[10px] text-muted-foreground truncate font-mono">
                      {isOffline ? "Offline mode" : user?.email || "No email"}
                    </span>
                  </div>
                </div>
              </div>

              {isOffline ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    exitOfflineMode();
                    router.push("/login");
                  }}
                  className="flex w-full items-center px-2 py-1.5 rounded-md text-left transition-colors duration-100 select-none cursor-pointer hover:bg-accent hover:text-accent-foreground text-primary font-medium"
                >
                  Sign In to Cloud
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    setIsProfileMenuOpen(false);
                    await logout();
                    router.push("/login");
                  }}
                  className="flex w-full items-center px-2 py-1.5 rounded-md text-left transition-colors duration-100 select-none cursor-pointer text-destructive hover:bg-destructive/15 font-medium"
                >
                  Sign Out
                </button>
              )}
            </div>
          )}
        </div>

        {aiPanel && (
          <button
            type="button"
            onClick={aiPanel.togglePanel}
            title={aiPanel.isOpen ? "Hide AI Assistant (Ctrl+L)" : "Show AI Assistant (Ctrl+L)"}
            aria-label={aiPanel.isOpen ? "Hide AI Assistant (Ctrl+L)" : "Show AI Assistant (Ctrl+L)"}
            className={cn(
              "h-[22px] px-2 mr-1 flex items-center gap-1 rounded text-[11px] font-medium transition-colors cursor-pointer select-none",
              aiPanel.isOpen
                ? "bg-primary/15 text-primary hover:bg-primary/25"
                : "text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/80"
            )}
          >
            <Sparkles className="size-3" />
            <span>AI</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleMinimize}
          title="Minimize"
          aria-label="Minimize"
          className="w-[46px] h-[30px] flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/80 transition-colors focus:outline-none cursor-pointer"
        >
          <svg width="10" height="1" viewBox="0 0 10 1" className="fill-current">
            <rect width="10" height="1" />
          </svg>
        </button>

        <button
          type="button"
          onClick={handleToggleMaximize}
          title={isMaximized ? "Restore" : "Maximize"}
          aria-label={isMaximized ? "Restore" : "Maximize"}
          className="w-[46px] h-[30px] flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/80 transition-colors focus:outline-none cursor-pointer"
        >
          {isMaximized ? (
            <svg
              width="10"
              height="10"
              viewBox="0 0 10 10"
              className="stroke-current fill-none"
              strokeWidth="1"
            >
              <path d="M2.5 2V0.5h7v7H8" />
              <rect x="0.5" y="2.5" width="7" height="7" />
            </svg>
          ) : (
            <svg
              width="10"
              height="10"
              viewBox="0 0 10 10"
              className="stroke-current fill-none"
              strokeWidth="1"
            >
              <rect x="0.5" y="0.5" width="9" height="9" />
            </svg>
          )}
        </button>

        <button
          type="button"
          onClick={handleClose}
          title="Close"
          aria-label="Close"
          className="w-[46px] h-[30px] flex items-center justify-center text-muted-foreground hover:text-white hover:bg-[#e81123] transition-colors focus:outline-none cursor-pointer"
        >
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            className="stroke-current"
            strokeWidth="1.1"
          >
            <line x1="0.5" y1="0.5" x2="9.5" y2="9.5" />
            <line x1="9.5" y1="0.5" x2="0.5" y2="9.5" />
          </svg>
        </button>
      </div>

      {/* ─── MODALS & DIALOGS ─────────────────────────────────────────────── */}
      <DocumentationModal
        open={isDocOpen}
        onClose={() => {
          setIsDocOpen(false);
          setDocInitialSection(undefined);
        }}
        initialSectionId={docInitialSection}
      />
    </header>
  );
}
