/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Limited Home recent task preview to 3 flat calm rows.
 */
import { memo } from "react"

import { vscode } from "@src/utils/vscode"
import { useAppTranslation } from "@src/i18n/TranslationContext"

import { useTaskSearch } from "./useTaskSearch"
import { useGroupedTasks } from "./useGroupedTasks"
import TaskGroupItem from "./TaskGroupItem"

const HistoryPreview = () => {
	const { tasks, searchQuery } = useTaskSearch()
	const { groups, toggleExpand } = useGroupedTasks(tasks, searchQuery)
	const { t } = useAppTranslation()

	const handleViewAllHistory = () => {
		vscode.postMessage({ type: "switchTab", tab: "history" })
	}

	// Show up to 3 recent task groups as flat calm rows on Home
	const displayGroups = groups.slice(0, 3)

	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1">
				<h2 className="m-0 text-[13px] font-medium text-[var(--k-text-2)]">
					{t("history:recentTasks")}
				</h2>
				<button
					type="button"
					onClick={handleViewAllHistory}
					className="min-h-9 cursor-pointer rounded-[12px] border-0 bg-transparent px-2 text-[13px] font-medium text-[var(--k-text-2)] transition-colors duration-200 hover:bg-[var(--k-fill)] hover:text-[var(--k-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-text-2)]"
					aria-label={t("history:viewAllHistory")}>
					{t("history:viewAllHistory")}
				</button>
			</div>
			{displayGroups.length !== 0 && (
				<div className="flex flex-col gap-1">
					{displayGroups.map((group) => (
						<TaskGroupItem
							key={group.parent.id}
							group={group}
							variant="compact"
							onToggleExpand={() => toggleExpand(group.parent.id)}
							onToggleSubtaskExpand={toggleExpand}
						/>
					))}
				</div>
			)}
		</div>
	)
}

export default memo(HistoryPreview)
