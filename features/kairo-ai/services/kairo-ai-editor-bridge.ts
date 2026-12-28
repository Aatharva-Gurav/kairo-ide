import type { EditorDocument } from "@/features/editor/types";
import { normalizePath } from "@/lib/tauri-ipc";
import type { KairoAiEditorToolRequest, KairoAiToolResponsePayload } from "../types/runtime";

export interface EditorBridgeTarget {
  activeDocument: EditorDocument | null;
  documents: EditorDocument[];
  openDocument: (filePath: string) => Promise<EditorDocument>;
  updateContent: (filePath: string, newContent: string) => void;
  saveDocument: (filePath?: string) => Promise<boolean>;
}

/**
 * Executes a validated Monaco editor tool request against Kairo's real
 * `useEditor()` store. Returns a truthful structured response (never fakes
 * edits or silently overwrites dirty buffers unless explicitly allowed).
 */
export async function handleEditorToolRequest(
  request: KairoAiEditorToolRequest,
  editor: EditorBridgeTarget
): Promise<KairoAiToolResponsePayload> {
  const { tool, args } = request;

  try {
    switch (tool) {
      case "editor.get_active": {
        const doc = editor.activeDocument;
        if (!doc) {
          return { ok: true, result: { activeDocument: null } };
        }
        return {
          ok: true,
          result: {
            activeDocument: {
              path: doc.path,
              title: doc.title,
              language: doc.language,
              content: doc.content,
              isDirty: doc.isDirty,
              readonly: Boolean(doc.readonly),
              cursorPosition: doc.cursorPosition ?? null,
            },
          },
        };
      }

      case "editor.open_file": {
        const rawPath = typeof args.path === "string" ? args.path.trim() : "";
        if (!rawPath) {
          return {
            ok: false,
            error: { code: "INVALID_TOOL_ARGS", message: "Missing string argument 'path'." },
          };
        }
        const doc = await editor.openDocument(normalizePath(rawPath));
        return {
          ok: true,
          result: {
            opened: true,
            path: doc.path,
            title: doc.title,
            language: doc.language,
            isDirty: doc.isDirty,
          },
        };
      }

      case "editor.update_content": {
        const rawPath = typeof args.path === "string" ? args.path.trim() : "";
        if (!rawPath || typeof args.content !== "string") {
          return {
            ok: false,
            error: {
              code: "INVALID_TOOL_ARGS",
              message: "editor.update_content requires string 'path' and 'content'.",
            },
          };
        }

        const norm = normalizePath(rawPath);
        const target = editor.documents.find(
          (d) => normalizePath(d.path).toLowerCase() === norm.toLowerCase()
        );
        if (!target) {
          return {
            ok: false,
            error: {
              code: "DOCUMENT_NOT_OPEN",
              message: `Document '${norm}' is not currently open in Kairo's editor.`,
            },
          };
        }
        if (target.readonly) {
          return {
            ok: false,
            error: {
              code: "READONLY_DOCUMENT",
              message: `Document '${target.path}' is read-only.`,
            },
          };
        }
        if (target.isDirty && !args.allowOverwriteDirty) {
          return {
            ok: false,
            error: {
              code: "DIRTY_DOCUMENT_CONFLICT",
              message: `Document '${target.path}' has unsaved user changes. Pass allowOverwriteDirty: true after approval.`,
            },
          };
        }

        editor.updateContent(target.path, args.content);
        return {
          ok: true,
          result: {
            updated: true,
            path: target.path,
          },
        };
      }

      case "editor.save_document": {
        const rawPath = typeof args.path === "string" ? args.path.trim() : "";
        const targetPath = rawPath ? normalizePath(rawPath) : editor.activeDocument?.path;
        if (!targetPath) {
          return {
            ok: false,
            error: {
              code: "DOCUMENT_NOT_OPEN",
              message: "No active document is open to save.",
            },
          };
        }
        const saved = await editor.saveDocument(targetPath);
        if (!saved) {
          return {
            ok: false,
            error: {
              code: "SAVE_FAILED",
              message: `Failed to save document '${targetPath}'.`,
            },
          };
        }
        return {
          ok: true,
          result: { saved: true, path: targetPath },
        };
      }

      default:
        return {
          ok: false,
          error: { code: "UNSUPPORTED_TOOL", message: `Unsupported editor tool '${tool}'.` },
        };
    }
  } catch (err) {
    return {
      ok: false,
      error: {
        code: "EDITOR_TOOL_ERROR",
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}
