/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Restyled TaskItem as calm flat rounded-12 rows with
 * minimal borders and 15px/13px typography.
 */
import { memo } from "react"
import { ArrowRight, Folder } from "lucide-react"
import type { DisplayHistoryItem } from "./types"

import { vscode } from "@/utils/vscode"
import { cn } from "@/lib/utils"
import { Checkbox } from "@/components/ui/checkbox"

import TaskItemFooter from "./TaskItemFooter"
import { StandardTooltip } from "../ui"

interface TaskItemProps {
	item: DisplayHistoryItem
	variant: "compact" | "full"
	showWorkspace?: boolean
	hasSubtasks?: boolean
	isSelectionMode?: boolean
	isSelected?: boolean
	onToggleSelection?: (taskId: string, isSelected: boolean) => void
	onDelete?: (taskId: string) => void
	className?: string
}

const TaskItem = ({
	item,
	variant,
	showWorkspace = false,
	hasSubtasks = false,
	isSelectionMode = false,
	isSelected = false,
	onToggleSelection,
	onDelete,
	className,
}: TaskItemProps) => {
	const handleClick = () => {
		if (isSelectionMode && onToggleSelection) {
			onToggleSelection(item.id, !isSelected)
		} else {
			vscode.postMessage({ type: "showTaskWithId", text: item.id })
		}
	}

	const isCompact = variant === "compact"

	return (
		<div
			key={item.id}
			data-testid={`task-item-${item.id}`}
			className={cn(
				"cursor-pointer group relative overflow-hidden transition-colors duration-200",
				"text-[var(--k-text)] hover:bg-[var(--k-fill)]",
				isSelected
					? "bg-[var(--k-fill)] ring-1 ring-inset ring-[var(--k-text-2)]"
					: isCompact
						? "bg-transparent"
						: "bg-[var(--k-surface)]",
				hasSubtasks ? "rounded-t-[12px]" : "rounded-[12px]",
				className,
			)}
			onClick={handleClick}>
			<div className={(!isCompact && isSelectionMode ? "pl-3 pb-2.5" : "pl-3.5") + " flex gap-2.5 px-3 pt-2.5 pb-1.5"}>
				{/* Selection checkbox - only in full variant */}
				{!isCompact && isSelectionMode && (
					<div
						className="task-checkbox mt-0.5"
						onClick={(e) => {
							e.stopPropagation()
						}}>
						<Checkbox
							checked={isSelected}
							onCheckedChange={(checked: boolean) => onToggleSelection?.(item.id, checked === true)}
							variant="description"
						/>
					</div>
				)}

				<div className="flex-1 min-w-0">
					<div className="flex items-start gap-2">
						{item.highlight ? (
							<div
								className={cn(
									"flex-1 min-w-0 overflow-hidden whitespace-pre-wrap text-ellipsis line-clamp-3 leading-snug",
									isCompact ? "text-xs font-medium" : "text-[13px] font-medium",
									!isCompact && isSelectionMode ? "mb-1" : "",
								)}
								data-testid="task-content"
								dangerouslySetInnerHTML={{ __html: item.highlight }}
							/>
						) : (
							<div
								className={cn(
									"flex-1 min-w-0 overflow-hidden whitespace-pre-wrap text-ellipsis line-clamp-3 leading-snug",
									isCompact ? "text-xs font-medium" : "text-[13px] font-medium",
									!isCompact && isSelectionMode ? "mb-1" : "",
								)}
								data-testid="task-content">
								<StandardTooltip content={item.task}>
									<span>{item.task}</span>
								</StandardTooltip>
							</div>
						)}
						<ArrowRight
							aria-hidden="true"
							className="mt-0.5 size-3.5 shrink-0 text-vscode-descriptionForeground opacity-55 transition-opacity group-hover:opacity-100"
						/>
					</div>

					{showWorkspace && item.workspace && (
						<div className="mt-1 flex items-center gap-1 truncate font-mono text-[11px] text-vscode-descriptionForeground">
							<Folder className="size-3 shrink-0" aria-hidden="true" />
							<span className="truncate">{item.workspace}</span>
						</div>
					)}

					<TaskItemFooter
						item={item}
						variant={variant}
						isSelectionMode={isSelectionMode}
						isSubtask={item.isSubtask}
						onDelete={onDelete}
					/>
				</div>
			</div>
		</div>
	)
}

export default memo(TaskItem)
