/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Replaced WorkspaceTopBar with Kairo iOS-style NavBar and
 * More bottom Sheet while keeping all switchTab routing, host messages, dialogs,
 * and mounted ChatView intact.
 */
import React, { useCallback, useEffect, useRef, useState } from "react"
import { useEvent } from "react-use"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
	Ellipsis,
	GitBranch,
	GraduationCap,
	Menu,
	Server,
	Settings,
	SquarePen,
	SquareSlash,
	Users2,
} from "lucide-react"

import { type ExtensionMessage } from "@kairo-ai/types"

import TranslationProvider, { useAppTranslation } from "./i18n/TranslationContext"
import { vscode } from "./utils/vscode"
import { initializeSourceMaps, exposeSourceMapsForDebugging } from "./utils/sourceMapInitializer"
import { ExtensionStateContextProvider, useExtensionState } from "./context/ExtensionStateContext"
import ChatView, { ChatViewRef } from "./components/chat/ChatView"
import HistoryView from "./components/history/HistoryView"
import SettingsView, { type SectionName, type SettingsViewRef } from "./components/settings/SettingsView"
import WelcomeView from "./components/welcome/WelcomeViewProvider"
import { ListGroup, ListRow, NavBar, NavButton, Sheet } from "./kairo"
import { CheckpointRestoreDialog } from "./components/chat/CheckpointRestoreDialog"
import { DeleteMessageDialog, EditMessageDialog } from "./components/chat/MessageModificationConfirmationDialog"
import ErrorBoundary from "./components/ErrorBoundary"
import { useAddNonInteractiveClickListener } from "./components/ui/hooks/useNonInteractiveClick"
import { TooltipProvider } from "./components/ui/tooltip"
import { STANDARD_TOOLTIP_DELAY } from "./components/ui/standard-tooltip"

type Tab = "settings" | "history" | "chat"

interface DeleteMessageDialogState {
	isOpen: boolean
	messageTs: number
	hasCheckpoint: boolean
}

interface EditMessageDialogState {
	isOpen: boolean
	messageTs: number
	text: string
	hasCheckpoint: boolean
	images?: string[]
}

// Memoize dialog components to prevent unnecessary re-renders
const MemoizedDeleteMessageDialog = React.memo(DeleteMessageDialog)
const MemoizedEditMessageDialog = React.memo(EditMessageDialog)
const MemoizedCheckpointRestoreDialog = React.memo(CheckpointRestoreDialog)
const tabsByMessageAction: Partial<Record<NonNullable<ExtensionMessage["action"]>, Tab>> = {
	chatButtonClicked: "chat",
	settingsButtonClicked: "settings",
	historyButtonClicked: "history",
}

const App = () => {
	const { didHydrateState, showWelcome, shouldShowAnnouncement, renderContext } = useExtensionState()
	const { t } = useAppTranslation()

	const [showAnnouncement, setShowAnnouncement] = useState(false)
	const [tab, setTab] = useState<Tab>("chat")
	const [menuOpen, setMenuOpen] = useState(false)
	const moreTriggerRef = useRef<HTMLButtonElement>(null)

	const [deleteMessageDialogState, setDeleteMessageDialogState] = useState<DeleteMessageDialogState>({
		isOpen: false,
		messageTs: 0,
		hasCheckpoint: false,
	})

	const [editMessageDialogState, setEditMessageDialogState] = useState<EditMessageDialogState>({
		isOpen: false,
		messageTs: 0,
		text: "",
		hasCheckpoint: false,
		images: [],
	})

	const settingsRef = useRef<SettingsViewRef>(null)
	const chatViewRef = useRef<ChatViewRef>(null)

	const [currentSection, setCurrentSection] = useState<string | undefined>(undefined)

	const switchTab = useCallback((newTab: Tab, nextSection?: string, afterSwitch?: () => void) => {
		const perform = () => {
			setTab(newTab)
			setCurrentSection(nextSection)
			afterSwitch?.()
		}

		if (settingsRef.current?.checkUnsaveChanges) {
			settingsRef.current.checkUnsaveChanges(perform)
		} else {
			perform()
		}
	}, [])

	const handleNewTask = useCallback(() => {
		switchTab("chat", undefined, () => {
			vscode.postMessage({ type: "clearTask" })
		})
	}, [switchTab])

	const handleNavigateToHistory = useCallback(() => {
		switchTab("history")
	}, [switchTab])

	const handleNavigateToSettings = useCallback(() => {
		if (tab === "settings") {
			return
		}
		switchTab("settings", currentSection)
	}, [tab, currentSection, switchTab])

	const handleNavigateToToolSection = useCallback(
		(section: SectionName) => {
			if (tab === "settings") {
				setCurrentSection(section)
				return
			}
			switchTab("settings", section)
		},
		[tab, switchTab],
	)

	const onMessage = useCallback(
		(e: MessageEvent) => {
			const message: ExtensionMessage = e.data

			if (message.type === "action" && message.action) {
				// Handle switchTab action with tab parameter
				if (message.action === "switchTab" && message.tab) {
					const targetTab = message.tab as Tab
					const targetSection = message.values?.section as string | undefined
					switchTab(targetTab, targetSection)
				} else {
					// Handle other actions using the mapping
					const newTab = tabsByMessageAction[message.action]
					const section = message.values?.section as string | undefined

					if (newTab) {
						switchTab(newTab, section)
					}
				}
			}

			if (message.type === "showDeleteMessageDialog" && message.messageTs) {
				setDeleteMessageDialogState({
					isOpen: true,
					messageTs: message.messageTs,
					hasCheckpoint: message.hasCheckpoint || false,
				})
			}

			if (message.type === "showEditMessageDialog" && message.messageTs && message.text) {
				setEditMessageDialogState({
					isOpen: true,
					messageTs: message.messageTs,
					text: message.text,
					hasCheckpoint: message.hasCheckpoint || false,
					images: message.images || [],
				})
			}

			if (message.type === "acceptInput") {
				chatViewRef.current?.acceptInput()
			}
		},
		[switchTab],
	)

	useEvent("message", onMessage)

	useEffect(() => {
		if (shouldShowAnnouncement && tab === "chat") {
			setShowAnnouncement(true)
			vscode.postMessage({ type: "didShowAnnouncement" })
		}
	}, [shouldShowAnnouncement, tab])

	// Tell the extension that we are ready to receive messages.
	useEffect(() => vscode.postMessage({ type: "webviewDidLaunch" }), [])

	// Initialize source map support for better error reporting
	useEffect(() => {
		// Initialize source maps for better error reporting in production
		initializeSourceMaps()

		// Expose source map debugging utilities in production
		if (process.env.NODE_ENV === "production") {
			exposeSourceMapsForDebugging()
		}

		// Log initialization for debugging
		console.debug("App initialized with source map support")
	}, [])

	// Focus the WebView when non-interactive content is clicked (only in editor/tab mode)
	useAddNonInteractiveClickListener(
		useCallback(() => {
			// Only send focus request if we're in editor (tab) mode, not sidebar
			if (renderContext === "editor") {
				vscode.postMessage({ type: "focusPanelRequest" })
			}
		}, [renderContext]),
	)
	if (!didHydrateState) {
		return null
	}

	// Do not conditionally load ChatView, it's expensive and there's state we
	// don't want to lose (user input, disableInput, askResponse promise, etc.)
	return showWelcome ? (
		<WelcomeView />
	) : (
		<div className="flex h-full w-full flex-col overflow-hidden bg-[var(--k-bg)]">
			{tab === "chat" && (
				<NavBar
					title={t("common:kairo.appName")}
					left={
						<NavButton
							icon={Menu}
							label={t("common:kairo.tasks")}
							data-testid="nav-history-button"
							onClick={handleNavigateToHistory}
						/>
					}
					right={
						<>
							<NavButton
								icon={SquarePen}
								label={t("common:kairo.newTask")}
								data-testid="nav-new-task-button"
								onClick={handleNewTask}
							/>
							<NavButton
								ref={moreTriggerRef}
								icon={Ellipsis}
								label={t("common:kairo.more")}
								data-testid="nav-more-trigger"
								aria-expanded={menuOpen}
								onClick={() => setMenuOpen(true)}
							/>
						</>
					}
				/>
			)}
			<Sheet
				open={menuOpen}
				onOpenChange={setMenuOpen}
				title={t("common:kairo.menu.title")}
				data-testid="nav-more-sheet"
				onCloseAutoFocus={(e) => {
					if (moreTriggerRef.current) {
						e.preventDefault()
						moreTriggerRef.current.focus()
					}
				}}>
				<div className="flex flex-col gap-3">
					<ListGroup>
						<ListRow
							icon={Users2}
							label={t("common:kairo.menu.modes")}
							data-testid="nav-tool-modes"
							showChevron
							onClick={() => {
								setMenuOpen(false)
								handleNavigateToToolSection("modes")
							}}
						/>
						<ListRow
							icon={Server}
							label={t("common:kairo.menu.mcp")}
							data-testid="nav-tool-mcp"
							showChevron
							onClick={() => {
								setMenuOpen(false)
								handleNavigateToToolSection("mcp")
							}}
						/>
						<ListRow
							icon={GraduationCap}
							label={t("common:kairo.menu.skills")}
							data-testid="nav-tool-skills"
							showChevron
							onClick={() => {
								setMenuOpen(false)
								handleNavigateToToolSection("skills")
							}}
						/>
						<ListRow
							icon={SquareSlash}
							label={t("common:kairo.menu.slashCommands")}
							data-testid="nav-tool-slashCommands"
							showChevron
							onClick={() => {
								setMenuOpen(false)
								handleNavigateToToolSection("slashCommands")
							}}
						/>
						<ListRow
							icon={GitBranch}
							label={t("common:kairo.menu.worktrees")}
							data-testid="nav-tool-worktrees"
							showChevron
							onClick={() => {
								setMenuOpen(false)
								handleNavigateToToolSection("worktrees")
							}}
						/>
					</ListGroup>
					<ListGroup>
						<ListRow
							icon={Settings}
							label={t("common:kairo.menu.settings")}
							data-testid="nav-settings-button"
							showChevron
							onClick={() => {
								setMenuOpen(false)
								handleNavigateToSettings()
							}}
						/>
					</ListGroup>
				</div>
			</Sheet>
			<div className="kairo-view-host relative flex-1 min-h-0 overflow-hidden" data-has-topbar={tab === "chat"}>
				{tab === "history" && <HistoryView onDone={() => switchTab("chat")} />}
				{tab === "settings" && (
					<SettingsView ref={settingsRef} onDone={() => switchTab("chat")} targetSection={currentSection} />
				)}
				<ChatView
					ref={chatViewRef}
					isHidden={tab !== "chat"}
					showAnnouncement={showAnnouncement}
					hideAnnouncement={() => setShowAnnouncement(false)}
				/>
			</div>
			{deleteMessageDialogState.hasCheckpoint ? (
				<MemoizedCheckpointRestoreDialog
					open={deleteMessageDialogState.isOpen}
					type="delete"
					hasCheckpoint={deleteMessageDialogState.hasCheckpoint}
					onOpenChange={(open: boolean) => setDeleteMessageDialogState((prev) => ({ ...prev, isOpen: open }))}
					onConfirm={(restoreCheckpoint: boolean) => {
						vscode.postMessage({
							type: "deleteMessageConfirm",
							messageTs: deleteMessageDialogState.messageTs,
							restoreCheckpoint,
						})
						setDeleteMessageDialogState((prev) => ({ ...prev, isOpen: false }))
					}}
				/>
			) : (
				<MemoizedDeleteMessageDialog
					open={deleteMessageDialogState.isOpen}
					onOpenChange={(open: boolean) => setDeleteMessageDialogState((prev) => ({ ...prev, isOpen: open }))}
					onConfirm={() => {
						vscode.postMessage({
							type: "deleteMessageConfirm",
							messageTs: deleteMessageDialogState.messageTs,
						})
						setDeleteMessageDialogState((prev) => ({ ...prev, isOpen: false }))
					}}
				/>
			)}
			{editMessageDialogState.hasCheckpoint ? (
				<MemoizedCheckpointRestoreDialog
					open={editMessageDialogState.isOpen}
					type="edit"
					hasCheckpoint={editMessageDialogState.hasCheckpoint}
					onOpenChange={(open: boolean) => setEditMessageDialogState((prev) => ({ ...prev, isOpen: open }))}
					onConfirm={(restoreCheckpoint: boolean) => {
						vscode.postMessage({
							type: "editMessageConfirm",
							messageTs: editMessageDialogState.messageTs,
							text: editMessageDialogState.text,
							restoreCheckpoint,
						})
						setEditMessageDialogState((prev) => ({ ...prev, isOpen: false }))
					}}
				/>
			) : (
				<MemoizedEditMessageDialog
					open={editMessageDialogState.isOpen}
					onOpenChange={(open: boolean) => setEditMessageDialogState((prev) => ({ ...prev, isOpen: open }))}
					onConfirm={() => {
						vscode.postMessage({
							type: "editMessageConfirm",
							messageTs: editMessageDialogState.messageTs,
							text: editMessageDialogState.text,
							images: editMessageDialogState.images,
						})
						setEditMessageDialogState((prev) => ({ ...prev, isOpen: false }))
					}}
				/>
			)}
		</div>
	)
}

const queryClient = new QueryClient()

const AppWithProviders = () => (
	<ErrorBoundary>
		<ExtensionStateContextProvider>
			<TranslationProvider>
				<QueryClientProvider client={queryClient}>
					<TooltipProvider delayDuration={STANDARD_TOOLTIP_DELAY}>
						<App />
					</TooltipProvider>
				</QueryClientProvider>
			</TranslationProvider>
		</ExtensionStateContextProvider>
	</ErrorBoundary>
)

export default AppWithProviders
