"use client";

import React from "react";
import dynamic from "next/dynamic";
import { AppSidebar } from "@/components/app-sidebar";
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from "@/components/ui/empty";
import { useWorkspace } from "@/features/workspace/store";
import { FileExplorerProvider } from "@/features/file-explorer/store";
import { EditorProvider, useEditor } from "@/features/editor/store";
import { SearchProvider } from "@/features/search/store";
import { EditorStatusBar } from "@/features/editor/components/editor-status-bar";
import { IconThemeProvider } from "@/features/icon-theme";
import { Folder, File } from "lucide-react";
import { KairoBrandIcon } from "@/components/kairo-brand-icon";
import { TextEffect } from "@/components/ui/text-effect";
import { TauriDragDropListener } from "@/components/tauri-drag-drop-listener";
import { AppTitleBar } from "@/components/app-titlebar";
import { TerminalProvider, useTerminal } from "@/features/terminal";

const EditorWorkspace = dynamic(
  () => import("@/features/editor/components/editor-workspace").then((m) => m.EditorWorkspace),
  { ssr: false }
);

const TerminalPanel = dynamic(
  () => import("@/features/terminal/components/terminal-panel").then((m) => m.TerminalPanel),
  { ssr: false }
);
import { CommandProvider } from "@/features/commands/store";
import { AuthGuard } from "@/components/auth-guard";
import { FloatingCreationFeature } from "@/features/editor/components/floating-creation";
import { WorkspaceClosingOverlay } from "@/features/workspace/components/workspace-closing-overlay";
import { WorkspaceDirtyConfirmModal } from "@/features/workspace/components/workspace-dirty-confirm-modal";
import { UpdateNotification } from "@/features/updater/components/update-notification";
import { useAuth } from "@/features/auth/store";
import { KairoAiPanelProvider } from "@/features/kairo-ai";
import { cn } from "@/lib/utils";

function getWelcomeGreeting(name?: string | null): string {
  const hour = new Date().getHours();
  const base =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = name?.trim().split(/\s+/)[0];
  return firstName ? `${base}, ${firstName}` : `${base}, ready to build?`;
}

function PageContent() {
  const { activeWorkspace, openFolder } = useWorkspace();
  const { documents, openFileDialog, focusedDocument } = useEditor();
  const { isOpen, isMaximized, sessions } = useTerminal();
  const { profile, user, isOffline } = useAuth();

  const displayName = isOffline
    ? null
    : profile?.displayName ||
      (user?.user_metadata?.full_name as string | undefined) ||
      null;
  const greeting = getWelcomeGreeting(displayName);

  const handleOpenFile = async () => {
    await openFileDialog();
  };

  const showStatusBar = Boolean(activeWorkspace || focusedDocument);

  return (
    <SidebarInset className="h-full flex-1 min-w-0 min-h-0 overflow-hidden flex flex-col p-0 m-0 border-0 relative">
      {/* Upper Editor Canvas or Welcome State */}
      <div
        className={cn(
          "flex-1 min-h-0 w-full overflow-hidden flex flex-col relative",
          isOpen && isMaximized && "hidden"
        )}
      >
        {activeWorkspace || documents.length > 0 ? (
          <EditorWorkspace />
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 h-full w-full bg-background select-none">
            <Empty className="max-w-sm w-full border-none bg-transparent gap-3 animate-in fade-in-50 zoom-in-[0.98] duration-220 ease-[cubic-bezier(0.16,1,0.3,1)]">
              <EmptyHeader className="max-w-sm flex flex-col items-center">
                <div className="mb-2.5 animate-in fade-in-0 zoom-in-95 duration-240 ease-[cubic-bezier(0.16,1,0.3,1)]">
                  <KairoBrandIcon size={54} className="rounded-2xl shadow-lg hover:scale-105 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]" />
                </div>
                <EmptyTitle className="text-base font-semibold tracking-tight text-foreground">
                  <TextEffect per="word" preset="fade-in-blur" as="span">
                    {greeting}
                  </TextEffect>
                </EmptyTitle>
                <EmptyDescription className="text-xs text-muted-foreground mt-1 leading-relaxed animate-in fade-in-0 slide-in-from-bottom-1 duration-220 delay-75 fill-mode-both">
                  What are we building today? Open a file or local project to get started.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent className="mt-2 flex items-center justify-center gap-2.5 animate-in fade-in-0 slide-in-from-bottom-1.5 duration-240 delay-150 fill-mode-both">
                <Button onClick={handleOpenFile} variant="outline" className="w-36 justify-center cursor-pointer shadow-2xs font-medium interactive-hover" size="default">
                  <File className="size-4 mr-1.5 shrink-0 transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-110" />
                  Open File
                </Button>
                <Button onClick={() => openFolder()} className="w-36 justify-center cursor-pointer shadow-2xs font-medium interactive-hover" size="default">
                  <Folder className="size-4 mr-1.5 shrink-0 transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-110" />
                  Open Folder
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        )}
      </div>

      {/* Integrated Bottom Terminal Panel */}
      {(isOpen || sessions.length > 0) && <TerminalPanel />}

      {/* Editor Status Bar Locked at the Bottom */}
      {showStatusBar && (
        <EditorStatusBar document={focusedDocument} />
      )}

      {/* Floating File & Folder Creation Feature positioned stably at application viewport level */}
      <FloatingCreationFeature hasStatusBar={showStatusBar} />

      {/* Professional VS Code-Style Workspace Closing & Switching Animation Overlay */}
      <WorkspaceClosingOverlay />

      {/* Dirty Documents Confirmation Modal on Workspace Close or Switch */}
      <WorkspaceDirtyConfirmModal />

      {/* Non-intrusive In-App Update Notification */}
      <UpdateNotification />
    </SidebarInset>
  );
}

export default function Page() {
  return (
    <AuthGuard>
      <IconThemeProvider>
        <FileExplorerProvider>
          <EditorProvider>
            <TerminalProvider>
              <SearchProvider>
                <TauriDragDropListener />
                <SidebarProvider
                  enableKeyboardShortcut={false}
                  defaultWidth={304}
                  className="h-full w-full min-h-0 overflow-hidden flex flex-col"
                >
                  <CommandProvider>
                    <KairoAiPanelProvider>
                      <div className="flex flex-col h-full w-full min-h-0 overflow-hidden">
                        <AppTitleBar />
                        <div className="flex flex-1 overflow-hidden relative w-full h-[calc(100%-30px)] min-h-0 min-w-0">
                          <PageContent />
                          <AppSidebar />
                        </div>
                      </div>
                    </KairoAiPanelProvider>
                  </CommandProvider>
                </SidebarProvider>
              </SearchProvider>
            </TerminalProvider>
          </EditorProvider>
        </FileExplorerProvider>
      </IconThemeProvider>
    </AuthGuard>
  );
}
