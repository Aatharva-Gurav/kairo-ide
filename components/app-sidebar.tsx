"use client";

import * as React from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarResizeHandle,
  useSidebar,
} from "@/components/ui/sidebar";
import { useWorkspace } from "@/features/workspace/store";
import { useSettings } from "@/features/settings/store";
import { KeybindingService } from "@/features/commands/keybinding.service";
import { ideEvents } from "@/lib/events";
import { EmptyWorkspaceView } from "@/features/workspace/components/empty-workspace-view";
import { FileExplorer } from "@/features/file-explorer/components/file-explorer";
import { WorkspaceSearchPanel } from "@/features/search/components/workspace-search-panel";
import { KairoAiSidebarView, useKairoAiPanelOptional } from "@/features/kairo-ai";
import {
  PanelLeft,
  PanelRight,
  Folder,
  Search,
  Sparkles,
  Settings,
} from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { cn } from "@/lib/utils";

type SidebarTab = "explorer" | "search" | "ai";

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { activeWorkspace } = useWorkspace();
  const { open, setOpen, toggleSidebar, isResizing } = useSidebar();
  const { openSettings } = useSettings();
  const aiPanel = useKairoAiPanelOptional();
  const setAiTabActive = aiPanel?.setAiTabActive;
  const markAiOpened = aiPanel?.markAiOpened;
  const hasEverOpenedAi = Boolean(aiPanel?.hasEverOpened);

  const [activeTab, setActiveTab] = React.useState<SidebarTab>("explorer");

  const openRef = React.useRef(open);
  React.useEffect(() => {
    openRef.current = open;
  }, [open]);

  // Keep KairoAiPanelProvider synchronized with the active AppSidebar tab.
  React.useEffect(() => {
    setAiTabActive?.(activeTab === "ai");
  }, [activeTab, setAiTabActive]);

  // Switch sidebar tab via event bus (e.g. from search command or Ctrl+L / titlebar AI button)
  React.useEffect(() => {
    return ideEvents.on("sidebar:switch-tab", (tab) => {
      setActiveTab(tab);
      if (tab === "ai") {
        markAiOpened?.();
      }
      if (!openRef.current) {
        setOpen(true);
      }
    });
  }, [setOpen, markAiOpened]);

  const handleSelectTab = (tab: SidebarTab) => {
    setActiveTab(tab);
    if (tab === "ai") {
      markAiOpened?.();
    }
  };

  return (
    <>
      {/* Punch-hole design sidebar toggle button */}
      <button
        type="button"
        onClick={toggleSidebar}
        aria-label={open ? "Hide Sidebar (Ctrl+B)" : "Show Sidebar (Ctrl+B)"}
        title={open ? "Hide Sidebar (Ctrl+B)" : "Show Sidebar (Ctrl+B)"}
        className={cn(
          "fixed z-40 flex items-center justify-center cursor-pointer select-none size-7 rounded-md active:scale-95 border backdrop-blur-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sidebar-ring shadow-xs",
          isResizing
            ? "transition-none"
            : "transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]",
          open
            ? "top-[44px] right-[calc(var(--sidebar-width)-42px)] border-sidebar-border/80 bg-sidebar/95 text-sidebar-foreground hover:bg-sidebar-accent hover:border-sidebar-primary/50"
            : "top-[34px] right-2 border-border/80 bg-background/95 text-muted-foreground hover:text-foreground shadow-xs hover:bg-accent hover:border-sidebar-primary/50"
        )}
      >
        <div className="flex items-center justify-center size-5 rounded bg-sidebar-accent/50 dark:bg-sidebar-accent/30 transition-transform duration-220 ease-[cubic-bezier(0.16,1,0.3,1)]">
          {open ? (
            <PanelRight
              className={cn(
                "size-3.5 transition-all duration-200 ease-out rotate-0 scale-100"
              )}
            />
          ) : (
            <PanelLeft
              className={cn(
                "size-3.5 transition-all duration-200 ease-out rotate-180 scale-105"
              )}
            />
          )}
        </div>
      </button>

      <Sidebar side="right" variant="floating" className="top-[30px] h-[calc(100vh-30px)]" {...props}>
        <SidebarResizeHandle side="right" />
        <SidebarHeader className="h-10 justify-center pr-2 pl-10 border-b border-sidebar-border/80">
          <LayoutGroup id="sidebar-tabs">
            <div className="relative flex items-center p-0.5 rounded-lg bg-sidebar-accent/40 border border-sidebar-border/60 min-w-0 shadow-2xs">
              <button
                type="button"
                onClick={() => handleSelectTab("explorer")}
                title="File Explorer"
                className={cn(
                  "group relative flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0 active:scale-97",
                  activeTab === "explorer"
                    ? "text-sidebar-foreground font-semibold"
                    : "text-muted-foreground hover:text-sidebar-foreground hover:bg-sidebar-accent/50"
                )}
              >
                {activeTab === "explorer" && (
                  <motion.span
                    layoutId="sidebar-active-tab-pill"
                    transition={{ type: "spring", stiffness: 500, damping: 36, mass: 0.5 }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-md bg-sidebar shadow-2xs"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1">
                  <Folder className="size-3.5 shrink-0" />
                  <span className="tracking-tight">Explorer</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab("search")}
                title="Search Workspace (Ctrl+Shift+F)"
                className={cn(
                  "group relative flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0 active:scale-97",
                  activeTab === "search"
                    ? "text-sidebar-foreground font-semibold"
                    : "text-muted-foreground hover:text-sidebar-foreground hover:bg-sidebar-accent/50"
                )}
              >
                {activeTab === "search" && (
                  <motion.span
                    layoutId="sidebar-active-tab-pill"
                    transition={{ type: "spring", stiffness: 500, damping: 36, mass: 0.5 }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-md bg-sidebar shadow-2xs"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1">
                  <Search className="size-3.5 shrink-0" />
                  <span className="tracking-tight">Search</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab("ai")}
                title="AI Assistant (Ctrl+L)"
                className={cn(
                  "group relative flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0 active:scale-97",
                  activeTab === "ai"
                    ? "text-sidebar-foreground font-semibold"
                    : "text-muted-foreground hover:text-sidebar-foreground hover:bg-sidebar-accent/50"
                )}
              >
                {activeTab === "ai" && (
                  <motion.span
                    layoutId="sidebar-active-tab-pill"
                    transition={{ type: "spring", stiffness: 500, damping: 36, mass: 0.5 }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-md bg-sidebar shadow-2xs"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1">
                  <Sparkles className="size-3.5 shrink-0" />
                  <span className="tracking-tight">AI</span>
                </span>
              </button>
            </div>
          </LayoutGroup>
        </SidebarHeader>

        <SidebarContent className="relative flex-1 min-h-0 overflow-hidden">
          {activeTab !== "ai" && (
            !activeWorkspace ? (
              <div className="h-full w-full animate-in fade-in-50 duration-150 delay-subtle overflow-y-auto">
                <EmptyWorkspaceView />
              </div>
            ) : activeTab === "explorer" ? (
              <div key="tab-explorer" className="h-full w-full animate-in fade-in-50 duration-150 delay-subtle">
                <FileExplorer />
              </div>
            ) : (
              <div key="tab-search" className="h-full w-full animate-in fade-in-50 duration-150 delay-subtle">
                <WorkspaceSearchPanel />
              </div>
            )
          )}

          {/* Mount Kairo AI lazily after first open and keep it mounted across tab switches
              and sidebar collapse so Tauri listeners, editor tool requests, and iframe state
              remain alive while hidden. */}
          {(hasEverOpenedAi || activeTab === "ai") && (
            <div
              key="tab-ai"
              aria-hidden={!open || activeTab !== "ai"}
              inert={!open || activeTab !== "ai" ? true : undefined}
              className={cn(
                "h-full w-full min-h-0 min-w-0 flex flex-col overflow-hidden",
                (!open || activeTab !== "ai") && "hidden"
              )}
            >
              <KairoAiSidebarView />
            </div>
          )}
        </SidebarContent>

        {activeTab !== "ai" && (
          <button
            type="button"
            onClick={() => openSettings()}
            aria-label={`Open Settings (${KeybindingService.formatDisplay("ctrl+,")})`}
            title={`Open Settings (${KeybindingService.formatDisplay("ctrl+,")})`}
            className="group absolute bottom-3 right-3 z-20 flex size-8 items-center justify-center rounded-full border border-sidebar-border/80 bg-sidebar/90 text-muted-foreground shadow-md backdrop-blur-md transition-all duration-150 hover:border-sidebar-primary/50 hover:bg-sidebar-accent hover:text-sidebar-foreground active:scale-95 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sidebar-ring"
          >
            <Settings className="size-3.5 transition-transform duration-300 ease-out group-hover:rotate-45" />
          </button>
        )}
      </Sidebar>
    </>
  );
}
