"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { EditorDocument } from "@/features/editor/types";
import { EditorPaneId, useEditor } from "@/features/editor/store";
import {
  MarkdownToolbar,
  MarkdownFormatAction,
  MarkdownViewMode,
} from "./markdown-toolbar";
import { MarkdownPreview } from "./markdown-preview";
import {
  countMarkdownStats,
  extractMarkdownHeadings,
  parseMarkdown,
} from "../services/markdown-parser";
import { cn } from "@/lib/utils";

const MonacoEditorView = dynamic(
  () =>
    import("@/features/editor/components/monaco-editor-view").then(
      (mod) => mod.MonacoEditorView
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 items-center justify-center h-full w-full bg-background text-xs text-muted-foreground font-mono">
        Loading markdown editor...
      </div>
    ),
  }
);

interface MarkdownEditorViewProps {
  document: EditorDocument;
  paneId?: EditorPaneId;
  onCursorChange?: (
    docPath: string,
    pos: { lineNumber: number; column: number; selectionCount?: number; totalLines?: number }
  ) => void;
}

// Per-tab view mode memory so switching tabs preserves Edit / Preview / Split state (bounded LRU)
const MAX_VIEW_MODE_CACHE = 100;
const viewModeByDocId = new Map<string, MarkdownViewMode>();

export function MarkdownEditorView({
  document,
  paneId = "primary",
  onCursorChange,
}: MarkdownEditorViewProps) {
  const { updateContent } = useEditor();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const localMonacoRef = useRef<any>(null);
  const [editorReadyTick, setEditorReadyTick] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const isSyncingScrollRef = useRef(false);

  const [viewMode, setViewModeState] = useState<MarkdownViewMode>(() => {
    return viewModeByDocId.get(document.id) ?? "split";
  });
  const [showOutline, setShowOutline] = useState(false);
  const [isNarrow, setIsNarrow] = useState(false);
  const [debouncedContent, setDebouncedContent] = useState(document.content);

  const setViewMode = useCallback(
    (mode: MarkdownViewMode) => {
      if (viewModeByDocId.size >= MAX_VIEW_MODE_CACHE && !viewModeByDocId.has(document.id)) {
        const oldest = viewModeByDocId.keys().next().value;
        if (oldest !== undefined) viewModeByDocId.delete(oldest);
      }
      viewModeByDocId.set(document.id, mode);
      setViewModeState(mode);
    },
    [document.id]
  );

  // Debounce preview re-parsing for smooth typing on large docs
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedContent(document.content);
    }, 150);
    return () => clearTimeout(timer);
  }, [document.content]);

  // Adapt split orientation when container narrows below 720px
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 1000;
      setIsNarrow(width < 720);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const stats = useMemo(() => countMarkdownStats(document.content), [document.content]);
  const headings = useMemo(
    () => extractMarkdownHeadings(parseMarkdown(debouncedContent)),
    [debouncedContent]
  );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleMonacoMount = useCallback((editor: any) => {
    localMonacoRef.current = editor;
    setEditorReadyTick((t) => t + 1);
  }, []);

  // Apply Markdown formatting directly via Monaco's edit API to preserve undo/redo & BufferSync
  const applyMarkdownFormat = useCallback(
    (action: MarkdownFormatAction) => {
      if (document.readonly || viewMode === "preview") return;
      const editor = localMonacoRef.current;
      if (!editor) return;

      const model = editor.getModel?.();
      const selection = editor.getSelection?.();
      if (!model || !selection) return;

      const selectedText = model.getValueInRange(selection);

      const wrap = (prefix: string, suffix: string, placeholder: string) => {
        if (
          selectedText &&
          selectedText.startsWith(prefix) &&
          selectedText.endsWith(suffix) &&
          selectedText.length >= prefix.length + suffix.length
        ) {
          const unwrapped = selectedText.slice(
            prefix.length,
            selectedText.length - suffix.length
          );
          editor.executeEdits("markdown-toolbar", [
            { range: selection, text: unwrapped, forceMoveMarkers: true },
          ]);
        } else {
          const inner = selectedText || placeholder;
          const replacement = `${prefix}${inner}${suffix}`;
          editor.executeEdits("markdown-toolbar", [
            { range: selection, text: replacement, forceMoveMarkers: true },
          ]);
        }
        editor.focus();
      };

      const prefixLine = (prefix: string, placeholder: string) => {
        const text = selectedText || placeholder;
        const lines = text.split("\n").map((l: string) => `${prefix}${l}`);
        editor.executeEdits("markdown-toolbar", [
          { range: selection, text: lines.join("\n"), forceMoveMarkers: true },
        ]);
        editor.focus();
      };

      switch (action) {
        case "heading":
          prefixLine("## ", "Heading");
          break;
        case "bold":
          wrap("**", "**", "bold text");
          break;
        case "italic":
          wrap("*", "*", "italic text");
          break;
        case "strike":
          wrap("~~", "~~", "strikethrough");
          break;
        case "inlineCode":
          wrap("`", "`", "code");
          break;
        case "codeBlock":
          wrap("\n```ts\n", "\n```\n", "// code");
          break;
        case "link":
          wrap("[", "](https://)", "link text");
          break;
        case "image":
          wrap("![", "](path/to/image.png)", "alt text");
          break;
        case "quote":
          prefixLine("> ", "Quote");
          break;
        case "ul":
          prefixLine("- ", "List item");
          break;
        case "ol": {
          const text = selectedText || "List item";
          const lines = text.split("\n").map((l: string, idx: number) => `${idx + 1}. ${l}`);
          editor.executeEdits("markdown-toolbar", [
            { range: selection, text: lines.join("\n"), forceMoveMarkers: true },
          ]);
          editor.focus();
          break;
        }
        case "task":
          prefixLine("- [ ] ", "Task item");
          break;
        case "table": {
          const tableTpl =
            "\n| Column 1 | Column 2 |\n| :--- | :--- |\n| Cell 1 | Cell 2 |\n";
          editor.executeEdits("markdown-toolbar", [
            { range: selection, text: tableTpl, forceMoveMarkers: true },
          ]);
          editor.focus();
          break;
        }
        case "hr": {
          editor.executeEdits("markdown-toolbar", [
            { range: selection, text: "\n---\n", forceMoveMarkers: true },
          ]);
          editor.focus();
          break;
        }
      }
    },
    [document.readonly, viewMode]
  );

  // Proportional scroll sync from Monaco editor to Preview in split mode.
  useEffect(() => {
    if (viewMode !== "split") return;
    const editor = localMonacoRef.current;
    if (!editor || typeof editor.onDidScrollChange !== "function") return;

    const disposable = editor.onDidScrollChange(() => {
      if (isSyncingScrollRef.current) return;
      const previewEl = previewScrollRef.current;
      if (!previewEl) return;

      const scrollTop = editor.getScrollTop?.() ?? 0;
      const scrollHeight = editor.getScrollHeight?.() ?? 1;
      const layoutInfo = editor.getLayoutInfo?.();
      const viewportHeight = layoutInfo?.height ?? 1;
      const maxEditorScroll = Math.max(1, scrollHeight - viewportHeight);
      const ratio = scrollTop / maxEditorScroll;

      const maxPreviewScroll = Math.max(
        0,
        previewEl.scrollHeight - previewEl.clientHeight
      );
      isSyncingScrollRef.current = true;
      previewEl.scrollTop = ratio * maxPreviewScroll;
      requestAnimationFrame(() => {
        isSyncingScrollRef.current = false;
      });
    });

    return () => {
      disposable?.dispose?.();
    };
  }, [viewMode, editorReadyTick, document.id]);

  // Reverse scroll sync from Preview to Monaco editor in split mode
  const handlePreviewScroll = useCallback(() => {
    if (viewMode !== "split" || isSyncingScrollRef.current) return;
    const editor = localMonacoRef.current;
    const previewEl = previewScrollRef.current;
    if (!editor || !previewEl) return;

    const maxPreviewScroll = Math.max(1, previewEl.scrollHeight - previewEl.clientHeight);
    const ratio = previewEl.scrollTop / maxPreviewScroll;

    const scrollHeight = editor.getScrollHeight?.() ?? 1;
    const viewportHeight = editor.getLayoutInfo?.()?.height ?? 1;
    const maxEditorScroll = Math.max(0, scrollHeight - viewportHeight);

    isSyncingScrollRef.current = true;
    editor.setScrollTop?.(ratio * maxEditorScroll);
    requestAnimationFrame(() => {
      isSyncingScrollRef.current = false;
    });
  }, [viewMode]);

  // Toggle GFM task list checkbox directly from Preview
  const handleToggleTask = useCallback(
    (taskIndex: number, nextChecked: boolean) => {
      if (document.readonly || taskIndex < 0) return;
      const lines = document.content.split(/\r\n|\r|\n/);
      let seen = 0;
      let changed = false;
      for (let i = 0; i < lines.length; i++) {
        const match = lines[i].match(/^(\s*[-*+]\s+\[)([ xX])(\]\s+.*)$/);
        if (match) {
          if (seen === taskIndex) {
            lines[i] = `${match[1]}${nextChecked ? "x" : " "}${match[3]}`;
            changed = true;
            break;
          }
          seen++;
        }
      }
      if (!changed) return;
      const lineBreak = document.content.includes("\r\n") ? "\r\n" : "\n";
      const nextContent = lines.join(lineBreak);
      const editor = localMonacoRef.current;
      const model = editor?.getModel?.();
      if (model && typeof model.getFullModelRange === "function" && typeof editor.executeEdits === "function") {
        editor.executeEdits("markdown-task-toggle", [
          { range: model.getFullModelRange(), text: nextContent, forceMoveMarkers: true },
        ]);
      } else {
        updateContent(document.path, nextContent);
      }
    },
    [document.readonly, document.content, document.path, updateContent]
  );

  // Jump to heading in both editor and preview
  const jumpToHeading = useCallback((headingId: string, headingText: string) => {
    const previewEl = previewScrollRef.current;
    if (previewEl) {
      const target = previewEl.querySelector(`[data-heading-id="${CSS.escape(headingId)}"]`);
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    const editor = localMonacoRef.current;
    const model = editor?.getModel?.();
    if (editor && model) {
      const lineCount = model.getLineCount();
      for (let ln = 1; ln <= lineCount; ln++) {
        const lineContent: string = model.getLineContent(ln);
        if (/^#{1,6}\s+/.test(lineContent.trim()) && lineContent.includes(headingText)) {
          editor.revealLineInCenter(ln);
          editor.setPosition({ lineNumber: ln, column: 1 });
          break;
        }
      }
    }
  }, []);

  // Contextual Markdown shortcuts scoped to focused Markdown editor
  const handleKeyDownCapture = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && e.shiftKey && key === "v") {
        e.preventDefault();
        e.stopPropagation();
        setViewMode(viewMode === "preview" ? "edit" : "preview");
        return;
      }

      if (e.key === "Escape" && viewMode === "preview") {
        e.preventDefault();
        setViewMode("edit");
        return;
      }

      if (viewMode === "preview") return;

      if (mod && !e.shiftKey && !e.altKey) {
        if (key === "b") {
          e.preventDefault();
          e.stopPropagation();
          applyMarkdownFormat("bold");
        } else if (key === "i") {
          e.preventDefault();
          e.stopPropagation();
          applyMarkdownFormat("italic");
        } else if (key === "k") {
          e.preventDefault();
          e.stopPropagation();
          applyMarkdownFormat("link");
        }
      }
    },
    [viewMode, setViewMode, applyMarkdownFormat]
  );

  return (
    <div
      ref={containerRef}
      onKeyDownCapture={handleKeyDownCapture}
      className="flex flex-1 flex-col h-full w-full overflow-hidden bg-background"
    >
      <MarkdownToolbar
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        onFormat={applyMarkdownFormat}
        words={stats.words}
        characters={stats.characters}
        readingTimeMinutes={stats.readingTimeMinutes}
        showOutline={showOutline}
        onToggleOutline={() => setShowOutline((v) => !v)}
        readonly={document.readonly}
      />

      <div className="flex flex-1 min-h-0 w-full overflow-hidden">
        <div
          className={cn(
            "flex flex-1 min-w-0 min-h-0 overflow-hidden",
            viewMode === "split" && isNarrow ? "flex-col" : "flex-row"
          )}
        >
          {(viewMode === "edit" || viewMode === "split") && (
            <div
              className={cn(
                "flex flex-col min-w-0 min-h-0 overflow-hidden",
                viewMode === "split"
                  ? isNarrow
                    ? "h-1/2 w-full border-b border-border/70"
                    : "w-1/2 h-full border-r border-border/70"
                  : "flex-1 h-full w-full"
              )}
            >
              <MonacoEditorView
                document={document}
                paneId={paneId}
                onEditorMount={handleMonacoMount}
                onCursorChange={onCursorChange}
              />
            </div>
          )}

          {(viewMode === "preview" || viewMode === "split") && (
            <div
              className={cn(
                "flex flex-col min-w-0 min-h-0 overflow-hidden",
                viewMode === "split"
                  ? isNarrow
                    ? "h-1/2 w-full"
                    : "w-1/2 h-full"
                  : "flex-1 h-full w-full"
              )}
            >
              <MarkdownPreview
                content={debouncedContent}
                documentPath={document.path}
                previewRef={previewScrollRef}
                onScroll={handlePreviewScroll}
                onToggleTask={document.readonly ? undefined : handleToggleTask}
              />
            </div>
          )}
        </div>

        {showOutline && (
          <aside className="w-56 shrink-0 border-l border-border/70 bg-muted/15 flex flex-col overflow-hidden select-none">
            <div className="px-3 py-2 border-b border-border/60 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Outline
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {headings.length === 0 ? (
                <p className="px-2 py-3 text-[11px] text-muted-foreground italic">
                  No headings found
                </p>
              ) : (
                headings.map((h, i) => (
                  <button
                    key={`${h.id}-${i}`}
                    type="button"
                    onClick={() => jumpToHeading(h.id, h.text)}
                    style={{ paddingLeft: `${Math.max(8, (h.level - 1) * 10 + 8)}px` }}
                    className="w-full text-left pr-2 py-1 rounded text-xs text-muted-foreground hover:text-foreground hover:bg-accent/60 truncate cursor-pointer transition-colors"
                    title={h.text}
                  >
                    {h.text}
                  </button>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
