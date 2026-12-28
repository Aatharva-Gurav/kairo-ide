import React from "react"
import {
	ChevronDown,
	GitBranch,
	GraduationCap,
	History,
	MessageSquare,
	Plus,
	Server,
	Settings,
	SquareSlash,
	Users2,
	Wrench,
	type LucideIcon,
} from "lucide-react"

import { cn } from "@src/lib/utils"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	StandardTooltip,
} from "@src/components/ui"
import type { SectionName } from "../settings/SettingsView"

export type WorkspaceTab = "settings" | "history" | "chat"

export type ToolSectionId = "modes" | "mcp" | "skills" | "slashCommands" | "worktrees"

interface ToolMenuItem {
	id: ToolSectionId
	label: string
	icon: LucideIcon
}

export const WORKSPACE_TOOL_ITEMS: readonly ToolMenuItem[] = [
	{ id: "modes", label: "Modes", icon: Users2 },
	{ id: "mcp", label: "MCP Servers", icon: Server },
	{ id: "skills", label: "Skills", icon: GraduationCap },
	{ id: "slashCommands", label: "Slash Commands", icon: SquareSlash },
	{ id: "worktrees", label: "Worktrees", icon: GitBranch },
]

const TOOL_SECTION_IDS = new Set<string>(WORKSPACE_TOOL_ITEMS.map((item) => item.id))

function isToolSection(section?: string): section is ToolSectionId {
	return !!section && TOOL_SECTION_IDS.has(section)
}

function getContextLabel(activeTab: WorkspaceTab, currentSection?: string): string {
	if (activeTab === "history") {
		return "History"
	}
	if (activeTab === "settings") {
		const matchedTool = WORKSPACE_TOOL_ITEMS.find((item) => item.id === currentSection)
		return matchedTool ? matchedTool.label : "Settings"
	}
	return "Chat"
}

export interface WorkspaceTopBarProps {
	activeTab: WorkspaceTab
	currentSection?: string
	onNavigateToChat: () => void
	onNewTask: () => void
	onNavigateToHistory: () => void
	onNavigateToSettings: () => void
	onNavigateToToolSection: (section: SectionName) => void
}

const navButtonBase =
	"inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-[6px] px-2 text-xs font-medium transition-colors " +
	"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vscode-focusBorder cursor-pointer"

const navButtonInactive =
	"text-vscode-descriptionForeground hover:bg-vscode-list-hoverBackground hover:text-vscode-foreground"

const navButtonActive =
	"bg-vscode-list-activeSelectionBackground text-vscode-foreground ring-1 ring-inset ring-vscode-panel-border"

export const WorkspaceTopBar: React.FC<WorkspaceTopBarProps> = ({
	activeTab,
	currentSection,
	onNavigateToChat,
	onNewTask,
	onNavigateToHistory,
	onNavigateToSettings,
	onNavigateToToolSection,
}) => {
	const isChatActive = activeTab === "chat"
	const isHistoryActive = activeTab === "history"
	const isToolActive = activeTab === "settings" && isToolSection(currentSection)
	const isSettingsActive = activeTab === "settings" && !isToolActive
	const contextLabel = getContextLabel(activeTab, currentSection)

	return (
		<header
			data-testid="workspace-top-bar"
			aria-label="Kairo AI workspace navigation"
			className="kairo-topbar @container relative z-20 flex h-10 shrink-0 items-center justify-between gap-2 border-b border-vscode-panel-border bg-vscode-sideBar-background px-2 select-none">
			{/* Left: current view context */}
			<div className="flex min-w-0 items-center gap-1.5">
				<span
					aria-live="polite"
					className="truncate text-xs font-semibold tracking-tight text-vscode-foreground">
					{contextLabel}
				</span>
			</div>

			{/* Middle + Right: compact destination controls */}
			<nav aria-label="Workspace destinations" className="flex shrink-0 items-center gap-1">
				<StandardTooltip content="Chat" side="bottom">
					<button
						type="button"
						onClick={onNavigateToChat}
						aria-label="Chat"
						aria-current={isChatActive ? "page" : undefined}
						data-testid="nav-chat-button"
						className={cn(navButtonBase, isChatActive ? navButtonActive : navButtonInactive)}>
						<MessageSquare className="size-3.5 shrink-0" />
						<span className="hidden @[460px]:inline">Chat</span>
					</button>
				</StandardTooltip>

				<StandardTooltip content="New task" side="bottom">
					<button
						type="button"
						onClick={onNewTask}
						aria-label="New task"
						data-testid="nav-new-task-button"
						className={cn(
							navButtonBase,
							"text-vscode-foreground hover:bg-vscode-list-hoverBackground",
						)}>
						<Plus className="size-3.5 shrink-0" />
						<span className="hidden @[520px]:inline">New</span>
					</button>
				</StandardTooltip>

				<StandardTooltip content="History" side="bottom">
					<button
						type="button"
						onClick={onNavigateToHistory}
						aria-label="History"
						aria-current={isHistoryActive ? "page" : undefined}
						data-testid="nav-history-button"
						className={cn(navButtonBase, isHistoryActive ? navButtonActive : navButtonInactive)}>
						<History className="size-3.5 shrink-0" />
						<span className="hidden @[460px]:inline">History</span>
					</button>
				</StandardTooltip>

				<DropdownMenu>
					<StandardTooltip content="Tools" side="bottom">
						<DropdownMenuTrigger asChild>
							<button
								type="button"
								aria-label="Tools"
								data-testid="nav-tools-trigger"
								data-active={isToolActive ? "true" : "false"}
								className={cn(navButtonBase, "gap-1", isToolActive ? navButtonActive : navButtonInactive)}>
								<Wrench className="size-3.5 shrink-0" />
								<span className="hidden @[460px]:inline">Tools</span>
								<ChevronDown className="size-3 shrink-0 opacity-70" />
							</button>
						</DropdownMenuTrigger>
					</StandardTooltip>
					<DropdownMenuContent
						align="end"
						sideOffset={6}
						className="min-w-[180px] max-w-[calc(100vw-16px)] rounded-[8px] border border-vscode-panel-border bg-vscode-dropdown-background p-1 shadow-md">
						{WORKSPACE_TOOL_ITEMS.map(({ id, label, icon: Icon }) => {
							const itemActive = activeTab === "settings" && currentSection === id
							return (
								<DropdownMenuItem
									key={id}
									data-testid={`nav-tool-${id}`}
									aria-current={itemActive ? "page" : undefined}
									onSelect={() => onNavigateToToolSection(id)}
									className={cn(
										"flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-xs",
										itemActive
											? "bg-vscode-list-activeSelectionBackground font-medium text-vscode-foreground"
											: "text-vscode-dropdown-foreground",
									)}>
									<Icon className="size-3.5 shrink-0 opacity-85" />
									<span className="truncate">{label}</span>
								</DropdownMenuItem>
							)
						})}
					</DropdownMenuContent>
				</DropdownMenu>

				<StandardTooltip content="Settings" side="bottom">
					<button
						type="button"
						onClick={onNavigateToSettings}
						aria-label="Settings"
						aria-current={isSettingsActive ? "page" : undefined}
						data-testid="nav-settings-button"
						className={cn(navButtonBase, isSettingsActive ? navButtonActive : navButtonInactive)}>
						<Settings className="size-3.5 shrink-0" />
						<span className="hidden @[520px]:inline">Settings</span>
					</button>
				</StandardTooltip>
			</nav>
		</header>
	)
}
