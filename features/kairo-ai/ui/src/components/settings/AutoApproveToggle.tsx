/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Replaced codicon spans with Lucide icons and applied calm
 * pill button styling.
 */
import type { GlobalSettings } from "@kairo-ai/types"
import { CheckCheck, Eye, HelpCircle, ListTree, Pencil, Plug, RefreshCw, TerminalSquare, type LucideIcon } from "lucide-react"

import { useAppTranslation } from "@/i18n/TranslationContext"
import { cn } from "@/lib/utils"
import { Button, StandardTooltip } from "@/components/ui"

const TOGGLE_ICON_MAP: Record<string, LucideIcon> = {
	eye: Eye,
	edit: Pencil,
	plug: Plug,
	sync: RefreshCw,
	"list-tree": ListTree,
	terminal: TerminalSquare,
	question: HelpCircle,
}

type AutoApproveToggles = Pick<
	GlobalSettings,
	| "alwaysAllowReadOnly"
	| "alwaysAllowWrite"
	| "alwaysAllowMcp"
	| "alwaysAllowModeSwitch"
	| "alwaysAllowSubtasks"
	| "alwaysAllowExecute"
	| "alwaysAllowFollowupQuestions"
>

export type AutoApproveSetting = keyof AutoApproveToggles

type AutoApproveConfig = {
	key: AutoApproveSetting
	labelKey: string
	descriptionKey: string
	icon: string
	testId: string
}

export const autoApproveSettingsConfig: Record<AutoApproveSetting, AutoApproveConfig> = {
	alwaysAllowReadOnly: {
		key: "alwaysAllowReadOnly",
		labelKey: "settings:autoApprove.readOnly.label",
		descriptionKey: "settings:autoApprove.readOnly.description",
		icon: "eye",
		testId: "always-allow-readonly-toggle",
	},
	alwaysAllowWrite: {
		key: "alwaysAllowWrite",
		labelKey: "settings:autoApprove.write.label",
		descriptionKey: "settings:autoApprove.write.description",
		icon: "edit",
		testId: "always-allow-write-toggle",
	},
	alwaysAllowMcp: {
		key: "alwaysAllowMcp",
		labelKey: "settings:autoApprove.mcp.label",
		descriptionKey: "settings:autoApprove.mcp.description",
		icon: "plug",
		testId: "always-allow-mcp-toggle",
	},
	alwaysAllowModeSwitch: {
		key: "alwaysAllowModeSwitch",
		labelKey: "settings:autoApprove.modeSwitch.label",
		descriptionKey: "settings:autoApprove.modeSwitch.description",
		icon: "sync",
		testId: "always-allow-mode-switch-toggle",
	},
	alwaysAllowSubtasks: {
		key: "alwaysAllowSubtasks",
		labelKey: "settings:autoApprove.subtasks.label",
		descriptionKey: "settings:autoApprove.subtasks.description",
		icon: "list-tree",
		testId: "always-allow-subtasks-toggle",
	},
	alwaysAllowExecute: {
		key: "alwaysAllowExecute",
		labelKey: "settings:autoApprove.execute.label",
		descriptionKey: "settings:autoApprove.execute.description",
		icon: "terminal",
		testId: "always-allow-execute-toggle",
	},
	alwaysAllowFollowupQuestions: {
		key: "alwaysAllowFollowupQuestions",
		labelKey: "settings:autoApprove.followupQuestions.label",
		descriptionKey: "settings:autoApprove.followupQuestions.description",
		icon: "question",
		testId: "always-allow-followup-questions-toggle",
	},
}

type AutoApproveToggleProps = AutoApproveToggles & {
	onToggle: (key: AutoApproveSetting, value: boolean) => void
}

export const AutoApproveToggle = ({ onToggle, ...props }: AutoApproveToggleProps) => {
	const { t } = useAppTranslation()

	return (
		<div className={cn("flex flex-row flex-wrap gap-2 py-2")}>
			{Object.values(autoApproveSettingsConfig).map(({ key, descriptionKey, labelKey, icon, testId }) => {
				const IconComp = TOGGLE_ICON_MAP[icon] ?? CheckCheck
				return (
					<StandardTooltip key={key} content={t(descriptionKey || "")}>
						<Button
							variant={props[key] ? "primary" : "secondary"}
							onClick={() => onToggle(key, !props[key])}
							aria-label={t(labelKey)}
							aria-pressed={!!props[key]}
							data-testid={testId}
							className={cn(
								"min-h-9 gap-1.5 rounded-full px-3.5 text-[13px] whitespace-nowrap border-0",
								!props[key] && "bg-[var(--k-fill)] text-[var(--k-text)] opacity-75",
							)}>
							<IconComp size={15} strokeWidth={1.75} aria-hidden="true" />
							<span>{t(labelKey)}</span>
						</Button>
					</StandardTooltip>
				)
			})}
		</div>
	)
}
