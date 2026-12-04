"use client";

import React, { useEffect } from "react";
import { useSettings, SettingsViewTab } from "../store";
import { useWorkspace } from "@/features/workspace/store";
import { SettingsCategoryView } from "./settings-category-view";
import { KeyboardShortcutsSettings } from "./keyboard-shortcuts-settings";
import { AboutSettings } from "./about-settings";
import { Button } from "@/components/ui/button";
import { AnimatedBackground } from "@/components/ui/animated-background";
import { TransitionPanel } from "@/components/ui/transition-panel";
import { LayoutGroup, motion } from "motion/react";
import {
  X,
  Search,
  Palette,
  FileText,
  File,
  Folder,
  FolderSearch,
  Keyboard,
  Settings,
  RotateCcw,
  Sparkles,
  Terminal,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface CategoryNavOption {
  id: SettingsViewTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const CATEGORIES: CategoryNavOption[] = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "editor", label: "Text Editor", icon: FileText },
  { id: "suggestions", label: "Code Suggestions", icon: Sparkles },
  { id: "files", label: "Files & Autosave", icon: File },
  { id: "explorer", label: "File Explorer", icon: Folder },
  { id: "search", label: "Search", icon: FolderSearch },
  { id: "terminal", label: "Terminal", icon: Terminal },
  { id: "shortcuts", label: "Keyboard Shortcuts", icon: Keyboard },
  { id: "about", label: "About", icon: Info },
];

export function SettingsModal() {
  const {
    isSettingsModalOpen,
    closeSettings,
    activeCategory,
    setActiveCategory,
    activeScope,
    setActiveScope,
    searchQuery,
    setSearchQuery,
    resetAll,
  } = useSettings();

  const { activeWorkspace } = useWorkspace();

  // Handle Escape key to close
  useEffect(() => {
    if (!isSettingsModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeSettings();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSettingsModalOpen, closeSettings]);

  if (!isSettingsModalOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="fixed inset-x-0 bottom-0 top-[30px] z-40 flex bg-background text-foreground animate-in fade-in-0 duration-150 ease-out overflow-hidden"
    >
      {/* Full-Height Left Sidebar (below app titlebar) */}
      <aside className="w-56 h-full border-r border-border/60 bg-muted/15 dark:bg-black/10 flex flex-col select-none shrink-0">
        {/* Settings Header inside Sidebar (matches main header h-14) */}
        <div className="h-14 flex items-center gap-2.5 px-4 border-b border-border/60 shrink-0">
          <div className="size-8 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
            <Settings className="size-4" />
          </div>
          <h1 className="text-base font-semibold tracking-tight text-foreground truncate">
            Settings
          </h1>
        </div>

        {/* Centered Scope Selector (User vs Workspace) above Categories */}
        <div className="px-3 pt-3 pb-1 flex justify-center shrink-0">
          <LayoutGroup id="settings-scope">
            <div className="flex items-center p-1 rounded-xl border border-border/50 bg-muted/40 w-full justify-center">
              <button
                type="button"
                onClick={() => setActiveScope("user")}
                className={cn(
                  "relative flex-1 px-2.5 py-1 text-xs font-medium rounded-lg transition-colors duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer active:scale-95 text-center",
                  activeScope === "user"
                    ? "text-foreground font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {activeScope === "user" && (
                  <motion.span
                    layoutId="settings-scope-pill"
                    transition={{ type: "spring", stiffness: 500, damping: 36, mass: 0.5 }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-lg bg-card shadow-xs"
                  />
                )}
                <span className="relative z-10">User</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeWorkspace) {
                    setActiveScope("workspace");
                  }
                }}
                disabled={!activeWorkspace}
                title={
                  activeWorkspace
                    ? `Settings for ${activeWorkspace.name}`
                    : "No workspace currently open"
                }
                className={cn(
                  "relative flex-1 px-2.5 py-1 text-xs font-medium rounded-lg transition-colors duration-140 flex items-center justify-center gap-1 active:scale-95 min-w-0",
                  !activeWorkspace
                    ? "opacity-50 cursor-not-allowed text-muted-foreground"
                    : activeScope === "workspace"
                    ? "text-foreground font-semibold cursor-pointer"
                    : "text-muted-foreground hover:text-foreground cursor-pointer"
                )}
              >
                {activeScope === "workspace" && (
                  <motion.span
                    layoutId="settings-scope-pill"
                    transition={{ type: "spring", stiffness: 500, damping: 36, mass: 0.5 }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-lg bg-card shadow-xs"
                  />
                )}
                <span className="relative z-10 truncate">Workspace</span>
              </button>
            </div>
          </LayoutGroup>
        </div>

        {/* Categories List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 flex flex-col gap-1">
          <span className="text-[10px] font-semibold text-muted-foreground/70 px-3 py-1.5 uppercase tracking-wider">
            Categories
          </span>
          <AnimatedBackground
            defaultValue={searchQuery.trim() ? "" : activeCategory}
            className="rounded-xl bg-card dark:bg-[#2a2a2a] shadow-xs border border-border/50 dark:border-white/10"
            transition={{ type: "spring", bounce: 0.15, duration: 0.25 }}
          >
            {CATEGORIES.map((cat) => {
              const isSelected = activeCategory === cat.id && !searchQuery.trim();
              return (
                <button
                  key={cat.id}
                  data-id={cat.id}
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setActiveCategory(cat.id);
                  }}
                  className={cn(
                    "group relative flex w-full items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors duration-120 text-left cursor-pointer active:scale-98",
                    isSelected
                      ? "text-foreground font-semibold"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  )}
                >
                  <cat.icon
                    className={cn(
                      "size-3.5 shrink-0 transition-colors",
                      isSelected ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                    )}
                  />
                  <span className="truncate">{cat.label}</span>
                </button>
              );
            })}
          </AnimatedBackground>
        </div>
      </aside>

      {/* Right Main Column: Top Bar (Centered Search + Actions) & Content */}
      <div className="flex-1 min-w-0 h-full bg-background text-foreground flex flex-col overflow-hidden">
        {/* Top Header (matches sidebar header h-14) */}
        <div className="h-14 grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-6 border-b border-border/60 bg-transparent shrink-0">
          {/* Left spacer / active workspace indicator */}
          <div className="min-w-0 flex items-center">
            {activeScope === "workspace" && activeWorkspace && (
              <span className="text-[11px] text-muted-foreground font-mono truncate">
                Workspace: {activeWorkspace.name}
              </span>
            )}
          </div>

          {/* Center: Search Bar */}
          <div className="w-full min-w-[260px] sm:w-[360px] md:w-[420px] flex items-center gap-2 px-3 py-1.5 rounded-xl border border-border/60 bg-muted/25 focus-within:border-primary/50 focus-within:bg-background/80 transition-colors">
            <Search className="size-3.5 text-muted-foreground/70 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings (e.g. font, theme, autosave)..."
              className="flex-1 min-w-0 bg-transparent text-xs text-foreground placeholder:text-muted-foreground/60 outline-none font-sans"
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-[10px] text-muted-foreground hover:text-foreground px-1.5 py-0.5 rounded-full hover:bg-muted/60 transition-colors cursor-pointer active:scale-95 shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          {/* Right Actions: Reset All & Close */}
          <div className="flex items-center justify-end gap-2 shrink-0">
            <Button
              variant="outline"
              size="xs"
              onClick={() => resetAll(activeScope)}
              title={`Reset all ${activeScope} settings to defaults`}
              className="rounded-xl h-8 px-3 text-xs cursor-pointer group active:scale-95 transition-all duration-120"
            >
              <RotateCcw className="size-3 mr-1.5 transition-transform duration-300 group-hover:rotate-180" />
              Reset All
            </Button>
            <button
              type="button"
              onClick={closeSettings}
              title="Close Settings (Esc)"
              className="size-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-all cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Settings Pane */}
        <div className="flex-1 min-h-0 min-w-0 p-6 md:p-8 overflow-y-auto bg-transparent">
          <TransitionPanel
            activeIndex={
              searchQuery.trim()
                ? CATEGORIES.length
                : Math.max(0, CATEGORIES.findIndex((c) => c.id === activeCategory))
            }
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            variants={{
              enter: { opacity: 0, y: 4 },
              center: { opacity: 1, y: 0 },
              exit: { opacity: 0, y: -4 },
            }}
          >
            {[
              ...CATEGORIES.map((cat) => (
                <div key={cat.id}>
                  {cat.id === "shortcuts" ? (
                    <KeyboardShortcutsSettings />
                  ) : cat.id === "about" ? (
                    <AboutSettings />
                  ) : (
                    <SettingsCategoryView />
                  )}
                </div>
              )),
              <div key="search-results">
                <SettingsCategoryView />
              </div>,
            ]}
          </TransitionPanel>
        </div>
      </div>
    </div>
  );
}
