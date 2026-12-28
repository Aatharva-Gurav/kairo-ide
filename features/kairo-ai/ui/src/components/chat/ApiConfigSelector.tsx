/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Converted ApiConfigSelector picker to a Kairo bottom Sheet
 * with search, keyboard navigation, pin/lock/edit actions, and Lucide icons.
 */
import { useState, useMemo, useCallback, useRef, useEffect } from "react"
import { Fzf } from "fzf"
import { Check, Info, Lock, Pin, Search, Settings, Unlock, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { useKairoPortal } from "@/components/ui/hooks/useKairoPortal"
import { StandardTooltip, Button } from "@/components/ui"
import { useAppTranslation } from "@/i18n/TranslationContext"
import { vscode } from "@/utils/vscode"
import { Sheet } from "@/kairo"

interface ApiConfigSelectorProps {
	value: string
	displayName: string
	disabled?: boolean
	title: string
	onChange: (value: string) => void
	triggerClassName?: string
	listApiConfigMeta: Array<{ id: string; name: string; modelId?: string }>
	pinnedApiConfigs?: Record<string, boolean>
	togglePinnedApiConfig: (id: string) => void
	lockApiConfigAcrossModes: boolean
	onToggleLockApiConfig: () => void
}

export const ApiConfigSelector = ({
	value,
	displayName,
	disabled = false,
	title,
	onChange,
	triggerClassName = "",
	listApiConfigMeta,
	pinnedApiConfigs,
	togglePinnedApiConfig,
	lockApiConfigAcrossModes,
	onToggleLockApiConfig,
}: ApiConfigSelectorProps) => {
	const { t } = useAppTranslation()
	const [open, setOpen] = useState(false)
	const [searchValue, setSearchValue] = useState("")
	const [activeIndex, setActiveIndex] = useState(0)
	const triggerRef = useRef<HTMLButtonElement>(null)
	const searchInputRef = useRef<HTMLInputElement>(null)
	const portalContainer = useKairoPortal("roo-portal")

	const searchableItems = useMemo(
		() =>
			listApiConfigMeta.map((config) => ({
				original: config,
				searchStr: [config.name, config.modelId].filter(Boolean).join(" "),
			})),
		[listApiConfigMeta],
	)

	const fzfInstance = useMemo(
		() => new Fzf(searchableItems, { selector: (item) => item.searchStr }),
		[searchableItems],
	)

	const filteredConfigs = useMemo(() => {
		if (!searchValue) {
			return listApiConfigMeta
		}

		return fzfInstance.find(searchValue).map((result) => result.item.original)
	}, [listApiConfigMeta, searchValue, fzfInstance])

	const { pinnedConfigs, unpinnedConfigs, orderedConfigs } = useMemo(() => {
		const pinned = filteredConfigs.filter((config) => pinnedApiConfigs?.[config.id])
		const unpinned = filteredConfigs.filter((config) => !pinnedApiConfigs?.[config.id])
		return { pinnedConfigs: pinned, unpinnedConfigs: unpinned, orderedConfigs: [...pinned, ...unpinned] }
	}, [filteredConfigs, pinnedApiConfigs])

	useEffect(() => {
		const idx = orderedConfigs.findIndex((c) => c.id === value)
		setActiveIndex(idx >= 0 ? idx : 0)
	}, [orderedConfigs, value, open])

	const handleSelect = useCallback(
		(configId: string) => {
			onChange(configId)
			setOpen(false)
			setSearchValue("")
		},
		[onChange],
	)

	const handleEditClick = useCallback(() => {
		vscode.postMessage({ type: "switchTab", tab: "settings" })
		setOpen(false)
	}, [])

	const handleKeyDown = useCallback(
		(e: React.KeyboardEvent) => {
			if (orderedConfigs.length === 0) return
			if (e.key === "ArrowDown") {
				e.preventDefault()
				setActiveIndex((prev) => (prev + 1) % orderedConfigs.length)
			} else if (e.key === "ArrowUp") {
				e.preventDefault()
				setActiveIndex((prev) => (prev - 1 + orderedConfigs.length) % orderedConfigs.length)
			} else if (e.key === "Enter" && orderedConfigs[activeIndex]) {
				e.preventDefault()
				handleSelect(orderedConfigs[activeIndex].id)
			}
		},
		[orderedConfigs, activeIndex, handleSelect],
	)

	const renderConfigItem = useCallback(
		(config: { id: string; name: string; modelId?: string }, isPinned: boolean, flatIndex: number) => {
			const isCurrentConfig = config.id === value
			const isHighlighted = flatIndex === activeIndex

			return (
				<div
					key={config.id}
					role="option"
					aria-selected={isCurrentConfig}
					onClick={() => handleSelect(config.id)}
					className={cn(
						"flex min-h-11 cursor-pointer items-center gap-2 rounded-[12px] px-3 py-2 text-[15px] group transition-colors duration-200",
						isCurrentConfig || isHighlighted
							? "bg-[var(--k-fill)] text-[var(--k-text)]"
							: "text-[var(--k-text)] hover:bg-[var(--k-fill)]",
					)}>
					<div className="min-w-0 flex-1 overflow-hidden">
						<div className="truncate font-medium">{config.name}</div>
						{config.modelId && (
							<div className="truncate text-[13px] text-[var(--k-text-2)] font-mono">
								{config.modelId}
							</div>
						)}
					</div>
					<div className="flex shrink-0 items-center gap-1">
						{isCurrentConfig && <Check size={16} strokeWidth={1.75} aria-hidden="true" />}
						<StandardTooltip content={isPinned ? t("chat:unpin") : t("chat:pin")}>
							<Button
								variant="ghost"
								size="icon"
								tabIndex={-1}
								aria-label={isPinned ? t("chat:unpin") : t("chat:pin")}
								onClick={(e) => {
									e.stopPropagation()
									togglePinnedApiConfig(config.id)
									vscode.postMessage({ type: "toggleApiConfigPin", text: config.id })
								}}
								className={cn(
									"size-8 rounded-full flex items-center justify-center",
									isPinned ? "text-[var(--k-text)]" : "text-[var(--k-text-2)] opacity-70 hover:opacity-100",
								)}>
								<Pin size={15} strokeWidth={1.75} />
							</Button>
						</StandardTooltip>
					</div>
				</div>
			)
		},
		[value, activeIndex, handleSelect, t, togglePinnedApiConfig],
	)

	return (
		<div data-testid="api-config-selector-root" className="inline-flex min-w-0">
			<StandardTooltip content={title}>
				<button
					ref={triggerRef}
					type="button"
					disabled={disabled}
					aria-expanded={open}
					data-testid="dropdown-trigger"
					onClick={() => setOpen((prev) => !prev)}
					className={cn(
						"min-w-0 inline-flex min-h-9 items-center relative whitespace-nowrap px-3 text-[13px] font-medium",
						"rounded-full border-0 bg-[var(--k-fill)] text-[var(--k-text)]",
						"transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-text-2)]",
						disabled ? "opacity-45 cursor-not-allowed" : "hover:opacity-90 cursor-pointer",
						triggerClassName,
					)}>
					<span className="truncate">{displayName || t("prompts:apiConfiguration.title")}</span>
				</button>
			</StandardTooltip>

			<Sheet
				open={open}
				onOpenChange={(next) => {
					setOpen(next)
					if (!next) setSearchValue("")
				}}
				title={t("prompts:apiConfiguration.title")}
				container={portalContainer}
				onOpenAutoFocus={(e) => {
					if (searchInputRef.current) {
						e.preventDefault()
						searchInputRef.current.focus()
					}
				}}
				onCloseAutoFocus={(e) => {
					if (triggerRef.current) {
						e.preventDefault()
						triggerRef.current.focus()
					}
				}}>
				<div className="flex flex-col gap-3" onKeyDown={handleKeyDown}>
					<div className="relative flex items-center">
						<Search
							size={16}
							strokeWidth={1.75}
							aria-hidden="true"
							className="pointer-events-none absolute left-3 text-[var(--k-text-2)]"
						/>
						<input
							ref={searchInputRef}
							aria-label={t("common:kairo.composer.searchProfiles")}
							value={searchValue}
							onChange={(e) => setSearchValue(e.target.value)}
							placeholder={t("common:ui.search_placeholder")}
							className="h-10 w-full rounded-full border-0 bg-[var(--k-fill)] pl-9 pr-9 text-[15px] text-[var(--k-text)] placeholder:text-[var(--k-text-2)] focus:outline-0 focus-visible:outline-2 focus-visible:outline-[var(--k-text-2)]"
						/>
						{searchValue.length > 0 && (
							<button
								type="button"
								aria-label={t("common:kairo.tasks.clearSearch")}
								onClick={() => setSearchValue("")}
								className="absolute right-2 inline-flex size-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--k-text-2)] hover:text-[var(--k-text)]">
								<X size={16} strokeWidth={1.75} aria-hidden="true" />
							</button>
						)}
					</div>

					{filteredConfigs.length === 0 && searchValue ? (
						<div className="py-6 text-center text-[13px] text-[var(--k-text-2)]">
							{t("common:ui.no_results")}
						</div>
					) : (
						<div role="listbox" className="max-h-[46vh] overflow-y-auto flex flex-col gap-2">
							{pinnedConfigs.length > 0 && (
								<div className="flex flex-col gap-1 border-b border-[var(--k-line)] pb-2" aria-label="Pinned configurations">
									{pinnedConfigs.map((config, i) => renderConfigItem(config, true, i))}
								</div>
							)}
							{unpinnedConfigs.length > 0 && (
								<div className="flex flex-col gap-1" aria-label="All configurations">
									{unpinnedConfigs.map((config, i) =>
										renderConfigItem(config, false, pinnedConfigs.length + i),
									)}
								</div>
							)}
						</div>
					)}

					<div className="flex items-center justify-between border-t border-[var(--k-line)] pt-2">
						<div className="flex items-center gap-1">
							<button
								type="button"
								title={t("chat:edit")}
								aria-label={t("chat:edit")}
								onClick={handleEditClick}
								className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--k-text-2)] hover:bg-[var(--k-fill)] hover:text-[var(--k-text)]">
								<Settings size={18} strokeWidth={1.75} aria-hidden="true" />
							</button>
							<button
								type="button"
								title={
									lockApiConfigAcrossModes
										? t("chat:unlockApiConfigAcrossModes")
										: t("chat:lockApiConfigAcrossModes")
								}
								aria-label={
									lockApiConfigAcrossModes
										? t("chat:unlockApiConfigAcrossModes")
										: t("chat:lockApiConfigAcrossModes")
								}
								onClick={onToggleLockApiConfig}
								className={cn(
									"inline-flex size-9 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent hover:bg-[var(--k-fill)]",
									lockApiConfigAcrossModes ? "text-[var(--k-text)]" : "text-[var(--k-text-2)]",
								)}>
								{lockApiConfigAcrossModes ? (
									<Lock size={18} strokeWidth={1.75} aria-hidden="true" />
								) : (
									<Unlock size={18} strokeWidth={1.75} aria-hidden="true" />
								)}
							</button>
						</div>
						<StandardTooltip content={t("prompts:apiConfiguration.select")}>
							<span className="inline-flex size-9 items-center justify-center text-[var(--k-text-2)]">
								<Info size={16} strokeWidth={1.75} aria-hidden="true" />
							</span>
						</StandardTooltip>
					</div>
				</div>
			</Sheet>
		</div>
	)
}
