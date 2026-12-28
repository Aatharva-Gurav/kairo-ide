/**
 * Minimal ambient type declaration for `@anthropic-ai/sdk` types referenced by
 * `shared/tools.ts` (never executed in the isolated React 18 browser bundle).
 */
declare module "@anthropic-ai/sdk" {
	export namespace Anthropic {
		export interface TextBlockParam {
			type: "text"
			text: string
		}
		export interface ImageBlockParam {
			type: "image"
			source: {
				type: "base64"
				media_type: string
				data: string
			}
		}
	}
}
