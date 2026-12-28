/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Converted AutoApproveDropdown to a Kairo bottom Sheet
 * with Lucide icons replacing codicons and 36px+ touch targets.
 */
import React from "react"
import {
	CheckCheck,
	Eye,
	HelpCircle,
	LayoutList,
	ListChecks,
	ListTree,
	Pencil,
	Plug,
	RefreshCw,
	Settings,
	ShieldOff,
	TerminalSquare,
	type LucideIcon,
} from "lucide-react"

import { vscode } from "@/utils/vscode"
import { cn } from "@/lib/utils"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { useAppTranslation } from "@/i18n/TranslationContext"
import { useAutoApprovalToggles } from "@/hooks/useAutoApprovalToggles"
import { useAutoApprovalState } from "@/hooks/useAutoApprovalState"
import { useKairoPortal } from "@/components/ui/hooks/useKairoPortal"
import { StandardTooltip, ToggleSwitch, Button } from "@/components/ui"
import { Sheet } from "@/kairo"

import { AutoApproveSetting, autoApproveSettingsConfig } from "../settings/AutoApproveToggle"

const AUTO_APPROVE_LUCIDE_MAP: Record<string, LucideIcon> = {
	eye: Eye,
	edit: Pencil,
	plug: Plug,
	sync: RefreshCw,
	"list-tree": ListTree,
	terminal: TerminalSquare,
	question: HelpCircle,
}

interface AutoApproveDropdownProps {
	disabled?: boolean
	triggerClassName?: string
}

export const AutoApproveDropdown = ({ disabled = false, triggerClassName = "" }: AutoApproveDropdownProps) => {
	const [open, setOpen] = React.useState(false)
	const triggerRef = React.useRef<HTMLButtonElement>(null)
	const portalContainer = useKairoPortal("roo-portal")
	const { t } = useAppTranslation()

	const {
		autoApprovalEnabled,
		setAutoApprovalEnabled,
		setAlwaysAllowReadOnly,
		setAlwaysAllowWrite,
		setAlwaysAllowExecute,
		setAlwaysAllowMcp,
		setAlwaysAllowModeSwitch,
		setAlwaysAllowSubtasks,
		setAlwaysAllowFollowupQuestions,
	} = useExtensionState()

	const toggles = useAutoApprovalToggles()

	const onAutoApproveToggle = React.useCallback(
		(key: AutoApproveSetting, value: boolean) => {
			vscode.postMessage({ type: "updateSettings", updatedSettings: { [key]: value } })

			switch (key) {
				case "alwaysAllowReadOnly":
					setAlwaysAllowReadOnly(value)
					break
				case "alwaysAllowWrite":
					setAlwaysAllowWrite(value)
					break
				case "alwaysAllowExecute":
					setAlwaysAllowExecute(value)
					break
				case "alwaysAllowMcp":
					setAlwaysAllowMcp(value)
					break
				case "alwaysAllowModeSwitch":
					setAlwaysAllowModeSwitch(value)
					break
				case "alwaysAllowSubtasks":
					setAlwaysAllowSubtasks(value)
					break
				case "alwaysAllowFollowupQuestions":
					setAlwaysAllowFollowupQuestions(value)
					break
			}

			if (value && !autoApprovalEnabled) {
				setAutoApprovalEnabled(true)
				vscode.postMessage({ type: "autoApprovalEnabled", bool: true })
			}
		},
		[
			autoApprovalEnabled,
			setAlwaysAllowReadOnly,
			setAlwaysAllowWrite,
			setAlwaysAllowExecute,
			setAlwaysAllowMcp,
			setAlwaysAllowModeSwitch,
			setAlwaysAllowSubtasks,
			setAlwaysAllowFollowupQuestions,
			setAutoApprovalEnabled,
		],
	)

	const handleSelectAll = React.useCallback(() => {
		Object.keys(autoApproveSettingsConfig).forEach((key) => {
			onAutoApproveToggle(key as AutoApproveSetting, true)
		})
		if (!autoApprovalEnabled) {
			setAutoApprovalEnabled(true)
			vscode.postMessage({ type: "autoApprovalEnabled", bool: true })
		}
	}, [onAutoApproveToggle, autoApprovalEnabled, setAutoApprovalEnabled])

	const handleSelectNone = React.useCallback(() => {
		Object.keys(autoApproveSettingsConfig).forEach((key) => {
			onAutoApproveToggle(key as AutoApproveSetting, false)
		})
	}, [onAutoApproveToggle])

	const handleOpenSettings = React.useCallback(() => {
		setOpen(false)
		window.postMessage({ type: "action", action: "settingsButtonClicked", values: { section: "autoApprove" } })
	}, [])

	const handleAutoApprovalToggle = React.useCallback(() => {
		const newValue = !(autoApprovalEnabled ?? false)
		setAutoApprovalEnabled(newValue)
		vscode.postMessage({ type: "autoApprovalEnabled", bool: newValue })
	}, [autoApprovalEnabled, setAutoApprovalEnabled])

	const settingsArray = Object.values(autoApproveSettingsConfig)
	const enabledCount = React.useMemo(() => Object.values(toggles).filter((value) => !!value).length, [toggles])
	const totalCount = React.useMemo(() => Object.keys(toggles).length, [toggles])
	const { effectiveAutoApprovalEnabled } = useAutoApprovalState(toggles, autoApprovalEnabled)

	const tooltipText =
		!effectiveAutoApprovalEnabled || enabledCount === 0
			? t("chat:autoApprove.tooltipManage")
			: t("chat:autoApprove.tooltipStatus", {
					toggles: settingsArray
						.filter((setting) => toggles[setting.key])
						.map((setting) => t(setting.labelKey))
						.join(", "),
				})

	return (
		<div data-testid="auto-approve-dropdown-root" className="inline-flex">
			<StandardTooltip content={tooltipText}>
				<button
					ref={triggerRef}
					type="button"
					disabled={disabled}
					aria-expanded={open}
					data-testid="auto-approve-dropdown-trigger"
					onClick={() => setOpen((prev) => !prev)}
					className={cn(
						"inline-flex min-h-9 items-center gap-1.5 relative whitespace-nowrap px-3 text-[13px] font-medium",
						"rounded-full border-0 bg-[var(--k-fill)] text-[var(--k-text)]",
						"transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-text-2)]",
						disabled ? "opacity-45 cursor-not-allowed" : "hover:opacity-90 cursor-pointer",
						triggerClassName,
					)}>
					{!effectiveAutoApprovalEnabled ? (
						<ShieldOff size={14} strokeWidth={1.75} className="shrink-0 text-[var(--k-text-2)]" />
					) : (
						<CheckCheck size={14} strokeWidth={1.75} className="shrink-0" />
					)}
					<span className="truncate">
						{!effectiveAutoApprovalEnabled
							? t("chat:autoApprove.triggerLabelOffShort")
							: enabledCount === totalCount
								? t("chat:autoApprove.triggerLabelAll")
								: enabledCount}
					</span>
				</button>
			</StandardTooltip>

			<Sheet
				open={open}
				onOpenChange={setOpen}
				title={t("chat:autoApprove.title")}
				container={portalContainer}
				onCloseAutoFocus={(e) => {
					if (triggerRef.current) {
						e.preventDefault()
						triggerRef.current.focus()
					}
				}}>
				<div className="flex flex-col gap-3">
					<p className="m-0 text-[13px] text-[var(--k-text-2)]">{t("chat:autoApprove.description")}</p>

					<div className="flex items-center justify-between rounded-[12px] bg-[var(--k-fill)] px-3.5 py-2.5">
						<span className="text-[15px] font-medium text-[var(--k-text)]">
							{t("chat:autoApprove.title")}
						</span>
						<ToggleSwitch
							checked={effectiveAutoApprovalEnabled}
							aria-label="Toggle auto-approval"
							onChange={handleAutoApprovalToggle}
						/>
					</div>

					<div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
						{settingsArray.map(({ key, labelKey, descriptionKey, icon }) => {
							const isEnabled = toggles[key]
							const IconComp = AUTO_APPROVE_LUCIDE_MAP[icon] ?? CheckCheck
							return (
								<StandardTooltip key={key} content={t(descriptionKey)}>
									<button
										type="button"
										onClick={() => onAutoApproveToggle(key, !isEnabled)}
										disabled={!effectiveAutoApprovalEnabled}
										data-testid={`auto-approve-${key}`}
										className={cn(
											"flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[12px] border-0 px-3 py-2 text-left text-[13px] font-medium transition-colors duration-200",
											isEnabled && effectiveAutoApprovalEnabled
												? "bg-[var(--k-primary)] text-[var(--k-on-primary)]"
												: "bg-[var(--k-fill)] text-[var(--k-text)]",
											!effectiveAutoApprovalEnabled && "opacity-45 cursor-not-allowed",
										)}>
										<IconComp size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
										<span className="min-w-0 flex-1 truncate">{t(labelKey)}</span>
									</button>
								</StandardTooltip>
							)
						})}
					</div>

					<div className="flex items-center justify-between border-t border-[var(--k-line)] pt-2">
						<div className="flex items-center gap-1">
							<Button
								variant="ghost"
								size="sm"
								aria-label={t("chat:autoApprove.selectAll")}
								onClick={handleSelectAll}
								disabled={!effectiveAutoApprovalEnabled}
								className="min-h-9 gap-1.5 rounded-[12px] px-2.5 text-[13px] font-medium">
								<ListChecks size={16} strokeWidth={1.75} />
								<span>{t("chat:autoApprove.all")}</span>
							</Button>
							<Button
								variant="ghost"
								size="sm"
								aria-label={t("chat:autoApprove.selectNone")}
								onClick={handleSelectNone}
								disabled={!effectiveAutoApprovalEnabled}
								className="min-h-9 gap-1.5 rounded-[12px] px-2.5 text-[13px] font-medium">
								<LayoutList size={16} strokeWidth={1.75} />
								<span>{t("chat:autoApprove.none")}</span>
							</Button>
						</div>
						<button
							type="button"
							onClick={handleOpenSettings}
							aria-label={t("common:kairo.settings")}
							className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--k-text-2)] hover:bg-[var(--k-fill)] hover:text-[var(--k-text)]">
							<Settings size={18} strokeWidth={1.75} aria-hidden="true" />
						</button>
					</div>
				</div>
			</Sheet>
		</div>
	)
}
