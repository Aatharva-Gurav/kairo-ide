"use client";

import React from "react";
import { useEditor } from "../store";
import { Code, Search, Folder, File } from "lucide-react";
import { KairoBrandIcon } from "@/components/kairo-brand-icon";
import { TextEffect } from "@/components/ui/text-effect";
import { ideEvents } from "@/lib/events";

export function EditorEmptyState() {
  const { setQuickOpenVisible, formatActiveDocument, openFileDialog } = useEditor();

  const handleOpenFile = async () => {
    await openFileDialog();
  };

  return (
    <div className="h-full w-full flex flex-col items-center justify-center p-8 text-center select-none bg-background animate-in fade-in-50 zoom-in-[0.98] duration-220 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="mb-3 animate-in fade-in-0 zoom-in-95 duration-220 ease-[cubic-bezier(0.16,1,0.3,1)]">
        <KairoBrandIcon size={48} className="rounded-xl shadow-lg hover:scale-105 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]" />
      </div>

      <h2 className="text-base font-semibold tracking-tight text-foreground">
        <TextEffect per="word" preset="fade" as="span">
          No File Open
        </TextEffect>
      </h2>
      <p className="text-xs text-muted-foreground mt-1 max-w-sm leading-relaxed animate-in fade-in-0 slide-in-from-bottom-1 duration-200 delay-75 fill-mode-both">
        Select a file from the explorer on the right or use keyboard shortcuts to quickly navigate your project.
      </p>

      {/* Keyboard Shortcuts Reference */}
      <div className="mt-6 flex flex-col gap-1 text-xs max-w-xs w-full animate-in fade-in-0 slide-in-from-bottom-1.5 duration-220 delay-100 fill-mode-both">
        <button
          type="button"
          onClick={handleOpenFile}
          className="group flex items-center justify-between px-3 py-1.5 cursor-pointer hover:bg-muted/40 rounded-lg text-muted-foreground hover:text-foreground transition-colors duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] text-left"
        >
          <div className="flex items-center gap-2">
            <File className="size-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
            <span className="font-medium">Open File</span>
          </div>
          <kbd className="kbd-shortcut font-medium">
            Ctrl + O
          </kbd>
        </button>

        <button
          type="button"
          onClick={() => setQuickOpenVisible(true)}
          className="group flex items-center justify-between px-3 py-1.5 cursor-pointer hover:bg-muted/40 rounded-lg text-muted-foreground hover:text-foreground transition-colors duration-120 ease-out active:scale-[0.98] text-left"
        >
          <div className="flex items-center gap-2">
            <Folder className="size-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
            <span className="font-medium">Quick Open File</span>
          </div>
          <kbd className="kbd-shortcut font-medium">
            Ctrl + P
          </kbd>
        </button>

        <button
          type="button"
          onClick={() => ideEvents.emit("sidebar:switch-tab", "search")}
          className="group flex items-center justify-between px-3 py-1.5 cursor-pointer hover:bg-muted/40 rounded-lg text-muted-foreground hover:text-foreground transition-colors duration-120 ease-out active:scale-[0.98] text-left"
        >
          <div className="flex items-center gap-2">
            <Search className="size-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
            <span>Find in Workspace</span>
          </div>
          <kbd className="kbd-shortcut font-medium">
            Ctrl + Shift + F
          </kbd>
        </button>

        <button
          type="button"
          onClick={() => formatActiveDocument()}
          className="group flex items-center justify-between px-3 py-1.5 cursor-pointer hover:bg-muted/40 rounded-lg text-muted-foreground hover:text-foreground transition-colors duration-120 ease-out active:scale-[0.98] text-left"
        >
          <div className="flex items-center gap-2">
            <Code className="size-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
            <span>Format Document</span>
          </div>
          <kbd className="kbd-shortcut font-medium">
            Shift + Alt + F
          </kbd>
        </button>
      </div>
    </div>
  );
}
