/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Centered large-title greeting with Kairo logo asset and
 * i18n copy matching the calm iOS-style Home layout.
 */
import { useAppTranslation } from "@src/i18n/TranslationContext"

const KairoHero = () => {
	const { t } = useAppTranslation()

	return (
		<div
			data-testid="kairo-hero"
			className="flex flex-col items-center gap-3 pt-4 pb-2 text-center">
			<img
				src="./kairo-logo.png"
				alt={t("common:kairo.appName")}
				width={48}
				height={48}
				draggable={false}
				className="size-12 shrink-0 rounded-[14px] object-contain shadow-sm select-none"
			/>
			<h1 className="m-0 text-[28px] font-semibold leading-tight tracking-tight text-[var(--k-text)] select-none">
				{t("common:kairo.home.greeting")}
			</h1>
			<p className="m-0 max-w-[420px] text-[13px] leading-relaxed text-[var(--k-text-2)]">
				{t("common:kairo.home.hintPrefix")}{" "}
				<kbd className="rounded-[8px] bg-[var(--k-fill)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--k-text)]">
					@
				</kbd>{" "}
				{t("common:kairo.home.hintMiddle")}{" "}
				<kbd className="rounded-[8px] bg-[var(--k-fill)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--k-text)]">
					/
				</kbd>
				.
			</p>
		</div>
	)
}

export default KairoHero
