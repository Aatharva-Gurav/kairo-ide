"use client";

import React, { useState, useRef, useEffect } from "react";
import { FileSystemNode } from "../types";
import { useFileExplorer, findNodesByPaths } from "../store";
import { FileIcon } from "./file-icon";
import { ChevronRight } from "lucide-react";
import { normalizePath, isDescendant, dirname } from "@/lib/tauri-ipc";
import { cn } from "@/lib/utils";
import { FileExplorerService } from "../service";
import { useDirtyPaths } from "@/features/editor/store";

interface FileTreeNodeProps {
  node: FileSystemNode;
  depth?: number;
  onOpenContextMenu: (e: React.MouseEvent, node: FileSystemNode) => void;
  suppressChildren?: boolean;
}

// Tracks the paths currently being dragged internally so dragover can validate
// targets even when dataTransfer.getData is restricted by the browser.
let activeDraggedPaths: string[] = [];

export const FileTreeNode = React.memo(function FileTreeNode({
  node,
  depth = 0,
  onOpenContextMenu,
  suppressChildren = false,
}: FileTreeNodeProps) {
  const {
    nodes,
    selectedPaths,
    focusedNode,
    expandedPaths,
    clipboard,
    inlineAction,
    compactMode,
    toggleExpand,
    selectNode,
    openFile,
    commitInlineAction,
    cancelInlineAction,
    handleDrop,
    moveSelectedTo,
    refresh,
  } = useFileExplorer();

  const dirtyPaths = useDirtyPaths();
  const [isDragOver, setIsDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const hoverTimerRef = useRef<NodeJS.Timeout | null>(null);

  // When compactMode is enabled, collapse single-child expanded directory chains (e.g. src/components)
  const { displayChain, targetNode } = React.useMemo(() => {
    if (!compactMode || node.type !== "directory") {
      return { displayChain: [node], targetNode: node };
    }
    const chain: FileSystemNode[] = [node];
    let cur = node;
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
      chain.push(child);
      cur = child;
    }
    return { displayChain: chain, targetNode: cur };
  }, [compactMode, node, expandedPaths, inlineAction]);

  const activeNode = targetNode;
  const displayName = displayChain.map((n) => n.name).join("/");
  const isDirectory = activeNode.type === "directory";
  const nodeNorm = normalizePath(activeNode.path);
  const isExpanded =
    activeNode.isExpanded || (isDirectory && expandedPaths.has(nodeNorm));
  const isSelected = selectedPaths.has(nodeNorm);
  const isFocused =
    focusedNode && normalizePath(focusedNode.path) === nodeNorm;
  const isCut =
    clipboard?.type === "cut" &&
    clipboard.sourceNodes.some((n) => normalizePath(n.path) === nodeNorm);
  const isDirty = !isDirectory && dirtyPaths.has(nodeNorm);

  const isRenaming =
    inlineAction?.type === "rename" &&
    inlineAction.targetNodeId &&
    normalizePath(inlineAction.targetNodeId) === nodeNorm;

  const isCreatingChild =
    inlineAction &&
    (inlineAction.type === "create-file" || inlineAction.type === "create-folder") &&
    normalizePath(inlineAction.parentPath) === nodeNorm;

  useEffect(() => {
    if (isRenaming && inputRef.current) {
      inputRef.current.focus();
      const name = activeNode.name;
      const lastDot = name.lastIndexOf(".");
      if (lastDot > 0 && !isDirectory) {
        inputRef.current.setSelectionRange(0, lastDot);
      } else {
        inputRef.current.select();
      }
    }
  }, [isRenaming, activeNode.name, isDirectory]);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  // Drag & Drop
  const handleDragStart = (e: React.DragEvent) => {
    e.stopPropagation();
    if (selectedPaths.size > 1 && selectedPaths.has(nodeNorm)) {
      const paths = Array.from(selectedPaths);
      activeDraggedPaths = paths.map((p) => normalizePath(p));
      e.dataTransfer.setData("application/json", JSON.stringify(paths));
      // Custom multi-item drag preview badge
      const dragBadge = document.createElement("div");
      dragBadge.style.position = "absolute";
      dragBadge.style.top = "-9999px";
      dragBadge.style.left = "-9999px";
      dragBadge.style.padding = "3px 9px";
      dragBadge.style.borderRadius = "9999px";
      dragBadge.style.background = "var(--primary, #3b82f6)";
      dragBadge.style.color = "#ffffff";
      dragBadge.style.fontSize = "11px";
      dragBadge.style.fontWeight = "600";
      dragBadge.style.fontFamily = "monospace";
      dragBadge.style.boxShadow = "0 4px 12px rgba(0,0,0,0.3)";
      dragBadge.style.pointerEvents = "none";
      dragBadge.style.zIndex = "99999";
      dragBadge.innerText = `${selectedPaths.size} items`;
      document.body.appendChild(dragBadge);
      e.dataTransfer.setDragImage(dragBadge, 12, 12);
      setTimeout(() => {
        if (document.body.contains(dragBadge)) {
          document.body.removeChild(dragBadge);
        }
      }, 0);
    } else {
      activeDraggedPaths = [nodeNorm];
    }
    e.dataTransfer.setData("text/plain", activeNode.path);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragEnd = () => {
    activeDraggedPaths = [];
    setIsDragOver(false);
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // Prevent dropping onto self or into a descendant of any dragged item
    if (activeDraggedPaths.length > 0) {
      const isDroppingIntoSelfOrChild = activeDraggedPaths.some((norm) => {
        return norm === nodeNorm || isDescendant(norm, nodeNorm);
      });

      if (isDroppingIntoSelfOrChild) {
        e.dataTransfer.dropEffect = "none";
        setIsDragOver(false);
        return;
      }
    }

    e.dataTransfer.dropEffect = activeDraggedPaths.length > 0 ? "move" : "copy";
    setIsDragOver(true);

    // Auto-expand folder on hover during drag (600ms)
    if (isDirectory && !isExpanded && !hoverTimerRef.current) {
      hoverTimerRef.current = setTimeout(() => {
        toggleExpand(activeNode);
        hoverTimerRef.current = null;
      }, 600);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const handleNodeDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }

    // Determine target directory: if folder, drop directly inside; if file, drop into file's parent directory
    const targetDir = isDirectory ? activeNode.path : (activeNode.parentPath || dirname(activeNode.path));

    // 1. External files dropped from OS/Computer
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && !e.dataTransfer.getData("text/plain")) {
      await FileExplorerService.importExternalFiles(e.dataTransfer, targetDir);
      await refresh(targetDir);
      return;
    }

    // 2. Multi-item internal drag payload
    const jsonPayload = e.dataTransfer.getData("application/json");
    if (jsonPayload) {
      try {
        const paths: string[] = JSON.parse(jsonPayload);
        const nodesToMove = findNodesByPaths(nodes, new Set(paths));
        if (nodesToMove.length > 0) {
          await moveSelectedTo(targetDir, nodesToMove);
          return;
        }
      } catch {
        // Fallback to plain text
      }
    }

    // 3. Single-item internal drag
    const sourcePath = e.dataTransfer.getData("text/plain");
    if (
      !sourcePath ||
      sourcePath.toLowerCase() === targetDir.toLowerCase() ||
      dirname(sourcePath).toLowerCase() === targetDir.toLowerCase()
    ) {
      return;
    }

    if (isDescendant(sourcePath, targetDir)) {
      return;
    }

    const singleNode = findNodesByPaths(nodes, new Set([sourcePath]));
    if (singleNode.length > 0) {
      await moveSelectedTo(targetDir, singleNode);
    } else {
      await handleDrop(sourcePath, targetDir);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitInlineAction(e.currentTarget.value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelInlineAction();
    }
  };

  const handleInputBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    commitInlineAction(e.currentTarget.value);
  };

  return (
    <div className="flex flex-col select-none">
      <div
        data-node-path={activeNode.path}
        data-folder-path={isDirectory ? activeNode.path : (activeNode.parentPath || dirname(activeNode.path))}
        data-is-directory={isDirectory ? "true" : "false"}
        draggable={!isRenaming}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleNodeDrop}
        onClick={(e) => {
          e.stopPropagation();
          if (e.ctrlKey || e.metaKey || e.shiftKey) {
            selectNode(activeNode, true, e.shiftKey);
          } else {
            openFile(activeNode);
          }
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          openFile(activeNode);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!selectedPaths.has(nodeNorm)) {
            selectNode(activeNode, false, false);
          }
          onOpenContextMenu(e, activeNode);
        }}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
        className={cn(
          "group relative flex w-full items-center gap-1.5 pr-2 text-xs transition-colors duration-120 ease-out cursor-pointer rounded-xs select-none",
          compactMode ? "h-5.5" : "h-6.5",
          isSelected
            ? cn(
                selectedPaths.size > 1
                  ? "bg-primary/15 text-foreground font-medium shadow-2xs before:absolute before:left-0 before:top-0.5 before:bottom-0.5 before:w-1 before:bg-primary before:rounded-r-sm"
                  : "bg-sidebar-accent text-sidebar-accent-foreground font-medium shadow-2xs before:absolute before:left-0 before:top-1 before:bottom-1 before:w-0.5 before:bg-sidebar-primary before:rounded-r-full",
                isFocused && "ring-1 ring-primary/70"
              )
            : cn(
                "text-sidebar-foreground/90 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                selectedPaths.size > 1 && "hover:bg-primary/5"
              ),
          isCut && "opacity-45 line-through",
          isDragOver && (isDirectory ? "bg-sidebar-primary/20 ring-1 ring-sidebar-primary/80 ring-inset" : "bg-sidebar-primary/15 border-b-2 border-primary")
        )}
      >
        {/* Expand / Collapse toggle or indent spacing */}
        {isDirectory ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleExpand(activeNode);
            }}
            className="flex size-3.5 shrink-0 items-center justify-center text-muted-foreground/70 hover:text-foreground cursor-pointer rounded transition-all duration-140"
            tabIndex={-1}
          >
            {activeNode.isLoading ? (
              <span className="size-1.5 rounded-full bg-sidebar-primary animate-pulse" />
            ) : (
              <ChevronRight
                className={cn(
                  "size-2.5 transition-transform duration-180 ease-[cubic-bezier(0.16,1,0.3,1)]",
                  isExpanded && "rotate-90"
                )}
              />
            )}
          </button>
        ) : (
          <span className="size-3.5 shrink-0" />
        )}

        {/* File or Folder Icon */}
        <FileIcon
          name={activeNode.name}
          isDirectory={isDirectory}
          isExpanded={isExpanded}
          className={cn(
            isDirectory ? "w-[17px] h-[13.5px]" : "size-3.5",
            "shrink-0 transition-transform duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105"
          )}
        />

        {/* Name or Rename Input */}
        {isRenaming ? (
          <input
            ref={inputRef}
            type="text"
            defaultValue={activeNode.name}
            onKeyDown={handleInputKeyDown}
            onBlur={handleInputBlur}
            onClick={(e) => e.stopPropagation()}
            className="h-5.5 flex-1 rounded bg-background border border-sidebar-ring px-1.5 py-0.5 text-xs leading-normal text-foreground font-sans outline-none shadow-2xs focus:ring-1 focus:ring-sidebar-ring animate-in fade-in-0 slide-in-from-left-1 duration-140 ease-out"
          />
        ) : (
          <span className="truncate min-w-0 flex-1 leading-5 py-0.5 text-left tracking-tight" title={displayName}>
            {displayName}
          </span>
        )}

        {/* Unsaved changes indicator */}
        {isDirty && (
          <span
            className="size-1.5 rounded-full bg-sidebar-primary shrink-0 ml-auto mr-0.5"
            title="Unsaved changes"
          />
        )}

        {/* Multi-selection indicator */}
        {selectedPaths.size > 1 && isSelected && !isDirty && (
          <span
            className="size-1.5 rounded-full bg-primary/70 shrink-0 ml-auto mr-0.5"
            title="Selected item"
          />
        )}
      </div>

      {/* Children list when expanded */}
      {!suppressChildren && isDirectory && isExpanded && (
        <div className="flex flex-col animate-in fade-in-0 duration-120 ease-out">
          {/* Inline creation inside this folder */}
          {isCreatingChild && (
            <InlineCreationInput
              depth={depth + 1}
              type={inlineAction.type as "create-file" | "create-folder"}
            />
          )}

          {activeNode.children && activeNode.children.length > 0 ? (
            activeNode.children.map((child) => (
              <FileTreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                onOpenContextMenu={onOpenContextMenu}
              />
            ))
          ) : !activeNode.isLoading && !isCreatingChild ? (
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleNodeDrop}
              data-folder-path={activeNode.path}
              style={{ paddingLeft: `${(depth + 1) * 14 + 20}px` }}
              className={cn(
                "py-1 text-[11px] text-muted-foreground/60 italic animate-in fade-in-50 duration-100 rounded transition-colors",
                isDragOver && "bg-sidebar-primary/20 text-sidebar-primary font-medium"
              )}
            >
              (empty)
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
});

/**
 * Inline input row when creating a new file or folder
 */
export function InlineCreationInput({
  depth,
  type,
}: {
  depth: number;
  type: "create-file" | "create-folder";
}) {
  const { commitInlineAction, cancelInlineAction } = useFileExplorer();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitInlineAction(e.currentTarget.value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelInlineAction();
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    commitInlineAction(e.currentTarget.value);
  };

  const isDirectory = type === "create-folder";

  return (
    <div
      style={{ paddingLeft: `${depth * 14 + 6}px` }}
      className="flex h-6.5 w-full items-center gap-1.5 pr-2 text-xs animate-in fade-in-0 slide-in-from-left-1 duration-140 ease-out"
    >
      <span className="size-3.5 shrink-0" />
      <FileIcon
        name={isDirectory ? "folder" : "file"}
        isDirectory={isDirectory}
        className="size-3.5 shrink-0"
      />
      <input
        ref={inputRef}
        type="text"
        placeholder={isDirectory ? "folder name..." : "file name..."}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        className="h-5.5 flex-1 rounded bg-background border border-sidebar-ring px-1.5 py-0.5 text-xs leading-normal text-foreground font-sans outline-none shadow-2xs focus:ring-1 focus:ring-sidebar-ring placeholder:text-muted-foreground/50"
      />
    </div>
  );
}
