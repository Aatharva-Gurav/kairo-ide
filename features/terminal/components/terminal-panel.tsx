"use client";

import React, { useState, useEffect } from "react";
import { useTerminal } from "../store";
import { TerminalPanelResizer } from "./terminal-panel-resizer";
import { TerminalPanelHeader } from "./terminal-panel-header";
import { TerminalSplitLayout } from "./terminal-split-layout";
import { TerminalSessionSidebar } from "./terminal-session-sidebar";
import { TerminalFindWidget } from "./terminal-find-widget";
import { ideEvents } from "@/lib/events";
import { cn } from "@/lib/utils";

interface TerminalPanelProps {
  className?: string;
}

export function TerminalPanel({ className }: TerminalPanelProps) {
  const {
    isOpen,
    isMaximized,
    panelHeight,
    setPanelHeight,
    sessions,
  } = useTerminal();
  const [isFindOpen, setIsFindOpen] = useState(false);

  // Trigger resize event when sessions length changes to adjust terminal canvas
  useEffect(() => {
    const timer = setTimeout(() => {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("resize"));
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [sessions.length]);

  // Open find widget when triggered via command/keybinding
  useEffect(() => {
    return ideEvents.on("terminal:find", () => {
      if (isOpen) {
        setIsFindOpen(true);
      }
    });
  }, [isOpen]);

  // If panel is not open and no sessions exist, do not mount DOM;
  // if sessions exist, keep mounted with CSS hidden to avoid detaching xterm DOM on hide/show.
  if (!isOpen && sessions.length === 0) return null;

  return (
    <aside
      role="region"
      aria-label="Integrated Terminal"
      aria-hidden={!isOpen}
      data-terminal-panel="true"
      style={{
        height: isMaximized ? "100%" : `${panelHeight}px`,
      }}
      className={cn(
        "relative flex flex-col w-full shrink-0 bg-background z-20 select-none",
        !isOpen && "hidden",
        isMaximized
          ? "border-0 flex-1 min-h-0 h-full rounded-none"
          : "border-t border-border/70 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] overflow-hidden",
        className
      )}
    >
      {/* Draggable Panel Resizer (Hidden when maximized) */}
      {!isMaximized && (
        <TerminalPanelResizer
          height={panelHeight}
          onResize={setPanelHeight}
        />
      )}

      {/* Terminal Panel Header */}
      <TerminalPanelHeader
        onToggleFind={() => setIsFindOpen((prev) => !prev)}
        isFindOpen={isFindOpen}
      />

      {/* Terminal Content Area (Workspace + Conditional Floating Sessions Sidebar) */}
      <div className="relative flex flex-1 min-h-0 w-full overflow-hidden bg-background">
        {/* Terminal Canvas Workspace (Single or Split Views) */}
        <div className="flex-1 min-w-0 h-full overflow-hidden relative">
          <TerminalSplitLayout onOpenFind={() => setIsFindOpen(true)} />

          {/* Floating In-Terminal Find Widget */}
          {isFindOpen && (
            <TerminalFindWidget
              onClose={() => setIsFindOpen(false)}
              className={sessions.length > 1 ? "right-14" : "right-4"}
            />
          )}
        </div>

        {/* Floating Session Sidebar (Only visible when >1 terminal) */}
        {sessions.length > 1 && <TerminalSessionSidebar />}
      </div>
    </aside>
  );
}
