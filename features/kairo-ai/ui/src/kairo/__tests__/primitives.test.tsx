import React, { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { FileText, Menu, Settings } from "lucide-react"

import { NavBar, NavButton, Sheet, ToolRow, ListGroup, ListRow } from "../index"

describe("Kairo UI primitives", () => {
	it("renders NavBar with centered title and back button callback", () => {
		const onBack = vi.fn()
		render(<NavBar title="Tasks" onBack={onBack} backLabel="Go back" />)
		expect(screen.getByRole("heading", { name: "Tasks" })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Go back" }))
		expect(onBack).toHaveBeenCalledTimes(1)
	})

	it("renders NavButton with accessible label", () => {
		const onClick = vi.fn()
		render(<NavButton icon={Menu} label="Open menu" onClick={onClick} />)
		const btn = screen.getByRole("button", { name: "Open menu" })
		expect(btn).toBeInTheDocument()
		fireEvent.click(btn)
		expect(onClick).toHaveBeenCalledTimes(1)
	})

	it("opens and closes Sheet with Escape", () => {
		const Harness = () => {
			const [open, setOpen] = useState(false)
			return (
				<div>
					<button type="button" onClick={() => setOpen(true)}>
						Trigger
					</button>
					<Sheet open={open} onOpenChange={setOpen} title="More">
						<p>Sheet content</p>
					</Sheet>
				</div>
			)
		}

		render(<Harness />)
		const trigger = screen.getByRole("button", { name: "Trigger" })
		trigger.focus()
		fireEvent.click(trigger)
		expect(screen.getByRole("dialog", { name: "More" })).toBeInTheDocument()
		expect(screen.getByText("Sheet content")).toBeInTheDocument()

		fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
		expect(screen.queryByRole("dialog", { name: "More" })).not.toBeInTheDocument()
	})

	it("renders ToolRow respecting caller-owned isExpanded state", () => {
		const onToggle = vi.fn()
		const { rerender } = render(
			<ToolRow icon={FileText} label="Read" target="src/App.tsx" isExpanded={false} onToggle={onToggle}>
				<div>Expanded body</div>
			</ToolRow>,
		)

		const toggle = screen.getByRole("button")
		expect(toggle).toHaveAttribute("aria-expanded", "false")
		expect(screen.queryByText("Expanded body")).not.toBeInTheDocument()

		fireEvent.click(toggle)
		expect(onToggle).toHaveBeenCalledTimes(1)

		rerender(
			<ToolRow icon={FileText} label="Read" target="src/App.tsx" isExpanded={true} onToggle={onToggle}>
				<div>Expanded body</div>
			</ToolRow>,
		)
		expect(toggle).toHaveAttribute("aria-expanded", "true")
		expect(screen.getByText("Expanded body")).toBeInTheDocument()
	})

	it("renders ListGroup and ListRow", () => {
		const onClick = vi.fn()
		render(
			<ListGroup title="Agent">
				<ListRow icon={Settings} label="Modes" detail="Code" showChevron onClick={onClick} />
			</ListGroup>,
		)
		expect(screen.getByText("Agent")).toBeInTheDocument()
		const row = screen.getByRole("button", { name: /Modes/ })
		fireEvent.click(row)
		expect(onClick).toHaveBeenCalledTimes(1)
	})
})
