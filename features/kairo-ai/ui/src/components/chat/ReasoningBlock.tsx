import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useExtensionState } from "@src/context/ExtensionStateContext"

import MarkdownBlock from "../common/MarkdownBlock"
import { Lightbulb, ChevronUp } from "lucide-react"
import { cn } from "@/lib/utils"

interface ReasoningBlockProps {
	content: string
	ts: number
	isStreaming: boolean
	isLast: boolean
	metadata?: any
}

export const ReasoningBlock = ({ content, isStreaming, isLast }: ReasoningBlockProps) => {
	const { t } = useTranslation()
	const { reasoningBlockCollapsed } = useExtensionState()

	const [isCollapsed, setIsCollapsed] = useState(reasoningBlockCollapsed)

	const startTimeRef = useRef<number>(Date.now())
	const [elapsed, setElapsed] = useState<number>(0)
	const contentRef = useRef<HTMLDivElement>(null)

	useEffect(() => {
		setIsCollapsed(reasoningBlockCollapsed)
	}, [reasoningBlockCollapsed])

	useEffect(() => {
		if (isLast && isStreaming) {
			const tick = () => setElapsed(Date.now() - startTimeRef.current)
			tick()
			const id = setInterval(tick, 1000)
			return () => clearInterval(id)
		}
	}, [isLast, isStreaming])

	const seconds = Math.floor(elapsed / 1000)
	const secondsLabel = t("chat:reasoning.seconds", { count: seconds })

	const handleToggle = () => {
		setIsCollapsed(!isCollapsed)
	}

	return (
		<div className="group">
			<button
				type="button"
				aria-expanded={!isCollapsed}
				onClick={handleToggle}
				className="mb-1.5 flex w-full items-center justify-between gap-2 rounded-[6px] border-none bg-transparent py-1 pr-1.5 text-left cursor-pointer select-none transition-colors hover:bg-vscode-list-hoverBackground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vscode-focusBorder">
				<div className="flex min-w-0 items-center gap-2">
					<Lightbulb className="size-3.5 shrink-0 text-vscode-descriptionForeground" aria-hidden="true" />
					<span className="text-xs font-semibold text-vscode-foreground">{t("chat:reasoning.thinking")}</span>
					{elapsed > 0 && (
						<span className="text-[11px] font-mono text-vscode-descriptionForeground">{secondsLabel}</span>
					)}
				</div>
				<ChevronUp
					className={cn(
						"size-3.5 shrink-0 text-vscode-descriptionForeground opacity-70 transition-transform duration-150 group-hover:opacity-100",
						isCollapsed && "-rotate-180",
					)}
					aria-hidden="true"
				/>
			</button>
			{(content?.trim()?.length ?? 0) > 0 && !isCollapsed && (
				<div
					ref={contentRef}
					className="ml-2 border-l border-vscode-panel-border pl-3.5 pb-1 text-xs text-vscode-descriptionForeground break-words">
					<MarkdownBlock markdown={content} />
				</div>
			)}
		</div>
	)
}
