"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useFileExplorer, findNodesByPaths } from "../store";
import { useWorkspace } from "../../workspace/store";
import { FileTreeNode, InlineCreationInput } from "./file-tree-node";
import { FileSystemNode } from "../types";
import { normalizePath, dirname, isDescendant } from "@/lib/tauri-ipc";
import { ideEvents } from "@/lib/events";
import { FileExplorerService } from "../service";
import { AlertCircle, X } from "lucide-react";

interface ExplorerTreeProps {
  onOpenContextMenu: (e: React.MouseEvent, node: FileSystemNode | null) => void;
}

export function ExplorerTree({ onOpenContextMenu }: ExplorerTreeProps) {
  const { activeWorkspace } = useWorkspace();
  const treeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return ideEvents.on("explorer:focus", () => {
      setTimeout(() => {
        treeRef.current?.focus();
      }, 0);
    });
  }, []);
  const {
    nodes,
    displayNodes,
    isLoading,
    error,
    clearError,
    inlineAction,
    expandedPaths,
    compactMode,
    selectNode,
    handleKeyDown,
    handleDrop,
    moveSelectedTo,
    filterQuery,
    refresh,
  } = useFileExplorer();

  const ROW_HEIGHT = 24;
  const VIRTUALIZE_THRESHOLD = 150;
  const OVERSCAN = 20;
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);

  useEffect(() => {
    const el = treeRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    setViewportHeight(el.clientHeight || 600);
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height;
      if (h && h > 0) setViewportHeight(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleTreeScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  type FlatRow =
    | { kind: "node"; key: string; node: FileSystemNode; depth: number }
    | { kind: "create"; key: string; depth: number; createType: "create-file" | "create-folder" }
    | { kind: "empty"; key: string; depth: number };

  const flatRows = useMemo<FlatRow[]>(() => {
    const rows: FlatRow[] = [];
    const walk = (list: FileSystemNode[], depth: number) => {
      for (const item of list) {
        let activeItem = item;
        if (compactMode && item.type === "directory") {
          let cur = item;
          while (
            cur.type === "directory" &&
            (cur.isExpanded || expandedPaths.has(normalizePath(cur.path))) &&
            cur.children &&
            cur.children.length === 1 &&
            cur.children[0].type === "directory"
          ) {
            const child = cur.children[0];
            const curNorm = normalizePath(cur.path);
            const childNorm = normalizePath(child.path);
            const hasInlineOnCur =
              inlineAction &&
              ((inlineAction.targetNodeId && normalizePath(inlineAction.targetNodeId) === curNorm) ||
                normalizePath(inlineAction.parentPath) === curNorm);
            const hasInlineOnChild =
              inlineAction?.targetNodeId && normalizePath(inlineAction.targetNodeId) === childNorm;
            if (hasInlineOnCur || hasInlineOnChild) break;
            cur = child;
          }
          activeItem = cur;
        }

        const itemNorm = normalizePath(activeItem.path);
        rows.push({ kind: "node", key: item.path, node: item, depth });

        const isDir = activeItem.type === "directory";
        const isExp = activeItem.isExpanded || (isDir && expandedPaths.has(itemNorm));
        if (isDir && isExp) {
          const isCreating =
            inlineAction &&
            (inlineAction.type === "create-file" || inlineAction.type === "create-folder") &&
            normalizePath(inlineAction.parentPath) === itemNorm;
          if (isCreating) {
            rows.push({
              kind: "create",
              key: `create:${itemNorm}`,
              depth: depth + 1,
              createType: inlineAction.type as "create-file" | "create-folder",
            });
          }
          if (activeItem.children && activeItem.children.length > 0) {
            walk(activeItem.children, depth + 1);
          } else if (!activeItem.isLoading && !isCreating) {
            rows.push({ kind: "empty", key: `empty:${itemNorm}`, depth: depth + 1 });
          }
        }
      }
    };
    walk(displayNodes, 0);
    return rows;
  }, [displayNodes, compactMode, expandedPaths, inlineAction]);

  const useVirtualization = flatRows.length > VIRTUALIZE_THRESHOLD;
  const startIndex = useVirtualization
    ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
    : 0;
  const visibleCount = useVirtualization
    ? Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2
    : flatRows.length;
  const endIndex = useVirtualization
    ? Math.min(flatRows.length, startIndex + visibleCount)
    : flatRows.length;

  const [isRootDragOver, setIsRootDragOver] = useState(false);

  const handleRootDragOver = (e: React.DragEvent) => {
    if (!activeWorkspace) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setIsRootDragOver(true);
  };

  const handleRootDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsRootDragOver(false);
  };

  const handleRootDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsRootDragOver(false);

    if (!activeWorkspace) return;

    // Check for OS files / folders drag-and-drop
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && !e.dataTransfer.getData("text/plain")) {
      const imported = await FileExplorerService.importExternalFiles(e.dataTransfer, activeWorkspace.rootPath);
      if (imported.length > 0) {
        await refresh(activeWorkspace.rootPath);
      }
      return;
    }

    // Check if bulk JSON payload exists
    const jsonPayload = e.dataTransfer.getData("application/json");
    if (jsonPayload) {
      try {
        const paths: string[] = JSON.parse(jsonPayload);
        const nodesToMove = findNodesByPaths(nodes, new Set(paths));
        if (nodesToMove.length > 0) {
          await moveSelectedTo(activeWorkspace.rootPath, nodesToMove);
          return;
        }
      } catch {
        // Fallback to single text
      }
    }

    const sourcePath = e.dataTransfer.getData("text/plain");
    const normSource = sourcePath ? normalizePath(sourcePath) : "";
    const normRoot = normalizePath(activeWorkspace.rootPath);
    if (!normSource || normSource.toLowerCase() === normRoot.toLowerCase()) return;

    // Already directly under root
    if (dirname(normSource).toLowerCase() === normRoot.toLowerCase()) {
      return;
    }

    // Cannot drop parent into its own child
    if (isDescendant(normSource, normRoot)) {
      return;
    }

    const singleNode = findNodesByPaths(nodes, new Set([sourcePath]));
    if (singleNode.length > 0) {
      await moveSelectedTo(activeWorkspace.rootPath, singleNode);
    } else {
      await handleDrop(sourcePath, activeWorkspace.rootPath);
    }
  };

  const isCreatingRootChild =
    activeWorkspace &&
    inlineAction &&
    (inlineAction.type === "create-file" || inlineAction.type === "create-folder") &&
    normalizePath(inlineAction.parentPath) === normalizePath(activeWorkspace.rootPath);

  if (!activeWorkspace) return null;

  return (
    <div
      ref={treeRef}
      role="tree"
      aria-label="Files Explorer"
      aria-multiselectable="true"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onScroll={handleTreeScroll}
      onClick={() => selectNode(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        selectNode(null);
        onOpenContextMenu(e, null);
      }}
      onDragOver={handleRootDragOver}
      onDragLeave={handleRootDragLeave}
      onDrop={handleRootDrop}
      data-file-explorer="true"
      data-folder-path={activeWorkspace.rootPath}
      className={`relative flex flex-col flex-1 min-h-0 w-full outline-none select-none overflow-y-auto no-scrollbar pt-1.5 pb-16 px-1 transition-colors focus-visible:ring-1 focus-visible:ring-sidebar-ring/40 ${
        isRootDragOver ? "bg-sidebar-primary/5 ring-1 ring-inset ring-sidebar-primary/30" : ""
      }`}
    >
      {/* Visual drop indicator */}
      {isRootDragOver && (
        <div className="pointer-events-none sticky top-2 z-20 mx-2 mb-2 flex items-center justify-center rounded border border-dashed border-sidebar-primary/50 bg-sidebar-primary/10 py-2 text-[11px] font-medium text-sidebar-primary shadow-sm backdrop-blur-xs animate-in fade-in-0 zoom-in-[0.98] duration-140 ease-out">
          Drop files or folders to add to root
        </div>
      )}
      {/* Error alert banner */}
      {error && (
        <div className="mx-2 mb-2 flex items-start gap-2 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
          <AlertCircle className="size-4 shrink-0 mt-0.5" />
          <div className="flex-1 leading-tight">{error}</div>
          <button
            onClick={clearError}
            className="text-destructive/70 hover:text-destructive shrink-0 cursor-pointer"
            title="Dismiss error"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Inline root child creation */}
      {isCreatingRootChild && (
        <InlineCreationInput
          depth={0}
          type={inlineAction.type as "create-file" | "create-folder"}
        />
      )}

      {/* Loading Skeleton */}
      {isLoading && displayNodes.length === 0 ? (
        <div className="flex flex-col gap-2 p-3">
          <div className="h-4 w-3/4 rounded bg-muted/40 animate-pulse" />
          <div className="h-4 w-1/2 rounded bg-muted/40 animate-pulse" />
          <div className="h-4 w-2/3 rounded bg-muted/40 animate-pulse" />
          <div className="h-4 w-4/5 rounded bg-muted/40 animate-pulse" />
        </div>
      ) : displayNodes.length === 0 && !isCreatingRootChild ? (
        <div className="flex flex-col items-center justify-center py-8 text-center text-xs text-muted-foreground animate-in fade-in-0 duration-160 ease-out">
          {filterQuery ? (
            <>
              <span>No files matching &ldquo;{filterQuery}&rdquo;</span>
              <span className="text-[10px] mt-1 text-muted-foreground/70">
                Press Esc to clear the search filter
              </span>
            </>
          ) : (
            <>
              <span>Folder is empty</span>
              <span className="text-[10px] mt-1 text-muted-foreground/70">
                Right-click to create a file or folder
              </span>
            </>
          )}
        </div>
      ) : useVirtualization ? (
        <>
          {startIndex > 0 && <div style={{ height: startIndex * ROW_HEIGHT }} aria-hidden="true" />}
          {flatRows.slice(startIndex, endIndex).map((row) => {
            if (row.kind === "create") {
              return (
                <InlineCreationInput
                  key={row.key}
                  depth={row.depth}
                  type={row.createType}
                />
              );
            }
            if (row.kind === "empty") {
              return (
                <div
                  key={row.key}
                  style={{ paddingLeft: `${row.depth * 14 + 20}px` }}
                  className="py-1 text-[11px] text-muted-foreground/60 italic"
                >
                  (empty)
                </div>
              );
            }
            return (
              <FileTreeNode
                key={row.key}
                node={row.node}
                depth={row.depth}
                onOpenContextMenu={onOpenContextMenu}
                suppressChildren
              />
            );
          })}
          {endIndex < flatRows.length && (
            <div style={{ height: (flatRows.length - endIndex) * ROW_HEIGHT }} aria-hidden="true" />
          )}
        </>
      ) : (
        displayNodes.map((node) => (
          <FileTreeNode
            key={node.path}
            node={node}
            depth={0}
            onOpenContextMenu={onOpenContextMenu}
          />
        ))
      )}
    </div>
  );
}

