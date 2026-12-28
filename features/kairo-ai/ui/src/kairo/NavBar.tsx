/**
 * Kairo IDE primitive component: NavBar and NavButton
 * License: Apache-2.0
 */
import React from "react"
import { ChevronLeft, type LucideIcon } from "lucide-react"

import { cn } from "@src/lib/utils"

export interface NavButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
	icon: LucideIcon
	label: string
}

export const NavButton = React.forwardRef<HTMLButtonElement, NavButtonProps>(
	({ icon: Icon, label, className, ...props }, ref) => (
		<button
			ref={ref}
			type="button"
			aria-label={label}
			title={label}
			{...props}
			className={cn(
				"inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--k-text)] transition-colors duration-200 hover:bg-[var(--k-fill)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-text-2)] disabled:cursor-not-allowed disabled:opacity-45",
				className,
			)}>
			<Icon size={20} strokeWidth={1.75} aria-hidden="true" />
		</button>
	),
)
NavButton.displayName = "NavButton"

export interface NavBarProps {
	title: string
	onBack?: () => void
	backLabel?: string
	backTestId?: string
	left?: React.ReactNode
	right?: React.ReactNode
	className?: string
}

export function NavBar({
	title,
	onBack,
	backLabel = "Back",
	backTestId,
	left,
	right,
	className,
}: NavBarProps) {
	return (
		<header
			data-testid="kairo-nav-bar"
			className={cn(
				"kairo-topbar grid h-12 shrink-0 grid-cols-[76px_1fr_76px] items-center bg-[var(--k-bg)] px-2 select-none",
				className,
			)}>
			<div className="flex items-center justify-start">
				{onBack ? (
					<NavButton icon={ChevronLeft} label={backLabel} data-testid={backTestId} onClick={onBack} />
				) : (
					left
				)}
			</div>
			<h1 className="m-0 truncate text-center text-[17px] font-semibold tracking-tight text-[var(--k-text)]">
				{title}
			</h1>
			<div className="flex items-center justify-end gap-0.5">{right}</div>
		</header>
	)
}
