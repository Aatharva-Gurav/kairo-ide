"use client";

import * as React from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import { useWorkspace } from "@/features/workspace/store";
import { useSettings } from "@/features/settings/store";
import { KeybindingService } from "@/features/commands/keybinding.service";
import { ideEvents } from "@/lib/events";
import { EmptyWorkspaceView } from "@/features/workspace/components/empty-workspace-view";
import { FileExplorer } from "@/features/file-explorer/components/file-explorer";
import { WorkspaceSearchPanel } from "@/features/search/components/workspace-search-panel";
import {
  PanelLeft,
  PanelRight,
  Folder,
  Search,
  Settings,
} from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { cn } from "@/lib/utils";

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { activeWorkspace, recentWorkspaces, clearRecent } = useWorkspace();
  const { open, setOpen, toggleSidebar } = useSidebar();
  const { openSettings } = useSettings();
  const [activeTab, setActiveTab] = React.useState<"explorer" | "search">("explorer");

  const openRef = React.useRef(open);
  React.useEffect(() => {
    openRef.current = open;
  }, [open]);

  // Switch sidebar tab via event bus (e.g. from search command)
  React.useEffect(() => {
    return ideEvents.on("sidebar:switch-tab", (tab) => {
      setActiveTab(tab);
      if (!openRef.current) {
        setOpen(true);
      }
    });
  }, [setOpen]);

  return (
    <>
      {/* Punch-hole design sidebar toggle button */}
      <button
        type="button"
        onClick={toggleSidebar}
        aria-label={open ? "Hide Sidebar (Ctrl+B)" : "Show Sidebar (Ctrl+B)"}
        title={open ? "Hide Sidebar (Ctrl+B)" : "Show Sidebar (Ctrl+B)"}
        className={cn(
          "fixed z-40 flex items-center justify-center transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer select-none size-7 rounded-md active:scale-95 border backdrop-blur-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sidebar-ring shadow-xs",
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
        {activeWorkspace ? (
          <SidebarHeader className="h-10 justify-center pr-2.5 pl-11 border-b border-sidebar-border/80">
            <LayoutGroup id="sidebar-tabs">
              <div className="relative flex items-center p-0.5 rounded-lg bg-sidebar-accent/40 border border-sidebar-border/60 min-w-0 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setActiveTab("explorer")}
                  title="File Explorer"
                  className={cn(
                    "group relative flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0 active:scale-97",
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
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Folder className="size-3.5" />
                    <span className="tracking-tight">Explorer</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("search")}
                  title="Search Workspace (Ctrl+Shift+F)"
                  className={cn(
                    "group relative flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0 active:scale-97",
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
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Search className="size-3.5" />
                    <span className="tracking-tight">Search</span>
                  </span>
                </button>
              </div>
            </LayoutGroup>
          </SidebarHeader>
        ) : (
          <SidebarHeader className="h-10 justify-between pr-3 pl-11 border-b border-sidebar-border/80 flex flex-row items-center">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground font-mono truncate">
                Recent Projects
              </span>
            </div>
            {(recentWorkspaces?.length ?? 0) > 0 && (
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] text-muted-foreground font-mono">
                  {recentWorkspaces?.length ?? 0}
                </span>
                <button
                  type="button"
                  onClick={clearRecent}
                  className="text-[10px] text-muted-foreground hover:text-destructive cursor-pointer transition-colors active:scale-95"
                  title="Clear all recent projects"
                >
                  Clear
                </button>
              </div>
            )}
          </SidebarHeader>
        )}

        <SidebarContent className="relative flex-1 min-h-0 overflow-hidden">
          {!activeWorkspace ? (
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
          )}
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border/70 p-1.5 bg-sidebar/80 backdrop-blur-xs">
          <button
            type="button"
            onClick={() => openSettings()}
            title="Open Settings (Ctrl+,)"
            className="group flex items-center gap-2 w-full px-2.5 py-1.5 rounded-md text-xs font-medium text-muted-foreground hover:text-sidebar-foreground hover:bg-sidebar-accent/60 transition-all duration-140 cursor-pointer select-none active:scale-[0.98]"
          >
            <Settings className="size-3.5 transition-transform duration-300 ease-out group-hover:rotate-45 text-muted-foreground group-hover:text-sidebar-foreground" />
            <span className="tracking-tight">Settings</span>
            <kbd className="ml-auto kbd-shortcut transition-colors group-hover:border-sidebar-primary/40 group-hover:text-sidebar-foreground">
              {KeybindingService.formatDisplay("ctrl+,")}
            </kbd>
          </button>
        </SidebarFooter>
      </Sidebar>
    </>
  );
}
