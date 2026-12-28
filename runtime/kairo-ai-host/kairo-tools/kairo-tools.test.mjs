import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createKairoToolAdapter } from "./index.mjs";

function makeAdapter({ sessionId = "sess-1", generation = 3, impl } = {}) {
	const calls = [];
	const adapter = createKairoToolAdapter({
		getSessionId: () => sessionId,
		getWorkspaceGeneration: () => generation,
		requestTool: async (tool, args, meta) => {
			calls.push({ tool, args, meta });
			if (impl) return impl(tool, args, meta);
			return { ok: true, result: { tool, args } };
		},
	});
	return { adapter, calls };
}

describe("kairo-tools adapter", () => {
	it("validates filesystem schemas and blocks path traversal", async () => {
		const { adapter, calls } = makeAdapter();

		const readRes = await adapter.fs.readFile("src/app.ts");
		assert.equal(readRes.tool, "fs.read_file");
		assert.equal(calls.length, 1);

		await adapter.fs.writeFile("src/app.ts", "export const x = 1;");
		assert.equal(calls[1].tool, "fs.write_file");

		await adapter.fs.copy("src/app.ts", "src/app.copy.ts", { overwrite: true });
		assert.equal(calls[2].tool, "fs.copy");
		assert.equal(calls[2].args.overwrite, true);

		await assert.rejects(() => adapter.fs.copy("src/app.ts", "../escape.ts"), (e) => e.code === "PATH_TRAVERSAL");
		await assert.rejects(() => adapter.fs.readFile("../secret.env"), (e) => e.code === "PATH_TRAVERSAL");
		await assert.rejects(() => adapter.fs.readFile("   "), (e) => e.code === "INVALID_TOOL_ARGS");
		await assert.rejects(() => adapter.fs.writeFile("a.ts", 123), (e) => e.code === "INVALID_TOOL_ARGS");
	});

	it("enforces APPROVAL_REQUIRED for fs.delete, terminal.create, and terminal.write", async () => {
		const { adapter, calls } = makeAdapter();

		await assert.rejects(() => adapter.fs.delete("temp.txt", false), (e) => e.code === "APPROVAL_REQUIRED");
		await assert.rejects(() => adapter.terminal.create({}), (e) => e.code === "APPROVAL_REQUIRED");
		await assert.rejects(() => adapter.terminal.write("t1", "echo hi\n"), (e) => e.code === "APPROVAL_REQUIRED");
		assert.equal(calls.length, 0);

		await adapter.fs.delete("temp.txt", false, { approved: true });
		await adapter.terminal.create({ cwd: "src" }, { approved: true });
		await adapter.terminal.write("t1", "echo hi\n", { approved: true });
		assert.equal(calls.length, 3);
	});

	it("rejects stale sessionId, stale workspaceGeneration, and unknown tools", async () => {
		const { adapter } = makeAdapter({ sessionId: "sess-new", generation: 5 });

		await assert.rejects(
			() => adapter.fs.readFile("a.ts", { sessionId: "sess-old" }),
			(e) => e.code === "STALE_SESSION",
		);
		await assert.rejects(
			() => adapter.fs.readFile("a.ts", { workspaceGeneration: 2 }),
			(e) => e.code === "STALE_WORKSPACE",
		);
		await assert.rejects(
			() => adapter.invokeTool("arbitrary.exec", {}),
			(e) => e.code === "UNSUPPORTED_TOOL",
		);
	});

	it("validates editor and terminal tool errors and propagates Rust failures", async () => {
		const { adapter } = makeAdapter({
			impl: async (tool) => {
				if (tool === "fs.read_file") {
					return { ok: false, error: { code: "SENSITIVE_PATH", message: "Blocked .env" } };
				}
				return { ok: true, result: { ok: true } };
			},
		});

		await assert.rejects(() => adapter.fs.readFile(".env"), (e) => e.code === "SENSITIVE_PATH");
		await assert.rejects(
			() => adapter.terminal.write("t1", "a".repeat(70_000), { approved: true }),
			(e) => e.code === "INVALID_TOOL_ARGS",
		);
		await adapter.editor.getActive();
		await adapter.editor.updateContent("src/index.ts", "hello");
		await adapter.editor.saveDocument("src/index.ts");

		// terminal.read_output is read-category (no approval required) and clamps maxBytes.
		const outRes = await adapter.terminal.readOutput("t1", 999_999);
		assert.equal(outRes.ok, true);
		await assert.rejects(() => adapter.terminal.readOutput("   "), (e) => e.code === "INVALID_TOOL_ARGS");

		// env.open_external allows http/https/mailto and rejects dangerous schemes / control chars.
		await adapter.env.openExternal("https://example.com");
		await adapter.env.openExternal("mailto:dev@example.com");
		await assert.rejects(() => adapter.env.openExternal("javascript:alert(1)"), (e) => e.code === "UNSUPPORTED_URL_SCHEME");
		await assert.rejects(() => adapter.env.openExternal("file:///etc/passwd"), (e) => e.code === "UNSUPPORTED_URL_SCHEME");
		await assert.rejects(() => adapter.env.openExternal("https://evil.com\nfoo"), (e) => e.code === "INVALID_URL");

		// env.clipboard & ui validation
		await adapter.env.clipboardWrite("hello");
		await assert.rejects(() => adapter.env.clipboardWrite(123), (e) => e.code === "INVALID_TOOL_ARGS");
		await adapter.ui.showMessage({ level: "warning", message: "Heads up", items: ["OK"] });
		await adapter.ui.showInputBox({ prompt: "Name" });
		await adapter.ui.showQuickPick({ items: [{ label: "A" }] });
	});
});
