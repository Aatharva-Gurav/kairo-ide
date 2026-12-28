/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Replaced upstream Roo shutdown announcement with a
 * Kairo AI release notice dialog while preserving the dismissal flow.
 */
import { memo, useState } from "react"
import { VSCodeLink } from "@vscode/webview-ui-toolkit/react"

import { Package } from "@kairo-shared/package"
import { useAppTranslation } from "@src/i18n/TranslationContext"
import { vscode } from "@src/utils/vscode"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@src/components/ui"

interface AnnouncementProps {
	hideAnnouncement: () => void
}

const Announcement = ({ hideAnnouncement }: AnnouncementProps) => {
	const { t } = useAppTranslation()
	const [open, setOpen] = useState(true)

	return (
		<Dialog
			open={open}
			onOpenChange={(nextOpen) => {
				setOpen(nextOpen)
				if (!nextOpen) {
					hideAnnouncement()
				}
			}}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t("common:kairo.appName")} v{Package.version}</DialogTitle>
				</DialogHeader>
				<div className="text-sm leading-relaxed text-vscode-descriptionForeground">
					<p className="mt-0">
						Welcome to Kairo AI. Configure your preferred model provider in Settings to start chatting,
						editing files, and running workspace tasks.
					</p>
					<p className="mb-0">
						Need help or want to report an issue?{" "}
						<VSCodeLink
							href="https://github.com/Aatharva-Gurav/kairo-ide/issues"
							onClick={(e) => {
								e.preventDefault()
								vscode.postMessage({
									type: "openExternal",
									url: "https://github.com/Aatharva-Gurav/kairo-ide/issues",
								})
							}}>
							Visit Kairo IDE on GitHub
						</VSCodeLink>
						.
					</p>
				</div>
			</DialogContent>
		</Dialog>
	)
}

export default memo(Announcement)
