import React from "react"
import type { HistoryItem } from "@kairo-ai/types"
import { formatTimeAgo } from "@/utils/format"
import { CopyButton } from "./CopyButton"
import { ExportButton } from "./ExportButton"
import { DeleteButton } from "./DeleteButton"
import { StandardTooltip } from "../ui/standard-tooltip"
import { useAppTranslation } from "@/i18n/TranslationContext"
import { Split } from "lucide-react"

export interface TaskItemFooterProps {
	item: HistoryItem
	variant: "compact" | "full"
	isSelectionMode?: boolean
	isSubtask?: boolean
	onDelete?: (taskId: string) => void
}

const TaskItemFooter: React.FC<TaskItemFooterProps> = ({
	item,
	variant,
	isSelectionMode = false,
	isSubtask = false,
	onDelete,
}) => {
	const { t } = useAppTranslation()

	return (
		<div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-vscode-descriptionForeground">
			<div className="flex min-w-0 items-center gap-1.5 text-vscode-descriptionForeground/80">
				{/* Subtask tag */}
				{isSubtask && (
					<>
						<Split className="size-3 shrink-0" aria-hidden="true" />
						<span>{t("history:subtaskTag")}</span>
						<span aria-hidden="true">·</span>
					</>
				)}
				{/* Datetime with time-ago format */}
				<StandardTooltip content={new Date(item.ts).toLocaleString()}>
					<span className="truncate first-letter:uppercase">{formatTimeAgo(item.ts)}</span>
				</StandardTooltip>

				{/* Cost */}
				{!!item.totalCost && (
					<>
						<span aria-hidden="true">·</span>
						<span className="flex items-center font-mono" data-testid="cost-footer-compact">
							{"$" + item.totalCost.toFixed(2)}
						</span>
					</>
				)}
			</div>

			{/* Action Buttons */}
			{!isSelectionMode && (
				<div className="flex shrink-0 flex-row items-center gap-0 -mr-1 text-vscode-descriptionForeground opacity-75 transition-opacity group-hover:opacity-100">
					<CopyButton itemTask={item.task} />
					{variant === "full" && <ExportButton itemId={item.id} />}
					{onDelete && <DeleteButton itemId={item.id} onDelete={onDelete} />}
				</div>
			)}
		</div>
	)
}

export default TaskItemFooter
