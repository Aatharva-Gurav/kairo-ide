import React from "react"

import { render, screen } from "@/utils/test-utils"

import Announcement from "../Announcement"

vi.mock("@src/utils/vscode", () => ({
	vscode: {
		postMessage: vi.fn(),
	},
}))

vi.mock("@kairo-shared/package", () => ({
	Package: {
		version: "0.1.0",
	},
}))

vi.mock("@vscode/webview-ui-toolkit/react", () => ({
	VSCodeLink: ({ children, href, onClick, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
		<a href={href} onClick={onClick} {...props}>
			{children}
		</a>
	),
}))

vi.mock("@src/i18n/TranslationContext", () => ({
	useAppTranslation: () => ({
		t: (key: string) => (key === "common:kairo.appName" ? "Kairo" : key),
	}),
}))

describe("Announcement", () => {
	it("renders the Kairo AI release notice", () => {
		render(<Announcement hideAnnouncement={vi.fn()} />)

		expect(screen.getByText("Kairo v0.1.0")).toBeInTheDocument()
		expect(screen.getByText(/Welcome to Kairo AI/)).toBeInTheDocument()
	})

	it("links to the Kairo IDE GitHub repository", () => {
		render(<Announcement hideAnnouncement={vi.fn()} />)

		expect(screen.getByRole("link", { name: "Visit Kairo IDE on GitHub" })).toHaveAttribute(
			"href",
			"https://github.com/Aatharva-Gurav/kairo-ide/issues",
		)
	})
})
