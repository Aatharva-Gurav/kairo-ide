/**
 * Modified for Kairo IDE from Roo Code (https://github.com/RooCodeInc/Roo-Code)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 * License: Apache-2.0
 *
 * Modification note: Restyled Welcome screen with calm neutral Kairo palette,
 * rounded pill buttons, and zero navigation bar.
 */
import { useCallback, useState } from "react"
import { Trans } from "react-i18next"
import { ArrowLeft, Brain } from "lucide-react"

import { openRouterDefaultModelId, type ProviderSettings } from "@kairo-ai/types"

import { useExtensionState } from "@src/context/ExtensionStateContext"
import { validateApiConfiguration } from "@src/utils/validate"
import { vscode } from "@src/utils/vscode"
import { useAppTranslation } from "@src/i18n/TranslationContext"
import { Button } from "@src/components/ui"

import ApiOptions from "../settings/ApiOptions"
import { Tab, TabContent } from "../common/Tab"

import KairoHero from "./KairoHero"

const DEFAULT_WELCOME_API_CONFIGURATION: ProviderSettings = {
	apiProvider: "openrouter",
	openRouterModelId: openRouterDefaultModelId,
}

const getWelcomeApiConfiguration = (apiConfiguration?: ProviderSettings): ProviderSettings => {
	if (!apiConfiguration?.apiProvider) {
		return DEFAULT_WELCOME_API_CONFIGURATION
	}

	if (apiConfiguration.apiProvider === "anthropic" && !apiConfiguration.apiKey) {
		return DEFAULT_WELCOME_API_CONFIGURATION
	}

	return apiConfiguration
}

const WelcomeViewProvider = () => {
	const { apiConfiguration, currentApiConfigName, setApiConfiguration, uriScheme } = useExtensionState()
	const { t } = useAppTranslation()
	const [errorMessage, setErrorMessage] = useState<string | undefined>(undefined)
	const [showProviderSetup, setShowProviderSetup] = useState(false)
	const [welcomeApiConfiguration, setWelcomeApiConfiguration] = useState<ProviderSettings>()
	const effectiveApiConfiguration = welcomeApiConfiguration ?? getWelcomeApiConfiguration(apiConfiguration)

	const setApiConfigurationFieldForApiOptions = useCallback(
		<K extends keyof ProviderSettings>(field: K, value: ProviderSettings[K]) => {
			setWelcomeApiConfiguration((current) => ({
				...(current ?? effectiveApiConfiguration),
				[field]: value,
			}))
			setApiConfiguration({ [field]: value })
		},
		[effectiveApiConfiguration, setApiConfiguration],
	)

	const handleGetStarted = useCallback(() => {
		if (!showProviderSetup) {
			const initialApiConfiguration = getWelcomeApiConfiguration(apiConfiguration)
			setWelcomeApiConfiguration(initialApiConfiguration)

			setApiConfiguration(initialApiConfiguration)

			setShowProviderSetup(true)
			return
		}

		const error = validateApiConfiguration(effectiveApiConfiguration)

		if (error) {
			setErrorMessage(error)
			return
		}

		setErrorMessage(undefined)
		vscode.postMessage({
			type: "upsertApiConfiguration",
			text: currentApiConfigName,
			apiConfiguration: effectiveApiConfiguration,
		})
	}, [showProviderSetup, apiConfiguration, setApiConfiguration, effectiveApiConfiguration, currentApiConfigName])

	if (!showProviderSetup) {
		return (
			<Tab className="bg-[var(--k-bg)]">
				<TabContent className="relative flex flex-col gap-4 p-6 justify-center">
					<div className="mx-auto flex w-full max-w-[440px] flex-col items-center gap-4 text-center">
						<KairoHero />
						<h2 className="mt-0 mb-0 text-[20px] font-semibold text-[var(--k-text)]">
							{t("welcome:landing.greeting")}
						</h2>

						<div className="space-y-4 leading-relaxed">
							<p className="text-[15px] text-[var(--k-text-2)]">
								<Trans i18nKey="welcome:landing.introduction" />
							</p>
						</div>

						<div className="mt-2 flex flex-col w-full gap-2.5 items-center">
							<Button
								onClick={handleGetStarted}
								variant="primary"
								className="min-h-11 w-full rounded-full text-[15px] font-medium">
								{t("welcome:landing.getStarted")}
							</Button>
							<button
								type="button"
								onClick={() => vscode.postMessage({ type: "importSettings" })}
								className="min-h-9 cursor-pointer rounded-full bg-transparent border-0 px-3 text-[13px] font-medium text-[var(--k-text-2)] hover:text-[var(--k-text)] hover:underline">
								{t("welcome:importSettings")}
							</button>
						</div>
					</div>
				</TabContent>
			</Tab>
		)
	}

	return (
		<Tab className="bg-[var(--k-bg)]">
			<TabContent className="flex flex-col gap-4 p-6 justify-center">
				<div className="mx-auto flex w-full max-w-[520px] flex-col gap-4">
					<Brain size={28} strokeWidth={1.75} className="text-[var(--k-text)]" />
					<h2 className="mt-0 mb-0 text-[22px] font-semibold text-[var(--k-text)]">
						{t("welcome:providerSignup.heading")}
					</h2>

					<p className="text-[15px] text-[var(--k-text-2)]">
						<Trans i18nKey="welcome:providerSignup.chooseProvider" />
					</p>

					<div className="rounded-[16px] bg-[var(--k-surface)] p-4 mb-2">
						<ApiOptions
							fromWelcomeView
							apiConfiguration={effectiveApiConfiguration}
							uriScheme={uriScheme}
							setApiConfigurationField={setApiConfigurationFieldForApiOptions}
							errorMessage={errorMessage}
							setErrorMessage={setErrorMessage}
						/>
					</div>

					<div className="flex gap-2.5">
						<Button
							onClick={() => setShowProviderSetup(false)}
							variant="secondary"
							className="min-h-11 rounded-full border-0 bg-[var(--k-fill)] px-4 text-[15px]">
							<ArrowLeft size={16} strokeWidth={1.75} />
							{t("welcome:providerSignup.goBack")}
						</Button>
						<Button
							onClick={handleGetStarted}
							variant="primary"
							className="min-h-11 flex-1 rounded-full text-[15px] font-medium">
							{t("welcome:providerSignup.finish")} →
						</Button>
					</div>
				</div>
			</TabContent>
		</Tab>
	)
}

export default WelcomeViewProvider
