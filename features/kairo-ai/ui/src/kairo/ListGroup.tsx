/**
 * Kairo IDE primitive component: Inset grouped list container & row
 * License: Apache-2.0
 */
import React from "react"
import { ChevronRight, type LucideIcon } from "lucide-react"

import { cn } from "@src/lib/utils"

export interface ListGroupProps {
	title?: string
	children: React.ReactNode
	className?: string
}

export function ListGroup({ title, children, className }: ListGroupProps) {
	return (
		<section className={cn("flex flex-col gap-1.5", className)}>
			{title && (
				<h2 className="m-0 px-3 text-[13px] font-medium text-[var(--k-text-2)]">{title}</h2>
			)}
			<div className="overflow-hidden rounded-[16px] bg-[var(--k-surface)] divide-y divide-[var(--k-line)]">
				{children}
			</div>
		</section>
	)
}

export interface ListRowProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
	icon?: LucideIcon
	label: string
	detail?: string
	showChevron?: boolean
	trailing?: React.ReactNode
	destructive?: boolean
}

export const ListRow = React.forwardRef<HTMLButtonElement, ListRowProps>(
	({ icon: Icon, label, detail, showChevron = false, trailing, destructive = false, className, ...props }, ref) => (
		<button
			ref={ref}
			type="button"
			{...props}
			className={cn(
				"flex min-h-11 w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-3.5 py-2.5 text-left text-[15px] transition-colors duration-200 hover:bg-[var(--k-fill)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--k-text-2)] disabled:cursor-not-allowed disabled:opacity-45",
				destructive ? "text-[var(--k-danger)]" : "text-[var(--k-text)]",
				className,
			)}>
			{Icon && (
				<Icon
					size={18}
					strokeWidth={1.75}
					aria-hidden="true"
					className={cn("shrink-0", destructive ? "text-[var(--k-danger)]" : "text-[var(--k-text-2)]")}
				/>
			)}
			<span className="min-w-0 flex-1 truncate font-normal">{label}</span>
			{detail && <span className="shrink-0 truncate text-[13px] text-[var(--k-text-2)]">{detail}</span>}
			{trailing}
			{showChevron && (
				<ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-[var(--k-text-2)]" />
			)}
		</button>
	),
)
ListRow.displayName = "ListRow"
