/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Converted ModeSelector picker to a Kairo bottom Sheet
 * with search, keyboard arrow/Enter navigation, and Lucide icons. All props,
 * test IDs, invalid-mode fallback, and tracking behavior are preserved.
 */
import React from "react"
import { Fzf } from "fzf"
import { Check, Info, Search, Settings, X } from "lucide-react"

import { type ModeConfig, type CustomModePrompts } from "@kairo-ai/types"

import { type Mode, getAllModes, defaultModeSlug } from "@kairo-shared/modes"

import { vscode } from "@/utils/vscode"
import { cn } from "@/lib/utils"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { useAppTranslation } from "@/i18n/TranslationContext"
import { useKairoPortal } from "@/components/ui/hooks/useKairoPortal"
import { StandardTooltip } from "@/components/ui"
import { Sheet } from "@/kairo"

interface ModeSelectorProps {
	value: Mode
	onChange: (value: Mode) => void
	disabled?: boolean
	title: string
	triggerClassName?: string
	modeShortcutText: string
	customModes?: ModeConfig[]
	customModePrompts?: CustomModePrompts
	disableSearch?: boolean
}

export const ModeSelector = ({
	value,
	onChange,
	disabled = false,
	title,
	triggerClassName = "",
	modeShortcutText,
	customModes,
	customModePrompts,
	disableSearch = false,
}: ModeSelectorProps) => {
	const [open, setOpen] = React.useState(false)
	const [searchValue, setSearchValue] = React.useState("")
	const [activeIndex, setActiveIndex] = React.useState(0)
	const searchInputRef = React.useRef<HTMLInputElement>(null)
	const triggerRef = React.useRef<HTMLButtonElement>(null)
	const selectedItemRef = React.useRef<HTMLButtonElement>(null)
	const scrollContainerRef = React.useRef<HTMLDivElement>(null)
	const lastNotifiedInvalidModeRef = React.useRef<string | null>(null)
	const portalContainer = useKairoPortal("roo-portal")
	const { hasOpenedModeSelector, setHasOpenedModeSelector } = useExtensionState()
	const { t } = useAppTranslation()

	const trackModeSelectorOpened = React.useCallback(() => {
		if (!hasOpenedModeSelector) {
			setHasOpenedModeSelector(true)
			vscode.postMessage({ type: "hasOpenedModeSelector", bool: true })
		}
	}, [hasOpenedModeSelector, setHasOpenedModeSelector])

	const modes = React.useMemo(() => {
		const allModes = getAllModes(customModes)

		return allModes.map((mode) => ({
			...mode,
			description: customModePrompts?.[mode.slug]?.description ?? mode.description,
		}))
	}, [customModes, customModePrompts])

	const selectedMode = React.useMemo(() => {
		return modes.find((mode) => mode.slug === value) ?? modes.find((mode) => mode.slug === defaultModeSlug)
	}, [modes, value])

	React.useEffect(() => {
		const isValidMode = modes.some((mode) => mode.slug === value)

		if (isValidMode) {
			lastNotifiedInvalidModeRef.current = null
			return
		}

		if (lastNotifiedInvalidModeRef.current === value) {
			return
		}

		const fallbackMode = modes.find((mode) => mode.slug === defaultModeSlug)
		if (fallbackMode) {
			lastNotifiedInvalidModeRef.current = value
			onChange(fallbackMode.slug as Mode)
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- onChange omitted to prevent loops when parent doesn't memoize
	}, [modes, value])

	const nameSearchItems = React.useMemo(
		() =>
			modes.map((mode) => ({
				original: mode,
				searchStr: [mode.name, mode.slug].filter(Boolean).join(" "),
			})),
		[modes],
	)

	const descriptionSearchItems = React.useMemo(
		() =>
			modes.map((mode) => ({
				original: mode,
				searchStr: mode.description || "",
			})),
		[modes],
	)

	const nameFzfInstance = React.useMemo(
		() => new Fzf(nameSearchItems, { selector: (item) => item.searchStr }),
		[nameSearchItems],
	)

	const descriptionFzfInstance = React.useMemo(
		() => new Fzf(descriptionSearchItems, { selector: (item) => item.searchStr }),
		[descriptionSearchItems],
	)

	const filteredModes = React.useMemo(() => {
		if (!searchValue) return modes

		const nameMatches = nameFzfInstance.find(searchValue)
		const nameMatchedModes = new Set(nameMatches.map((result) => result.item.original.slug))
		const descriptionMatches = descriptionFzfInstance.find(searchValue)

		return [
			...nameMatches.map((result) => result.item.original),
			...descriptionMatches
				.filter((result) => !nameMatchedModes.has(result.item.original.slug))
				.map((result) => result.item.original),
		]
	}, [modes, searchValue, nameFzfInstance, descriptionFzfInstance])

	React.useEffect(() => {
		const idx = filteredModes.findIndex((m) => m.slug === value)
		setActiveIndex(idx >= 0 ? idx : 0)
	}, [filteredModes, value, open])

	const onClearSearch = React.useCallback(() => {
		setSearchValue("")
		searchInputRef.current?.focus()
	}, [])

	const handleSelect = React.useCallback(
		(modeSlug: string) => {
			onChange(modeSlug as Mode)
			setOpen(false)
			setSearchValue("")
		},
		[onChange],
	)

	const onOpenChange = React.useCallback(
		(isOpen: boolean) => {
			if (isOpen) trackModeSelectorOpened()
			setOpen(isOpen)
			if (!isOpen) setSearchValue("")
		},
		[trackModeSelectorOpened],
	)

	const handleKeyDown = React.useCallback(
		(e: React.KeyboardEvent) => {
			if (filteredModes.length === 0) return
			if (e.key === "ArrowDown") {
				e.preventDefault()
				setActiveIndex((prev) => (prev + 1) % filteredModes.length)
			} else if (e.key === "ArrowUp") {
				e.preventDefault()
				setActiveIndex((prev) => (prev - 1 + filteredModes.length) % filteredModes.length)
			} else if (e.key === "Enter" && filteredModes[activeIndex]) {
				e.preventDefault()
				handleSelect(filteredModes[activeIndex].slug)
			}
		},
		[filteredModes, activeIndex, handleSelect],
	)

	React.useEffect(() => {
		if (open) {
			requestAnimationFrame(() => {
				if (selectedItemRef.current && scrollContainerRef.current) {
					selectedItemRef.current.scrollIntoView({ block: "nearest" })
				}
			})
		}
	}, [open])

	const instructionText = `${t("chat:modeSelector.description")} ${modeShortcutText}`

	return (
		<div data-testid="mode-selector-root" className="inline-flex">
			<StandardTooltip content={title}>
				<button
					ref={triggerRef}
					type="button"
					disabled={disabled}
					aria-expanded={open}
					data-testid="mode-selector-trigger"
					onClick={() => onOpenChange(!open)}
					className={cn(
						"inline-flex min-h-9 items-center relative whitespace-nowrap px-3 text-[13px] font-medium",
						"rounded-full border-0 bg-[var(--k-fill)] text-[var(--k-text)]",
						"transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-text-2)]",
						disabled
							? "opacity-45 cursor-not-allowed"
							: "hover:opacity-90 cursor-pointer",
						triggerClassName,
						!disabled && !hasOpenedModeSelector
							? "bg-[var(--k-primary)] text-[var(--k-on-primary)]"
							: null,
					)}>
					<span className="truncate">{selectedMode?.name || ""}</span>
				</button>
			</StandardTooltip>

			<Sheet
				open={open}
				onOpenChange={onOpenChange}
				title={t("chat:modeSelector.title")}
				container={portalContainer}
				onOpenAutoFocus={(e) => {
					if (!disableSearch && searchInputRef.current) {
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
					{!disableSearch && (
						<div className="relative flex items-center">
							<Search
								size={16}
								strokeWidth={1.75}
								aria-hidden="true"
								className="pointer-events-none absolute left-3 text-[var(--k-text-2)]"
							/>
							<input
								aria-label={t("common:kairo.composer.searchModes")}
								ref={searchInputRef}
								value={searchValue}
								onChange={(e) => setSearchValue(e.target.value)}
								placeholder={t("chat:modeSelector.searchPlaceholder")}
								className="h-10 w-full rounded-full border-0 bg-[var(--k-fill)] pl-9 pr-9 text-[15px] text-[var(--k-text)] placeholder:text-[var(--k-text-2)] focus:outline-0 focus-visible:outline-2 focus-visible:outline-[var(--k-text-2)]"
								data-testid="mode-search-input"
							/>
							{searchValue.length > 0 && (
								<button
									type="button"
									aria-label={t("common:kairo.tasks.clearSearch")}
									onClick={onClearSearch}
									className="absolute right-2 inline-flex size-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--k-text-2)] hover:text-[var(--k-text)]">
									<X size={16} strokeWidth={1.75} aria-hidden="true" />
								</button>
							)}
						</div>
					)}

					<div ref={scrollContainerRef} className="max-h-[46vh] overflow-y-auto flex flex-col gap-1">
						{filteredModes.length === 0 && searchValue ? (
							<div className="py-6 text-center text-[13px] text-[var(--k-text-2)]">
								{t("chat:modeSelector.noResults")}
							</div>
						) : (
							filteredModes.map((mode, idx) => {
								const isSelected = mode.slug === value
								const isHighlighted = idx === activeIndex
								return (
									<button
										key={mode.slug}
										type="button"
										ref={isSelected ? selectedItemRef : null}
										onClick={() => handleSelect(mode.slug)}
										className={cn(
											"flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-[12px] border-0 px-3 py-2 text-left transition-colors duration-200",
											isSelected || isHighlighted
												? "bg-[var(--k-fill)] text-[var(--k-text)]"
												: "bg-transparent text-[var(--k-text)] hover:bg-[var(--k-fill)]",
										)}
										data-testid="mode-selector-item">
										<div className="min-w-0 flex-1">
											<div className="truncate text-[15px] font-medium">{mode.name}</div>
											{mode.description && (
												<div className="truncate text-[13px] text-[var(--k-text-2)]">
													{mode.description}
												</div>
											)}
										</div>
										{isSelected && <Check size={16} strokeWidth={1.75} aria-hidden="true" />}
									</button>
								)
							})
						)}
					</div>

					<div className="flex items-center justify-between border-t border-[var(--k-line)] pt-2">
						<button
							type="button"
							title={t("chat:modeSelector.settings")}
							aria-label={t("chat:modeSelector.settings")}
							onClick={() => {
								vscode.postMessage({
									type: "switchTab",
									tab: "settings",
									values: { section: "modes" },
								})
								setOpen(false)
							}}
							className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-[12px] border-0 bg-transparent px-2.5 text-[13px] font-medium text-[var(--k-text-2)] hover:bg-[var(--k-fill)] hover:text-[var(--k-text)]">
							<Settings size={16} strokeWidth={1.75} aria-hidden="true" />
							<span>{t("chat:modeSelector.settings")}</span>
						</button>
						<StandardTooltip content={instructionText}>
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
