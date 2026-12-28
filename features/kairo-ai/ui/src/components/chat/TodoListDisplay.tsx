import { cn } from "@/lib/utils"
import { t } from "i18next"
import { ArrowRight, CheckCircle2, ChevronDown, Circle, ListChecks } from "lucide-react"
import { useState, useRef, useMemo, useEffect } from "react"

type TodoStatus = "completed" | "in_progress" | "pending"

function getTodoIcon(status: TodoStatus | null) {
	switch (status) {
		case "completed":
			return <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-vscode-testing-iconPassed" aria-hidden="true" />
		case "in_progress":
			return <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-vscode-editorWarning-foreground" aria-hidden="true" />
		default:
			return <Circle className="mt-0.5 size-3.5 shrink-0 text-vscode-descriptionForeground" aria-hidden="true" />
	}
}

export function TodoListDisplay({ todos }: { todos: any[] }) {
	const [isCollapsed, setIsCollapsed] = useState(true)
	const ulRef = useRef<HTMLUListElement>(null)
	const itemRefs = useRef<(HTMLLIElement | null)[]>([])
	const scrollIndex = useMemo(() => {
		const inProgressIdx = todos.findIndex((todo: any) => todo.status === "in_progress")
		if (inProgressIdx !== -1) return inProgressIdx
		return todos.findIndex((todo: any) => todo.status !== "completed")
	}, [todos])

	// Find the most important todo to display when collapsed
	const mostImportantTodo = useMemo(() => {
		const inProgress = todos.find((todo: any) => todo.status === "in_progress")
		if (inProgress) return inProgress
		return todos.find((todo: any) => todo.status !== "completed")
	}, [todos])
	useEffect(() => {
		if (isCollapsed) return
		if (!ulRef.current) return
		if (scrollIndex === -1) return
		const target = itemRefs.current[scrollIndex]
		if (target && ulRef.current) {
			const ul = ulRef.current
			const targetTop = target.offsetTop - ul.offsetTop
			const targetHeight = target.offsetHeight
			const ulHeight = ul.clientHeight
			const scrollTo = targetTop - (ulHeight / 2 - targetHeight / 2)
			ul.scrollTop = scrollTo
		}
	}, [todos, isCollapsed, scrollIndex])
	if (!Array.isArray(todos) || todos.length === 0) return null

	const totalCount = todos.length
	const completedCount = todos.filter((todo: any) => todo.status === "completed").length

	const allCompleted = completedCount === totalCount && totalCount > 0

	return (
		<div data-todo-list className="-mx-3 mt-1 border-t border-vscode-panel-border/70 overflow-hidden">
			<button
				type="button"
				aria-expanded={!isCollapsed}
				onClick={() => setIsCollapsed((v) => !v)}
				className={cn(
					"flex w-full items-center gap-2 border-none bg-transparent px-3 pt-2 pb-1 text-left text-xs cursor-pointer select-none transition-colors",
					"hover:bg-vscode-list-hoverBackground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vscode-focusBorder",
					mostImportantTodo?.status === "in_progress" && isCollapsed
						? "text-vscode-editorWarning-foreground"
						: allCompleted
							? "text-vscode-testing-iconPassed"
							: "text-vscode-foreground",
				)}>
				<ListChecks className="size-3.5 shrink-0 opacity-85" aria-hidden="true" />
				<span className="flex-1 min-w-0 truncate font-medium">
					{isCollapsed
						? allCompleted
							? t("chat:todo.complete", { total: completedCount })
							: mostImportantTodo?.content // show current todo while not done
						: t("chat:todo.partial", { completed: completedCount, total: totalCount })}
				</span>
				{isCollapsed && completedCount < totalCount && (
					<span className="shrink-0 rounded bg-vscode-sideBarSectionHeader-background px-1.5 py-0.5 font-mono text-[11px] text-vscode-descriptionForeground">
						{completedCount}/{totalCount}
					</span>
				)}
				<ChevronDown
					className={cn(
						"size-3.5 shrink-0 text-vscode-descriptionForeground transition-transform duration-150",
						!isCollapsed && "rotate-180",
					)}
					aria-hidden="true"
				/>
			</button>
			{/* Inline expanded list */}
			{!isCollapsed && (
				<ul
					ref={ulRef}
					className="m-0 list-none max-h-[260px] overflow-y-auto px-3 pt-1.5 pb-1.5 cursor-default text-xs">
					{todos.map((todo: any, idx: number) => {
						const icon = getTodoIcon(todo.status as TodoStatus)
						return (
							<li
								key={todo.id || todo.content}
								ref={(el) => (itemRefs.current[idx] = el)}
								className={cn(
									"flex flex-row items-start gap-2 min-h-[20px] leading-relaxed mb-1.5 last:mb-0",
									todo.status === "completed" && "text-vscode-descriptionForeground line-through decoration-vscode-descriptionForeground/40",
									todo.status === "in_progress" && "font-medium text-vscode-editorWarning-foreground",
									todo.status !== "in_progress" && todo.status !== "completed" && "text-vscode-foreground/75",
								)}>
								{icon}
								<span className="min-w-0 break-words">{todo.content}</span>
							</li>
						)
					})}
				</ul>
			)}
		</div>
	)
}
