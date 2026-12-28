/**
 * Kairo IDE primitive component: Bottom Sheet (Radix Dialog)
 * License: Apache-2.0
 */
import React from "react"
import * as Dialog from "@radix-ui/react-dialog"

import { cn } from "@src/lib/utils"

export interface SheetProps {
	open: boolean
	onOpenChange: (open: boolean) => void
	title: string
	children: React.ReactNode
	className?: string
	container?: HTMLElement | null
	onOpenAutoFocus?: (event: Event) => void
	onCloseAutoFocus?: (event: Event) => void
	"data-testid"?: string
}

export function Sheet({
	open,
	onOpenChange,
	title,
	children,
	className,
	container,
	onOpenAutoFocus,
	onCloseAutoFocus,
	"data-testid": testId,
}: SheetProps) {
	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal container={container ?? undefined}>
				<Dialog.Overlay className="k-sheet-overlay fixed inset-0 z-40 bg-black/40" />
				<Dialog.Content
					aria-describedby={undefined}
					data-testid={testId}
					onOpenAutoFocus={onOpenAutoFocus}
					onCloseAutoFocus={onCloseAutoFocus}
					className={cn(
						"k-sheet fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[82%] w-full max-w-[680px] overflow-y-auto rounded-t-[22px] bg-[var(--k-surface)] px-4 pt-3 pb-5 text-[var(--k-text)] focus:outline-none",
						className,
					)}>
					<div aria-hidden="true" className="mx-auto mb-3 h-1 w-9 rounded-full bg-[var(--k-fill)]" />
					<Dialog.Title className="m-0 mb-3 text-center text-[17px] font-semibold text-[var(--k-text)]">
						{title}
					</Dialog.Title>
					{children}
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	)
}
