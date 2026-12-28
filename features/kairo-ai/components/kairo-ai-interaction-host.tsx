"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Info, X, XCircle } from "lucide-react";
import type { KairoAiEditorToolRequest, KairoAiToolResponsePayload } from "../types/runtime";

export interface PendingUiInteraction {
  requestId: string;
  tool: "ui.show_message" | "ui.show_input_box" | "ui.show_quick_pick";
  args: Record<string, unknown>;
  resolve: (response: KairoAiToolResponsePayload) => void;
}

export function isUiBridgeTool(tool: string): boolean {
  return (
    tool === "ui.show_message" ||
    tool === "ui.show_input_box" ||
    tool === "ui.show_quick_pick" ||
    tool === "env.clipboard_read" ||
    tool === "env.clipboard_write"
  );
}

export async function handleClipboardToolRequest(
  request: KairoAiEditorToolRequest
): Promise<KairoAiToolResponsePayload> {
  try {
    if (request.tool === "env.clipboard_read") {
      const text = await navigator.clipboard.readText();
      return { ok: true, result: { text } };
    }
    if (request.tool === "env.clipboard_write") {
      const text = typeof request.args.text === "string" ? request.args.text : "";
      await navigator.clipboard.writeText(text);
      return { ok: true, result: { written: true } };
    }
    return {
      ok: false,
      error: { code: "UNSUPPORTED_TOOL", message: `Unsupported clipboard tool '${request.tool}'.` },
    };
  } catch (err) {
    return {
      ok: false,
      error: {
        code: "CLIPBOARD_ERROR",
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

export function KairoAiInteractionHost({
  pending,
  onDone,
}: {
  pending: PendingUiInteraction | null;
  onDone: () => void;
}) {
  const [inputValue, setInputValue] = useState("");
  const [selectedMany, setSelectedMany] = useState<string[]>([]);

  useEffect(() => {
    if (!pending) return;
    setInputValue(typeof pending.args.value === "string" ? pending.args.value : "");
    setSelectedMany([]);
  }, [pending]);

  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        pending.resolve({ ok: true, result: { choice: null, value: null, selected: null } });
        onDone();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pending, onDone]);

  if (!pending) return null;

  const dismiss = () => {
    pending.resolve({ ok: true, result: { choice: null, value: null, selected: null } });
    onDone();
  };

  if (pending.tool === "ui.show_message") {
    const level = String(pending.args.level ?? "info");
    const message = String(pending.args.message ?? "");
    const detail = typeof pending.args.detail === "string" ? pending.args.detail : null;
    const items = Array.isArray(pending.args.items) ? pending.args.items.map(String) : [];

    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      >
        <div className="w-full max-w-md rounded-lg border border-border bg-background p-4 shadow-xl">
          <div className="flex items-start gap-2.5">
            {level === "error" ? (
              <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            ) : level === "warning" ? (
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
            ) : (
              <Info className="mt-0.5 size-4 shrink-0 text-primary" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-foreground break-words">{message}</p>
              {detail && (
                <p className="mt-1 text-[11px] text-muted-foreground break-words">{detail}</p>
              )}
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss"
              className="text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {items.map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  pending.resolve({ ok: true, result: { choice: label } });
                  onDone();
                }}
                className="rounded-md border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent cursor-pointer"
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={dismiss}
              className="rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (pending.tool === "ui.show_input_box") {
    const title = typeof pending.args.title === "string" ? pending.args.title : "Kairo AI Input";
    const prompt = typeof pending.args.prompt === "string" ? pending.args.prompt : null;
    const placeHolder = typeof pending.args.placeHolder === "string" ? pending.args.placeHolder : "";
    const password = Boolean(pending.args.password);

    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            pending.resolve({ ok: true, result: { value: inputValue } });
            onDone();
          }}
          className="w-full max-w-md rounded-lg border border-border bg-background p-4 shadow-xl"
        >
          <p className="text-xs font-semibold text-foreground">{title}</p>
          {prompt && <p className="mt-1 text-[11px] text-muted-foreground">{prompt}</p>}
          <input
            autoFocus
            type={password ? "password" : "text"}
            value={inputValue}
            placeholder={placeHolder}
            onChange={(e) => setInputValue(e.target.value)}
            className="mt-3 w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={dismiss}
              className="rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              OK
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ui.show_quick_pick
  const title = typeof pending.args.title === "string" ? pending.args.title : "Select an option";
  const canPickMany = Boolean(pending.args.canPickMany);
  const rawItems = Array.isArray(pending.args.items) ? pending.args.items : [];
  const items = rawItems.map((entry) =>
    typeof entry === "string"
      ? { label: entry, description: undefined as string | undefined }
      : {
          label: String((entry as Record<string, unknown>)?.label ?? ""),
          description:
            typeof (entry as Record<string, unknown>)?.description === "string"
              ? String((entry as Record<string, unknown>).description)
              : undefined,
        }
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div className="w-full max-w-md rounded-lg border border-border bg-background p-4 shadow-xl">
        <p className="text-xs font-semibold text-foreground">{title}</p>
        <div className="mt-2 max-h-60 overflow-y-auto space-y-1">
          {items.map((item) => {
            const checked = selectedMany.includes(item.label);
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  if (canPickMany) {
                    setSelectedMany((prev) =>
                      prev.includes(item.label)
                        ? prev.filter((l) => l !== item.label)
                        : [...prev, item.label]
                    );
                  } else {
                    pending.resolve({ ok: true, result: { selected: item.label } });
                    onDone();
                  }
                }}
                className="flex w-full flex-col items-start rounded-md border border-border/60 px-2.5 py-1.5 text-left text-xs hover:bg-accent cursor-pointer"
              >
                <span className="font-medium text-foreground">
                  {canPickMany ? `${checked ? "[x] " : "[ ] "}` : ""}
                  {item.label}
                </span>
                {item.description && (
                  <span className="text-[11px] text-muted-foreground">{item.description}</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={dismiss}
            className="rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          >
            Cancel
          </button>
          {canPickMany && (
            <button
              type="button"
              onClick={() => {
                pending.resolve({ ok: true, result: { selected: selectedMany } });
                onDone();
              }}
              className="rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground cursor-pointer"
            >
              Confirm
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
