/**
 * Kairo IDE primitive component: ToolRow
 * Presentation only — caller owns expand state.
 * License: Apache-2.0
 */
import React from "react"
import { ChevronDown, type LucideIcon } from "lucide-react"

import { cn } from "@src/lib/utils"

export interface ToolRowProps {
	icon: LucideIcon
	label: string
	target?: string
	trailing?: React.ReactNode
	isExpanded: boolean
	onToggle: () => void
	children?: React.ReactNode
	className?: string
	"data-testid"?: string
}

export function ToolRow({
	icon: Icon,
	label,
	target,
	trailing,
	isExpanded,
	onToggle,
	children,
	className,
	"data-testid": testId,
}: ToolRowProps) {
	return (
		<div className={cn("flex flex-col", className)} data-testid={testId}>
			<button
				type="button"
				aria-expanded={isExpanded}
				onClick={onToggle}
				className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-[12px] border-0 bg-transparent px-2 py-1.5 text-left text-[13px] text-[var(--k-text)] transition-colors duration-200 hover:bg-[var(--k-fill)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-text-2)]">
				<Icon size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-[var(--k-text-2)]" />
				<span className="shrink-0 font-medium">{label}</span>
				{target && <span className="min-w-0 flex-1 truncate text-[var(--k-text-2)]">{target}</span>}
				{trailing && <span className="flex shrink-0 items-center">{trailing}</span>}
				<ChevronDown
					size={16}
					strokeWidth={1.75}
					aria-hidden="true"
					className={cn(
						"ml-auto shrink-0 text-[var(--k-text-2)] transition-transform duration-200",
						isExpanded && "rotate-180",
					)}
				/>
			</button>
			{isExpanded && children && <div className="mt-1 pl-6">{children}</div>}
		</div>
	)
}
