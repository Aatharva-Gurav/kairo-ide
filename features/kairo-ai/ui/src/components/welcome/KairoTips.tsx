import { VSCodeLink } from "@vscode/webview-ui-toolkit/react"
import { useTranslation } from "react-i18next"
import { Trans } from "react-i18next"

import { buildDocLink } from "@src/utils/docLinks"
import { ReplaceAll, Users } from "lucide-react"

const tips = [
	{
		icon: <Users className="size-4 shrink-0 mt-0.5" />,
		href: buildDocLink("basic-usage/using-modes", "tips"),
		titleKey: "kairoTips.customizableModes.title",
		descriptionKey: "kairoTips.customizableModes.description",
	},
	{
		icon: <ReplaceAll className="size-4 shrink-0 mt-0.5" />,
		href: buildDocLink("getting-started/connecting-api-provider", "tips"),
		titleKey: "kairoTips.modelAgnostic.title",
		descriptionKey: "kairoTips.modelAgnostic.description",
	},
]

const KairoTips = () => {
	const { t } = useTranslation("chat")

	return (
		<div className="flex flex-col gap-2.5 rounded-[10px] border border-vscode-panel-border bg-vscode-editor-background/60 p-3 text-xs text-vscode-descriptionForeground">
			<p className="m-0 leading-relaxed text-vscode-foreground/85">
				<Trans i18nKey="chat:about" />
			</p>
			<div className="flex flex-col gap-2">
				{tips.map((tip) => (
					<div key={tip.titleKey} className="flex items-start gap-2 leading-relaxed">
						<span className="mt-0.5 text-vscode-descriptionForeground">{tip.icon}</span>
						<span className="min-w-0">
							<VSCodeLink
								className="font-medium text-vscode-textLink-foreground hover:underline"
								href={tip.href}>
								{t(tip.titleKey)}
							</VSCodeLink>
							: {t(tip.descriptionKey)}
						</span>
					</div>
				))}
			</div>
			<p className="m-0 pt-0.5 text-[11px] leading-relaxed text-vscode-descriptionForeground">
				<Trans
					i18nKey="chat:docs"
					components={{
						DocsLink: (
							<VSCodeLink
								className="text-vscode-textLink-foreground hover:underline"
								href={buildDocLink("", "welcome")}
							/>
						),
					}}
				/>
			</p>
		</div>
	)
}

export default KairoTips
