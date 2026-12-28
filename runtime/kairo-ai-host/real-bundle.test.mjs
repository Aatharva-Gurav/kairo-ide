import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { KairoRooExtensionHost, resolveExtensionBundlePath } from "./extension-host.mjs";

const bundle = resolveExtensionBundlePath();

describe("real upstream Roo extension bundle", () => {
	// Upstream Roo starts a background model-cache refresh interval on activation.
	after(() => {
		setTimeout(() => process.exit(0), 50).unref();
	});

	it(
		"loads, activates real ClineProvider, emits state on webviewDidLaunch, and disposes cleanly",
		{ skip: !bundle.exists && `Real bundle not built yet at ${bundle.path}` },
		async () => {
			const forwarded = [];
			const host = new KairoRooExtensionHost({
				sessionId: "real-bundle-smoke",
				workspacePath: process.cwd(),
				requestSecret: async (op) => {
					if (op === "get") return { ok: true, value: null };
					return { ok: true };
				},
				onExtensionMessage: (msg) => forwarded.push(msg),
				onDiagnostic: () => {},
			});

			try {
				await host.activate(bundle.path);
				assert.equal(host.isAgentHostReady, true);
				assert.equal(host.isAgentExecutionReady, true);
				assert.equal(host.isProviderReady, false);

				host.sendToExtension({ type: "webviewDidLaunch" });
				const deadline = Date.now() + 10_000;
				let stateMsg = null;
				while (Date.now() < deadline) {
					stateMsg = forwarded.find((m) => m?.type === "state" && m?.state);
					if (stateMsg) break;
					await new Promise((r) => setTimeout(r, 100));
				}
				assert.ok(stateMsg, "Expected real ClineProvider to emit a 'state' ExtensionMessage");
				assert.ok(Object.keys(stateMsg.state).length >= 20, "Expected rich real Roo state object");
			} finally {
				await host.dispose();
			}
			assert.equal(host.isAgentHostReady, false);
		},
	);
});
