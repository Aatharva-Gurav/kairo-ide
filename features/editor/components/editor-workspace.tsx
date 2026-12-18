"use client";

import React, { useState, useRef } from "react";
import { useEditor } from "../store";
import dynamic from "next/dynamic";
import { EditorTabs } from "./editor-tabs";
import { EditorBreadcrumb } from "./editor-breadcrumb";
import { EditorEmptyState } from "./editor-empty-state";
import { DocumentEditorSurface } from "./document-editor-surface";
import { CloseConfirmModal } from "./close-confirm-modal";
import { installMonacoWorkerStub } from "@/lib/monaco-worker-stub";

const GoToLineModal = dynamic(
  () => import("./go-to-line-modal").then((m) => m.GoToLineModal),
  { ssr: false }
);

// Early client-side registration of the shared worker stub before the editor
// module finishes loading, to prevent any loader or worker ErrorEvent.
// Idempotent — see lib/monaco-worker-stub.ts for the full implementation.
installMonacoWorkerStub();

import { SplitEditorPane } from "./split-editor-pane";
import { cn } from "@/lib/utils";

export function EditorWorkspace() {
  const {
    activeDocument,
    documents,
    isSplit,
    splitDirection,
    splitDocument,
    splitRatio,
    setSplitRatio,
    handleCursorChange,
    focusPane,
  } = useEditor();

  const [isDraggingDivider, setIsDraggingDivider] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const isDragging = isDraggingDivider;

  React.useEffect(() => {
    if (!isDraggingDivider) return;

    let rafId: number | null = null;
    const handleMouseMove = (e: MouseEvent) => {
      const clientX = e.clientX;
      const clientY = e.clientY;
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (!containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();

        if (splitDirection === "vertical") {
          const newRatio = (clientY - rect.top) / rect.height;
          setSplitRatio(Math.min(Math.max(newRatio, 0.15), 0.85));
        } else {
          const newRatio = (clientX - rect.left) / rect.width;
          setSplitRatio(Math.min(Math.max(newRatio, 0.15), 0.85));
        }
      });
    };

    const handleMouseUp = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      setIsDraggingDivider(false);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDraggingDivider, splitDirection, setSplitRatio]);

  return (
    <div className="flex flex-1 flex-col h-full w-full overflow-hidden bg-background relative">
      {/* Editor Tabs (Hidden when no file is open) */}
      {documents.length > 0 && <EditorTabs />}

      {/* Main Document Content or Empty State */}
      {activeDocument ? (
        isSplit && splitDocument ? (
          /* 2-Pane Split (Horizontal or Vertical) */
          <div
            ref={containerRef}
            className={cn(
              "flex flex-1 h-full w-full overflow-hidden relative",
              splitDirection === "vertical" ? "flex-col" : "flex-row",
              isDragging &&
                (splitDirection === "vertical"
                  ? "select-none cursor-row-resize"
                  : "select-none cursor-col-resize")
            )}
          >
            {/* Primary Pane (Left or Top) */}
            <div
              onMouseDown={() => {
                if (activeDocument) focusPane("primary", activeDocument.path);
              }}
              style={
                splitDirection === "vertical"
                  ? { height: `${splitRatio * 100}%` }
                  : { width: `${splitRatio * 100}%` }
              }
              className={cn(
                "flex flex-col overflow-hidden relative",
                splitDirection === "vertical"
                  ? "w-full min-h-[100px]"
                  : "h-full min-w-[150px]"
              )}
            >
              <EditorBreadcrumb document={activeDocument} />
              <DocumentEditorSurface
                document={activeDocument}
                paneId="primary"
                onCursorChange={handleCursorChange}
              />
            </div>

            {/* Draggable Divider */}
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                setIsDraggingDivider(true);
              }}
              className={cn(
                "transition-colors z-20 shrink-0 bg-border/70 flex items-center justify-center group",
                splitDirection === "vertical"
                  ? "h-1.5 w-full cursor-row-resize hover:bg-sidebar-primary/50"
                  : "w-1.5 h-full cursor-col-resize hover:bg-sidebar-primary/50",
                isDragging && "bg-sidebar-primary ring-1 ring-sidebar-primary"
              )}
              title={
                splitDirection === "vertical"
                  ? "Drag to resize split rows"
                  : "Drag to resize split view"
              }
            >
              <div
                className={cn(
                  "rounded-full bg-muted-foreground/30 group-hover:bg-sidebar-primary transition-colors",
                  splitDirection === "vertical" ? "h-0.5 w-8" : "w-0.5 h-8"
                )}
              />
            </div>

            {/* Secondary Split Pane (Right or Bottom) */}
            <div
              onMouseDown={() => {
                if (splitDocument) focusPane("split", splitDocument.path);
              }}
              className={cn(
                "flex-1 flex flex-col overflow-hidden relative",
                splitDirection === "vertical"
                  ? "w-full min-h-[100px]"
                  : "h-full min-w-[150px]"
              )}
            >
              <SplitEditorPane
                document={splitDocument}
                isVertical={splitDirection === "vertical"}
                onCursorChange={handleCursorChange}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col h-full w-full overflow-hidden relative">
            <EditorBreadcrumb document={activeDocument} />
            <DocumentEditorSurface
              document={activeDocument}
              paneId="primary"
              onCursorChange={handleCursorChange}
            />
          </div>
        )
      ) : (
        <EditorEmptyState />
      )}

      {/* Global Modals */}
      <CloseConfirmModal />
      <GoToLineModal />
    </div>
  );
}
