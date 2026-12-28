/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Redesigned Tasks screen with Kairo NavBar, large title,
 * search pill, Current/All segmented control, bottom Sheet sort picker, and
 * i18n strings. Preserved Virtuoso, search, grouping, batch select/delete.
 */
import React, { memo, useState, useMemo, useRef } from "react"
import {
	ArrowDown,
	ArrowDownUp,
	ArrowUp,
	Check,
	CheckSquare,
	CreditCard,
	Hash,
	History as HistoryIcon,
	ListChecks,
	Search,
	X,
	type LucideIcon,
} from "lucide-react"
import { DeleteTaskDialog } from "./DeleteTaskDialog"
import { BatchDeleteTaskDialog } from "./BatchDeleteTaskDialog"
import { Virtuoso } from "react-virtuoso"

import { Button, Checkbox } from "@/components/ui"
import { useAppTranslation } from "@/i18n/TranslationContext"
import { cn } from "@/lib/utils"
import { NavBar, Sheet } from "@/kairo"

import { Tab, TabContent } from "../common/Tab"
import { useTaskSearch } from "./useTaskSearch"
import { useGroupedTasks } from "./useGroupedTasks"
import { countAllSubtasks } from "./types"
import TaskItem from "./TaskItem"
import TaskGroupItem from "./TaskGroupItem"

type HistoryViewProps = {
	onDone: () => void
}

type SortOption = "newest" | "oldest" | "mostExpensive" | "mostTokens" | "mostRelevant"

function getDateBucket(ts: number | undefined, labels: { today: string; yesterday: string; earlier: string }): string | null {
	if (!ts) return null
	const now = new Date()
	const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
	const startOfYesterday = startOfToday - 86_400_000
	if (ts >= startOfToday) return labels.today
	if (ts >= startOfYesterday) return labels.yesterday
	return labels.earlier
}

const HistoryView = ({ onDone }: HistoryViewProps) => {
	const {
		tasks,
		searchQuery,
		setSearchQuery,
		sortOption,
		setSortOption,
		setLastNonRelevantSort,
		showAllWorkspaces,
		setShowAllWorkspaces,
	} = useTaskSearch()
	const { t } = useAppTranslation()

	const { groups, flatTasks, toggleExpand, isSearchMode } = useGroupedTasks(tasks, searchQuery)

	const [deleteTaskId, setDeleteTaskId] = useState<string | null>(null)
	const [deleteSubtaskCount, setDeleteSubtaskCount] = useState<number>(0)
	const [isSelectionMode, setIsSelectionMode] = useState(false)
	const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([])
	const [showBatchDeleteDialog, setShowBatchDeleteDialog] = useState<boolean>(false)
	const [sortSheetOpen, setSortSheetOpen] = useState(false)
	const sortTriggerRef = useRef<HTMLButtonElement>(null)

	const bucketLabels = useMemo(
		() => ({
			today: t("common:kairo.tasks.today"),
			yesterday: t("common:kairo.tasks.yesterday"),
			earlier: t("common:kairo.tasks.earlier"),
		}),
		[t],
	)

	const getSubtaskCount = useMemo(() => {
		const countMap = new Map<string, number>()
		for (const group of groups) {
			countMap.set(group.parent.id, countAllSubtasks(group.subtasks))
		}
		return (taskId: string) => countMap.get(taskId) || 0
	}, [groups])

	const handleDelete = (taskId: string) => {
		setDeleteTaskId(taskId)
		setDeleteSubtaskCount(getSubtaskCount(taskId))
	}

	const toggleSelectionMode = () => {
		setIsSelectionMode(!isSelectionMode)
		if (isSelectionMode) {
			setSelectedTaskIds([])
		}
	}

	const toggleTaskSelection = (taskId: string, isSelected: boolean) => {
		if (isSelected) {
			setSelectedTaskIds((prev) => [...prev, taskId])
		} else {
			setSelectedTaskIds((prev) => prev.filter((id) => id !== taskId))
		}
	}

	const toggleSelectAll = (selectAll: boolean) => {
		if (selectAll) {
			setSelectedTaskIds(tasks.map((task) => task.id))
		} else {
			setSelectedTaskIds([])
		}
	}

	const handleBatchDelete = () => {
		if (selectedTaskIds.length > 0) {
			setShowBatchDeleteDialog(true)
		}
	}

	const sortOptions: Array<{
		value: SortOption
		label: string
		icon: LucideIcon
		testId: string
		disabled?: boolean
	}> = [
		{ value: "newest", label: t("history:newest"), icon: ArrowDown, testId: "select-newest" },
		{ value: "oldest", label: t("history:oldest"), icon: ArrowUp, testId: "select-oldest" },
		{ value: "mostExpensive", label: t("history:mostExpensive"), icon: CreditCard, testId: "select-most-expensive" },
		{ value: "mostTokens", label: t("history:mostTokens"), icon: Hash, testId: "select-most-tokens" },
		{
			value: "mostRelevant",
			label: t("history:mostRelevant"),
			icon: Search,
			testId: "select-most-relevant",
			disabled: !searchQuery,
		},
	]

	return (
		<Tab className="bg-[var(--k-bg)]">
			<NavBar
				title={t("common:kairo.tasks.title")}
				onBack={onDone}
				backLabel={t("history:done")}
				backTestId="history-done-button"
				right={
					<button
						type="button"
						onClick={toggleSelectionMode}
						data-testid="toggle-selection-mode-button"
						aria-label={
							isSelectionMode
								? t("history:exitSelectionMode")
								: t("history:enterSelectionMode")
						}
						className={cn(
							"inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border-0 px-2.5 text-[13px] font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-text-2)]",
							isSelectionMode
								? "bg-[var(--k-primary)] text-[var(--k-on-primary)]"
								: "bg-transparent text-[var(--k-text)] hover:bg-[var(--k-fill)]",
						)}>
						{isSelectionMode ? (
							<CheckSquare size={16} strokeWidth={1.75} aria-hidden="true" />
						) : (
							<ListChecks size={16} strokeWidth={1.75} aria-hidden="true" />
						)}
					</button>
				}
			/>

			<div className="shrink-0 px-4 pt-1 pb-2">
				<div className="mx-auto flex w-full max-w-[680px] flex-col gap-2.5">
					<h2 className="m-0 text-[28px] font-semibold leading-tight tracking-tight text-[var(--k-text)]">
						{t("common:kairo.tasks.title")}
					</h2>

					{/* Search pill */}
					<div className="relative flex items-center">
						<Search
							size={16}
							strokeWidth={1.75}
							aria-hidden="true"
							className="pointer-events-none absolute left-3.5 text-[var(--k-text-2)]"
						/>
						<input
							type="text"
							className="h-10 w-full rounded-full border-0 bg-[var(--k-fill)] pl-10 pr-10 text-[15px] text-[var(--k-text)] placeholder:text-[var(--k-text-2)] focus:outline-0 focus-visible:outline-2 focus-visible:outline-[var(--k-text-2)]"
							placeholder={t("history:searchPlaceholder")}
							value={searchQuery}
							data-testid="history-search-input"
							onChange={(e) => {
								const newValue = e.target.value
								setSearchQuery(newValue)
								if (newValue && !searchQuery && sortOption !== "mostRelevant") {
									setLastNonRelevantSort(sortOption)
									setSortOption("mostRelevant")
								}
							}}
						/>
						{searchQuery && (
							<button
								type="button"
								aria-label={t("common:kairo.tasks.clearSearch")}
								onClick={() => setSearchQuery("")}
								className="absolute right-2 inline-flex size-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--k-text-2)] hover:text-[var(--k-text)]">
								<X size={16} strokeWidth={1.75} aria-hidden="true" />
							</button>
						)}
					</div>

					{/* Segmented workspace control + Sort sheet button */}
					<div className="flex items-center gap-2">
						<div
							role="tablist"
							aria-label={t("history:workspace.prefix")}
							className="flex flex-1 rounded-full bg-[var(--k-fill)] p-1">
							<button
								type="button"
								role="tab"
								aria-selected={!showAllWorkspaces}
								onClick={() => setShowAllWorkspaces(false)}
								className={cn(
									"min-h-8 flex-1 cursor-pointer rounded-full border-0 text-[13px] font-medium transition-colors duration-200",
									!showAllWorkspaces
										? "bg-[var(--k-surface)] text-[var(--k-text)]"
										: "bg-transparent text-[var(--k-text-2)] hover:text-[var(--k-text)]",
								)}>
								{t("common:kairo.tasks.currentWorkspace")}
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={showAllWorkspaces}
								onClick={() => setShowAllWorkspaces(true)}
								className={cn(
									"min-h-8 flex-1 cursor-pointer rounded-full border-0 text-[13px] font-medium transition-colors duration-200",
									showAllWorkspaces
										? "bg-[var(--k-surface)] text-[var(--k-text)]"
										: "bg-transparent text-[var(--k-text-2)] hover:text-[var(--k-text)]",
								)}>
								{t("common:kairo.tasks.allWorkspaces")}
							</button>
						</div>

						<button
							ref={sortTriggerRef}
							type="button"
							aria-expanded={sortSheetOpen}
							aria-label={t("common:kairo.tasks.sort")}
							onClick={() => setSortSheetOpen(true)}
							className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border-0 bg-[var(--k-fill)] px-3.5 text-[13px] font-medium text-[var(--k-text)] transition-colors duration-200 hover:opacity-85">
							<ArrowDownUp size={15} strokeWidth={1.75} aria-hidden="true" />
							<span className="truncate">{t(`history:sort.${sortOption}`)}</span>
						</button>
					</div>

					{/* Select all control in selection mode */}
					{isSelectionMode && tasks.length > 0 && (
						<div className="flex items-center gap-2 pt-0.5 text-[13px]">
							<Checkbox
								checked={tasks.length > 0 && selectedTaskIds.length === tasks.length}
								onCheckedChange={(checked) => toggleSelectAll(checked === true)}
								variant="description"
							/>
							<span className="text-[var(--k-text)]">
								{selectedTaskIds.length === tasks.length
									? t("history:deselectAll")
									: t("history:selectAll")}
							</span>
							<span className="ml-auto text-[13px] text-[var(--k-text-2)]">
								{t("history:selectedItems", {
									selected: selectedTaskIds.length,
									total: tasks.length,
								})}
							</span>
						</div>
					)}
				</div>
			</div>

			<TabContent className="flex flex-col px-2 py-0">
				{isSearchMode && (!flatTasks || flatTasks.length === 0) ? (
					<div
						data-testid="history-no-results"
						className="mx-auto flex w-full max-w-[420px] flex-1 flex-col items-center justify-center gap-2.5 px-6 py-12 text-center">
						<div className="flex size-12 items-center justify-center rounded-full bg-[var(--k-fill)] text-[var(--k-text-2)]">
							<Search size={20} strokeWidth={1.75} aria-hidden="true" />
						</div>
						<p className="m-0 text-[15px] font-medium text-[var(--k-text)]">
							{t("common:kairo.tasks.noMatchesTitle")}
						</p>
						<p className="m-0 text-[13px] text-[var(--k-text-2)]">
							{t("common:kairo.tasks.noMatchesDesc", { query: searchQuery })}
						</p>
						<Button
							variant="secondary"
							size="sm"
							className="mt-1 min-h-9 rounded-full border-0 bg-[var(--k-fill)] px-4 text-[13px]"
							onClick={() => setSearchQuery("")}>
							{t("common:kairo.tasks.clearSearch")}
						</Button>
					</div>
				) : !isSearchMode && groups.length === 0 ? (
					<div
						data-testid="history-empty-state"
						className="mx-auto flex w-full max-w-[420px] flex-1 flex-col items-center justify-center gap-2.5 px-6 py-12 text-center">
						<div className="flex size-12 items-center justify-center rounded-full bg-[var(--k-fill)] text-[var(--k-text-2)]">
							<HistoryIcon size={20} strokeWidth={1.75} aria-hidden="true" />
						</div>
						<p className="m-0 text-[15px] font-medium text-[var(--k-text)]">
							{t("common:kairo.tasks.emptyTitle")}
						</p>
						<p className="m-0 text-[13px] text-[var(--k-text-2)]">
							{showAllWorkspaces
								? t("common:kairo.tasks.emptyAllDesc")
								: t("common:kairo.tasks.emptyCurrentDesc")}
						</p>
						{!showAllWorkspaces && (
							<Button
								variant="secondary"
								size="sm"
								className="mt-1 min-h-9 rounded-full border-0 bg-[var(--k-fill)] px-4 text-[13px]"
								onClick={() => setShowAllWorkspaces(true)}>
								{t("common:kairo.tasks.showAllWorkspaces")}
							</Button>
						)}
					</div>
				) : isSearchMode && flatTasks ? (
					<Virtuoso
						className="flex-1 overflow-y-scroll"
						data={flatTasks}
						data-testid="virtuoso-container"
						initialTopMostItemIndex={0}
						components={{
							List: React.forwardRef((props, ref) => (
								<div
									{...props}
									ref={ref}
									className="mx-auto w-full max-w-[680px]"
									data-testid="virtuoso-item-list"
								/>
							)),
						}}
						itemContent={(_index, item) => (
							<TaskItem
								key={item.id}
								item={item}
								variant="full"
								showWorkspace={showAllWorkspaces}
								isSelectionMode={isSelectionMode}
								isSelected={selectedTaskIds.includes(item.id)}
								onToggleSelection={toggleTaskSelection}
								onDelete={handleDelete}
								className="mx-2 my-1"
							/>
						)}
					/>
				) : (
					<Virtuoso
						className="flex-1 overflow-y-scroll"
						data={groups}
						data-testid="virtuoso-container"
						initialTopMostItemIndex={0}
						components={{
							List: React.forwardRef((props, ref) => (
								<div
									{...props}
									ref={ref}
									className="mx-auto w-full max-w-[680px]"
									data-testid="virtuoso-item-list"
								/>
							)),
						}}
						itemContent={(index, group) => {
							const bucket =
								sortOption === "newest" ? getDateBucket(group.parent.ts, bucketLabels) : null
							const prevBucket =
								index > 0 && sortOption === "newest"
									? getDateBucket(groups[index - 1].parent.ts, bucketLabels)
									: null
							const showBucketHeader = bucket && bucket !== prevBucket

							return (
								<div className={index === groups.length - 1 && isSelectionMode ? "pb-20" : undefined}>
									{showBucketHeader && (
										<div className="px-4 pt-3 pb-1 text-[13px] font-medium text-[var(--k-text-2)]">
											{bucket}
										</div>
									)}
									<TaskGroupItem
										key={group.parent.id}
										group={group}
										variant="full"
										showWorkspace={showAllWorkspaces}
										isSelectionMode={isSelectionMode}
										isSelected={selectedTaskIds.includes(group.parent.id)}
										onToggleSelection={toggleTaskSelection}
										onDelete={handleDelete}
										onToggleExpand={() => toggleExpand(group.parent.id)}
										onToggleSubtaskExpand={toggleExpand}
										className="mx-2 my-1"
									/>
								</div>
							)
						}}
					/>
				)}
			</TabContent>

			{/* Sort bottom Sheet */}
			<Sheet
				open={sortSheetOpen}
				onOpenChange={setSortSheetOpen}
				title={t("common:kairo.tasks.sort")}
				onCloseAutoFocus={(e) => {
					if (sortTriggerRef.current) {
						e.preventDefault()
						sortTriggerRef.current.focus()
					}
				}}>
				<div className="flex flex-col gap-1">
					{sortOptions.map(({ value, label, icon: Icon, testId, disabled }) => {
						const isActive = sortOption === value
						return (
							<button
								key={value}
								type="button"
								disabled={disabled}
								data-testid={testId}
								onClick={() => {
									setSortOption(value)
									setSortSheetOpen(false)
								}}
								className={cn(
									"flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-[12px] border-0 px-3 text-left text-[15px] transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40",
									isActive
										? "bg-[var(--k-fill)] font-medium text-[var(--k-text)]"
										: "bg-transparent text-[var(--k-text)] hover:bg-[var(--k-fill)]",
								)}>
								<Icon size={18} strokeWidth={1.75} className="shrink-0 text-[var(--k-text-2)]" />
								<span className="flex-1 truncate">{label}</span>
								{isActive && <Check size={16} strokeWidth={1.75} />}
							</button>
						)
					})}
				</div>
			</Sheet>

			{/* Fixed action bar at bottom - selection mode */}
			{isSelectionMode && selectedTaskIds.length > 0 && (
				<div className="fixed bottom-0 left-0 right-0 z-10 border-t border-[var(--k-line)] bg-[var(--k-surface)] px-4 py-2.5">
					<div className="mx-auto flex w-full max-w-[680px] items-center justify-between gap-2">
						<div className="text-[13px] font-medium text-[var(--k-text)]">
							{t("history:selectedItems", { selected: selectedTaskIds.length, total: tasks.length })}
						</div>
						<div className="flex items-center gap-2">
							<Button
								variant="secondary"
								size="sm"
								className="min-h-9 rounded-full border-0 bg-[var(--k-fill)] px-3.5 text-[13px]"
								onClick={() => setSelectedTaskIds([])}>
								{t("history:clearSelection")}
							</Button>
							<Button
								variant="primary"
								size="sm"
								className="min-h-9 rounded-full px-3.5 text-[13px]"
								onClick={handleBatchDelete}>
								{t("history:deleteSelected")}
							</Button>
						</div>
					</div>
				</div>
			)}

			{deleteTaskId && (
				<DeleteTaskDialog
					taskId={deleteTaskId}
					subtaskCount={deleteSubtaskCount}
					onOpenChange={(open) => {
						if (!open) {
							setDeleteTaskId(null)
							setDeleteSubtaskCount(0)
						}
					}}
					open
				/>
			)}

			{showBatchDeleteDialog && (
				<BatchDeleteTaskDialog
					taskIds={selectedTaskIds}
					open={showBatchDeleteDialog}
					onOpenChange={(open) => {
						if (!open) {
							setShowBatchDeleteDialog(false)
							setSelectedTaskIds([])
							setIsSelectionMode(false)
						}
					}}
				/>
			)}
		</Tab>
	)
}

export default memo(HistoryView)
