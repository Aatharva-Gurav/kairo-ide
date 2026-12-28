import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { KairoRooExtensionHost, evaluateProviderConfiguration } from "./extension-host.mjs";
import { BridgeSecretStorage } from "./vscode-shim/secret-storage.mjs";
import { createKairoVSCodeShim } from "./vscode-shim/index.mjs";

describe("KairoRooExtensionHost & vscode-shim", () => {
	it("fails truthfully with MISSING_EXTENSION_BUNDLE when bundle is absent", async () => {
		const host = new KairoRooExtensionHost({
			sessionId: "sess-missing",
			requestSecret: async () => ({ ok: true, value: undefined }),
		});

		await assert.rejects(
			() => host.activate(path.join(os.tmpdir(), "nonexistent-roo-ext-bundle.js")),
			(err) => err.code === "MISSING_EXTENSION_BUNDLE",
		);
		assert.equal(host.isAgentHostReady, false);
		assert.equal(host.isAgentExecutionReady, false);
		assert.equal(host.isProviderReady, false);
		await host.dispose();
	});

	it("activates a bundle via vscode-shim, routes messages, tracks providerReady, and disposes cleanly", async () => {
		const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-ai-ext-test-"));
		const bundlePath = path.join(tmpDir, "extension.js");
		fs.writeFileSync(
			bundlePath,
			`
			const vscode = require("vscode");
			let received = [];
			module.exports = {
				async activate(context) {
					await context.secrets.store("testKey", "secret-val");
					const got = await context.secrets.get("testKey");
					if (got !== "secret-val") throw new Error("secret mismatch");
					vscode.window.registerWebviewViewProvider("roo-cline.SidebarProvider", {
						async resolveWebviewView(view) {
							view.webview.onDidReceiveMessage((msg) => {
								received.push(msg);
								if (msg.type === "pingTest") {
									view.webview.postMessage({ type: "state", state: { apiConfiguration: { apiProvider: "ollama" } } });
								}
								if (msg.type === "cancelTask") {
									view.webview.postMessage({ type: "action", action: "cancelled" });
								}
							});
						}
					});
				},
				async deactivate() {}
			};
			`,
			"utf8",
		);

		const secrets = new Map();
		const forwarded = [];
		const host = new KairoRooExtensionHost({
			sessionId: "sess-test-1",
			workspacePath: tmpDir,
			storageDir: path.join(tmpDir, "storage"),
			requestSecret: async (op, key, value) => {
				if (op === "store") {
					secrets.set(key, value);
					return { ok: true };
				}
				if (op === "get") {
					return { ok: true, value: secrets.get(key) ?? null };
				}
				if (op === "delete") {
					secrets.delete(key);
					return { ok: true };
				}
				return { ok: false, error: "bad op" };
			},
			onExtensionMessage: (msg, sid) => forwarded.push({ msg, sid }),
		});

		try {
			await host.activate(bundlePath);
			assert.equal(host.isAgentHostReady, true);
			assert.equal(host.isAgentExecutionReady, true);
			assert.equal(host.isProviderConfigured, false);
			assert.equal(host.isProviderReady, false);

			host.sendToExtension({ type: "pingTest" });
			assert.equal(forwarded.length, 1);
			assert.equal(forwarded[0].sid, "sess-test-1");
			// Configuration presence must NOT be conflated with live verified connectivity.
			assert.equal(host.isProviderConfigured, true);
			assert.equal(host.isProviderReady, false);

			host.sendToExtension({ type: "cancelTask" });
			assert.equal(forwarded.length, 2);
			assert.equal(forwarded[1].msg.action, "cancelled");
		} finally {
			await host.dispose();
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
		assert.equal(host.isAgentHostReady, false);
		assert.equal(host.isAgentExecutionReady, false);
	});

	it("BridgeSecretStorage validates keys, emits changes, and propagates failures", async () => {
		const map = new Map();
		const events = [];
		const store = new BridgeSecretStorage(async (op, key, value) => {
			if (op === "store") {
				map.set(key, value);
				return { ok: true };
			}
			if (op === "get") {
				return { ok: true, value: map.get(key) ?? null };
			}
			if (op === "delete") {
				map.delete(key);
				return { ok: true };
			}
			return { ok: false, error: "UNAVAILABLE" };
		});

		store.onDidChange((e) => events.push(e.key));
		await store.store("k1", "v1");
		assert.equal(await store.get("k1"), "v1");
		await store.delete("k1");
		assert.equal(await store.get("k1"), undefined);
		assert.deepEqual(events, ["k1", "k1"]);

		await assert.rejects(() => store.store("", "v"), /INVALID_SECRET_KEY/);

		const failing = new BridgeSecretStorage(async () => ({ ok: false, error: "DENIED" }));
		await assert.rejects(() => failing.get("k1"), /DENIED/);
		assert.equal(failing.isAvailable, false);
	});

	it("throws UNSUPPORTED_API for unimplemented VS Code APIs", async () => {
		const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-shim-test-"));
		const shim = createKairoVSCodeShim({
			extensionPath: tmpDir,
			workspacePath: tmpDir,
			storageDir: tmpDir,
			requestSecret: async () => ({ ok: true, value: null }),
		});
		try {
			await assert.rejects(() => shim.env.clipboard.readText(), (e) => e.code === "UNSUPPORTED_API");
			await assert.rejects(() => shim.commands.executeCommand("unknown.cmd"), (e) => e.code === "UNSUPPORTED_API");
		} finally {
			shim.__kairoDispose();
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("delegates vscode.workspace.fs and workspace.applyEdit through kairoTools.fs", async () => {
		const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-shim-fs-test-"));
		const calls = [];
		const files = new Map();
		const dirs = new Set([path.join(tmpDir, "existing-dir")]);

		const kairoTools = {
			fs: {
				readFile: async (p) => {
					calls.push(["readFile", p]);
					return { content: files.get(p) ?? "" };
				},
				writeFile: async (p, content) => {
					calls.push(["writeFile", p, content]);
					files.set(p, content);
					return { written: true, path: p };
				},
				createDirectory: async (p) => {
					calls.push(["createDirectory", p]);
					if (dirs.has(p) || files.has(p)) {
						const err = new Error("Already exists");
						err.code = "ALREADY_EXISTS";
						throw err;
					}
					dirs.add(p);
					return { created: true, path: p };
				},
				delete: async (p, isDir, meta) => {
					calls.push(["delete", p, isDir, meta]);
					files.delete(p);
					dirs.delete(p);
					return { deleted: true, path: p };
				},
				rename: async (oldPath, newPath) => {
					calls.push(["rename", oldPath, newPath]);
					files.set(newPath, files.get(oldPath) ?? "");
					files.delete(oldPath);
					return { renamed: true, path: newPath };
				},
				copy: async (srcPath, destPath, options) => {
					calls.push(["copy", srcPath, destPath, options]);
					if (!options?.overwrite && files.has(destPath)) {
						const err = new Error("Destination exists");
						err.code = "ALREADY_EXISTS";
						throw err;
					}
					files.set(destPath, files.get(srcPath) ?? "");
					return { copied: true, path: destPath };
				},
				readDirectory: async (p) => {
					calls.push(["readDirectory", p]);
					return [
						{ name: "src", isDirectory: true },
						{ name: "index.ts", isDirectory: false },
					];
				},
				metadata: async (p) => {
					calls.push(["metadata", p]);
					return {
						isDirectory: dirs.has(p),
						size: (files.get(p) ?? "").length,
						modifiedAt: 123,
					};
				},
			},
		};

		const shim = createKairoVSCodeShim({
			extensionPath: tmpDir,
			workspacePath: tmpDir,
			storageDir: tmpDir,
			requestSecret: async () => ({ ok: true, value: null }),
			kairoTools,
		});

		try {
			const fileUri = shim.Uri.file(path.join(tmpDir, "a", "hello.txt"));
			const renamedUri = shim.Uri.file(path.join(tmpDir, "a", "world.txt"));
			const newDirUri = shim.Uri.file(path.join(tmpDir, "new-dir"));
			const existingDirUri = shim.Uri.file(path.join(tmpDir, "existing-dir"));

			await shim.workspace.fs.createDirectory(newDirUri);
			assert.equal(dirs.has(newDirUri.fsPath), true);

			// Existing directory is idempotent (VS Code semantics)
			await shim.workspace.fs.createDirectory(existingDirUri);

			// Existing file still throws ALREADY_EXISTS
			await shim.workspace.fs.writeFile(fileUri, Buffer.from("line0\nline1\nline2", "utf8"));
			await assert.rejects(
				() => shim.workspace.fs.createDirectory(fileUri),
				(e) => e.code === "ALREADY_EXISTS",
			);

			const readBuf = await shim.workspace.fs.readFile(fileUri);
			assert.equal(Buffer.from(readBuf).toString("utf8"), "line0\nline1\nline2");

			// workspace.applyEdit routes bottom-to-top edits through workspace.fs -> kairoTools.fs
			const edit = new shim.WorkspaceEdit();
			edit.replace(fileUri, new shim.Range(0, 0, 0, 5), "ZERO");
			edit.replace(fileUri, new shim.Range(2, 0, 2, 5), "TWO");
			const applied = await shim.workspace.applyEdit(edit);
			assert.equal(applied, true);
			assert.equal(files.get(fileUri.fsPath), "ZERO\nline1\nTWO");

			const entries = await shim.workspace.fs.readDirectory(shim.Uri.file(tmpDir));
			assert.deepEqual(entries, [
				["src", 2],
				["index.ts", 1],
			]);

			const st = await shim.workspace.fs.stat(fileUri);
			assert.equal(st.type, 1);
			assert.equal(st.size, "ZERO\nline1\nTWO".length);

			await shim.workspace.fs.rename(fileUri, renamedUri);
			assert.equal(files.has(renamedUri.fsPath), true);

			await shim.workspace.fs.copy(renamedUri, fileUri, { overwrite: true });
			assert.equal(files.get(fileUri.fsPath), "ZERO\nline1\nTWO");
			const copyCall = calls.find((c) => c[0] === "copy");
			assert.deepEqual(copyCall, ["copy", renamedUri.fsPath, fileUri.fsPath, { overwrite: true }]);

			await shim.workspace.fs.delete(renamedUri, { recursive: false, approved: true });
			const deleteCall = calls.find((c) => c[0] === "delete");
			assert.deepEqual(deleteCall, ["delete", renamedUri.fsPath, false, { approved: true }]);
		} finally {
			shim.__kairoDispose();
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("persists globalState, isolates workspaceState per workspace hash, and updates live workspace.name", async () => {
		const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-shim-persist-"));
		const wsA = path.join(storageDir, "project-alpha");
		const wsB = path.join(storageDir, "project-beta");
		fs.mkdirSync(wsA, { recursive: true });
		fs.mkdirSync(wsB, { recursive: true });

		try {
			const shim1 = createKairoVSCodeShim({
				extensionPath: storageDir,
				workspacePath: wsA,
				storageDir,
				requestSecret: async () => ({ ok: true, value: null }),
			});

			assert.equal(shim1.workspace.name, "project-alpha");
			assert.equal(shim1.workspace.workspaceFolders?.[0]?.name, "project-alpha");

			await shim1.context.globalState.update("theme", "dark");
			await shim1.context.workspaceState.update("lastFile", "a.ts");

			// Switching workspace must isolate workspaceState and update live workspace.name.
			shim1.__kairoSetWorkspace(wsB);
			assert.equal(shim1.workspace.name, "project-beta");
			assert.equal(shim1.context.workspaceState.get("lastFile"), undefined);
			await shim1.context.workspaceState.update("lastFile", "b.ts");
			shim1.__kairoDispose();

			// Restarting against the same storageDir must restore both global and workspace-scoped state.
			const shim2 = createKairoVSCodeShim({
				extensionPath: storageDir,
				workspacePath: wsA,
				storageDir,
				requestSecret: async () => ({ ok: true, value: null }),
			});
			assert.equal(shim2.context.globalState.get("theme"), "dark");
			assert.equal(shim2.context.workspaceState.get("lastFile"), "a.ts");
			shim2.__kairoSetWorkspace(wsB);
			assert.equal(shim2.context.workspaceState.get("lastFile"), "b.ts");
			shim2.__kairoDispose();
		} finally {
			fs.rmSync(storageDir, { recursive: true, force: true });
		}
	});

	it("implements Stage 3 workspace APIs: folder events, documents, findFiles, copy, config persistence, watchers, and virtual docs", async () => {
		const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-shim-stage3-"));
		const wsA = path.join(storageDir, "ws-a");
		const wsB = path.join(storageDir, "ws-b");
		fs.mkdirSync(path.join(wsA, "src"), { recursive: true });
		fs.mkdirSync(wsB, { recursive: true });
		const indexFile = path.join(wsA, "src", "index.ts");
		const readmeFile = path.join(wsA, "README.md");
		fs.writeFileSync(indexFile, "export const answer = 42;\nexport const ok = true;", "utf8");
		fs.writeFileSync(readmeFile, "# Hello", "utf8");
		fs.writeFileSync(path.join(wsA, ".env"), "SECRET=nope", "utf8");

		try {
			const shim = createKairoVSCodeShim({
				extensionPath: storageDir,
				workspacePath: wsA,
				storageDir,
				requestSecret: async () => ({ ok: true, value: null }),
			});

			// 1. Folder change events + closing stale workspace documents
			const folderEvents = [];
			const closedDocs = [];
			shim.workspace.onDidChangeWorkspaceFolders((e) => folderEvents.push(e));
			shim.workspace.onDidCloseTextDocument((d) => closedDocs.push(d.uri.fsPath));

			// 2. TextDocument open, dedup, read helpers, untitled, and save
			const openedDocs = [];
			shim.workspace.onDidOpenTextDocument((d) => openedDocs.push(d.uri.toString()));
			const doc1 = await shim.workspace.openTextDocument(indexFile);
			const doc1Again = await shim.workspace.openTextDocument(shim.Uri.file(indexFile));
			assert.equal(doc1, doc1Again);
			assert.equal(openedDocs.length, 1);
			assert.equal(doc1.languageId, "typescript");
			assert.equal(doc1.lineCount, 2);
			assert.equal(doc1.lineAt(0).text, "export const answer = 42;");
			assert.deepEqual(doc1.positionAt(doc1.offsetAt({ line: 1, character: 7 })), { line: 1, character: 7 });
			assert.equal(shim.workspace.textDocuments.length, 1);

			const untitled = await shim.workspace.openTextDocument({ language: "markdown", content: "# draft" });
			assert.equal(untitled.isUntitled, true);
			assert.equal(untitled.getText(), "# draft");

			// 3. findFiles respects include/exclude globs & skips sensitive files (.env)
			const tsFiles = await shim.workspace.findFiles("**/*.ts", "**/node_modules/**", 50);
			assert.equal(tsFiles.length, 1);
			assert.equal(path.resolve(tsFiles[0].fsPath), path.resolve(indexFile));
			const envFiles = await shim.workspace.findFiles(".env");
			assert.equal(envFiles.length, 0);

			// 4. workspace.fs.copy respects overwrite flag and rejects dir-into-self
			const copyDest = path.join(wsA, "src", "copy.ts");
			await shim.workspace.fs.copy(shim.Uri.file(indexFile), shim.Uri.file(copyDest));
			assert.equal(fs.readFileSync(copyDest, "utf8").includes("42"), true);
			await assert.rejects(
				() => shim.workspace.fs.copy(shim.Uri.file(indexFile), shim.Uri.file(copyDest), { overwrite: false }),
				(e) => e.code === "FileExists",
			);
			await shim.workspace.fs.copy(shim.Uri.file(indexFile), shim.Uri.file(copyDest), { overwrite: true });
			await assert.rejects(
				() => shim.workspace.fs.copy(shim.Uri.file(wsA), shim.Uri.file(path.join(wsA, "sub"))),
				/INVALID_OPERATION/,
			);

			// 5. Filesystem watcher delivers events and stops after dispose
			const watcherEvents = [];
			const watcher = shim.workspace.createFileSystemWatcher("**/*.ts");
			watcher.onDidCreate((u) => watcherEvents.push(["create", path.basename(u.fsPath)]));
			watcher.onDidChange((u) => watcherEvents.push(["change", path.basename(u.fsPath)]));
			watcher.onDidDelete((u) => watcherEvents.push(["delete", path.basename(u.fsPath)]));
			shim.__kairoNotifyFsEvent("create", path.join(wsA, "src", "new.ts"));
			shim.__kairoNotifyFsEvent("change", indexFile);
			shim.__kairoNotifyFsEvent("change", readmeFile); // should not match **/*.ts
			watcher.dispose();
			shim.__kairoNotifyFsEvent("delete", indexFile); // disposed: must not fire
			assert.deepEqual(watcherEvents, [
				["create", "new.ts"],
				["change", "index.ts"],
			]);

			// 6. Virtual TextDocumentContentProvider + onDidChange
			const emitter = new shim.EventEmitter();
			let virtualBody = "v1";
			const reg = shim.workspace.registerTextDocumentContentProvider("roo-diff", {
				onDidChange: emitter.event,
				provideTextDocumentContent: async () => virtualBody,
			});
			const virtualDoc = await shim.workspace.openTextDocument(shim.Uri.parse("roo-diff:/a.ts"));
			assert.equal(virtualDoc.getText(), "v1");
			virtualBody = "v2";
			emitter.fire(shim.Uri.parse("roo-diff:/a.ts"));
			await new Promise((r) => setTimeout(r, 15));
			assert.equal(virtualDoc.getText(), "v2");
			reg.dispose();
			await assert.rejects(
				() => shim.workspace.openTextDocument(shim.Uri.parse("roo-diff:/b.ts")),
				(e) => e.code === "UNSUPPORTED_SCHEME",
			);

			// 7. Persistent configuration survives restart & supports Global vs Workspace targets
			const configEvents = [];
			shim.workspace.onDidChangeConfiguration((e) => configEvents.push(e.affectsConfiguration("roo")));
			await shim.workspace.getConfiguration("roo").update("maxSteps", 10, shim.ConfigurationTarget.Global);
			await shim.workspace.getConfiguration("roo").update("mode", "ask", shim.ConfigurationTarget.Workspace);
			assert.equal(configEvents.every(Boolean), true);
			assert.equal(shim.workspace.getConfiguration("roo").inspect("mode").workspaceValue, "ask");

			// Switching workspace fires onDidChangeWorkspaceFolders & closes old file docs
			shim.__kairoSetWorkspace(wsB);
			assert.equal(folderEvents.length, 1);
			assert.equal(folderEvents[0].removed[0].name, "ws-a");
			assert.equal(folderEvents[0].added[0].name, "ws-b");
			assert.equal(closedDocs.length, 1);
			assert.equal(shim.workspace.getConfiguration("roo").get("mode"), undefined);
			assert.equal(shim.workspace.getConfiguration("roo").get("maxSteps"), 10);
			shim.__kairoDispose();

			// Restart verifies config.json persistence
			const shim2 = createKairoVSCodeShim({
				extensionPath: storageDir,
				workspacePath: wsA,
				storageDir,
				requestSecret: async () => ({ ok: true, value: null }),
			});
			assert.equal(shim2.workspace.getConfiguration("roo").get("maxSteps"), 10);
			assert.equal(shim2.workspace.getConfiguration("roo").get("mode"), "ask");
			shim2.__kairoDispose();

			// Corrupt config.json recovers cleanly
			fs.writeFileSync(path.join(storageDir, "config.json"), "{corrupt-json", "utf8");
			const shim3 = createKairoVSCodeShim({
				extensionPath: storageDir,
				workspacePath: wsA,
				storageDir,
				requestSecret: async () => ({ ok: true, value: null }),
			});
			assert.equal(shim3.workspace.getConfiguration("roo").get("maxSteps"), undefined);
			shim3.__kairoDispose();
		} finally {
			fs.rmSync(storageDir, { recursive: true, force: true });
		}
	});

	it("implements Stage 4 Position/Range/Selection, full WorkspaceEdit, editor commands, and native terminal delegation", async () => {
		const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-shim-stage4-"));
		const wsDir = path.join(storageDir, "ws");
		fs.mkdirSync(wsDir, { recursive: true });
		const fileA = path.join(wsDir, "a.ts");
		fs.writeFileSync(fileA, "line0\nline1\nline2", "utf8");

		const editorCalls = [];
		const terminalCalls = [];
		const files = new Map([[path.resolve(fileA), "line0\nline1\nline2"]]);

		const kairoTools = {
			fs: {
				readFile: async (p) => ({ content: files.get(path.resolve(p)) ?? "" }),
				writeFile: async (p, content) => { files.set(path.resolve(p), content); return { written: true, path: p }; },
				exists: async (p) => ({ exists: files.has(path.resolve(p)) }),
				createDirectory: async () => ({ created: true }),
				metadata: async (p) => ({ isDirectory: false, size: (files.get(path.resolve(p)) ?? "").length }),
				rename: async (o, n) => { files.set(path.resolve(n), files.get(path.resolve(o)) ?? ""); files.delete(path.resolve(o)); },
				delete: async (p, _isDir, meta) => {
					if (!meta?.approved) {
						const err = new Error("Approval required");
						err.code = "APPROVAL_REQUIRED";
						throw err;
					}
					files.delete(path.resolve(p));
				},
			},
			editor: {
				openFile: async (p) => { editorCalls.push(["openFile", path.resolve(p)]); return { opened: true, path: p }; },
			},
			terminal: {
				create: async (opts, meta) => {
					terminalCalls.push(["create", opts, meta]);
					if (!meta?.approved) {
						const err = new Error("Approval required");
						err.code = "APPROVAL_REQUIRED";
						throw err;
					}
					return { sessionId: "pty-1" };
				},
				write: async (sid, data, meta) => {
					terminalCalls.push(["write", sid, data, meta]);
					return { written: true };
				},
				kill: async (sid) => {
					terminalCalls.push(["kill", sid]);
					return { killed: true };
				},
			},
		};

		try {
			const shim = createKairoVSCodeShim({
				extensionPath: storageDir,
				workspacePath: wsDir,
				storageDir,
				kairoTools,
				requestSecret: async () => ({ ok: true, value: null }),
			});

			// 1. Position, Range, Selection compatibility
			const p1 = new shim.Position(1, 2);
			const p2 = p1.translate(1, 3);
			assert.equal(p2.line, 2);
			assert.equal(p2.character, 5);
			assert.equal(p1.isBefore(p2), true);
			assert.equal(p1.isEqual(new shim.Position(1, 2)), true);

			const reversed = new shim.Range(3, 4, 1, 2);
			assert.equal(reversed.start instanceof shim.Position, true);
			assert.equal(reversed.start.line, 1);
			assert.equal(reversed.end.line, 3);
			assert.equal(reversed.contains(new shim.Position(2, 0)), true);

			const sel = new shim.Selection(5, 0, 2, 1);
			assert.equal(sel.isReversed, true);
			assert.equal(sel.anchor.line, 5);
			assert.equal(sel.active.line, 2);
			assert.equal(sel.start.line, 2);
			assert.equal(sel.end.line, 5);

			// 2. Full WorkspaceEdit methods & applyEdit
			const uriA = shim.Uri.file(fileA);
			const uriNew = shim.Uri.file(path.join(wsDir, "created.ts"));
			const uriRen = shim.Uri.file(path.join(wsDir, "renamed.ts"));
			const edit = new shim.WorkspaceEdit();
			edit.insert(uriA, new shim.Position(0, 5), "!");
			edit.replace(uriA, new shim.Range(1, 0, 1, 5), "ONE");
			edit.delete(uriA, new shim.Range(2, 0, 2, 4));
			assert.equal(edit.has(uriA), true);
			assert.equal(edit.get(uriA).length, 3);
			edit.createFile(uriNew, { ignoreIfExists: true });
			edit.renameFile(uriNew, uriRen, { overwrite: true });
			assert.equal(edit.size, 3);

			const applied = await shim.workspace.applyEdit(edit);
			assert.equal(applied, true);
			assert.equal(files.get(path.resolve(fileA)), "line0!\nONE\n2");
			assert.equal(files.has(path.resolve(uriRen.fsPath)), true);

			// 3. Editor state, showTextDocument, vscode.open, vscode.diff
			const activeEvents = [];
			shim.window.onDidChangeActiveTextEditor((e) => activeEvents.push(e?.document?.uri?.fsPath));
			await shim.commands.executeCommand("vscode.open", uriA);
			assert.equal(shim.window.activeTextEditor?.document?.uri?.fsPath, uriA.fsPath);
			assert.equal(shim.window.visibleTextEditors.length, 1);
			assert.equal(editorCalls.length, 1);

			const reg = shim.workspace.registerTextDocumentContentProvider("roo-orig", {
				provideTextDocumentContent: async () => "original content",
			});
			const diffRes = await shim.commands.executeCommand(
				"vscode.diff",
				shim.Uri.parse("roo-orig:/a.ts"),
				uriA,
				"Diff A",
			);
			assert.equal(diffRes.opened, true);
			assert.equal(diffRes.title, "Diff A");
			reg.dispose();

			// 4. Native terminal lifecycle + approval enforcement
			const termEvents = [];
			shim.window.onDidOpenTerminal(() => termEvents.push("open"));
			shim.window.onDidCloseTerminal(() => termEvents.push("close"));
			shim.window.onDidStartTerminalShellExecution(() => termEvents.push("startExec"));
			shim.window.onDidEndTerminalShellExecution(() => termEvents.push("endExec"));

			const unapproved = shim.window.createTerminal({ name: "Unapproved" });
			await assert.rejects(() => unapproved.sendText("echo hi"), (e) => e.code === "APPROVAL_REQUIRED");
			await unapproved.dispose();

			const term = shim.window.createTerminal({ name: "Roo Shell", approved: true });
			assert.equal(shim.window.activeTerminal, term);
			await term.sendText("echo ok");
			await term.dispose();
			assert.equal(shim.window.terminals.length, 0);
			assert.ok(terminalCalls.some((c) => c[0] === "write" && c[1] === "pty-1" && c[2] === "echo ok\n"));
			assert.ok(terminalCalls.some((c) => c[0] === "kill" && c[1] === "pty-1"));
			assert.ok(termEvents.includes("open") && termEvents.includes("startExec") && termEvents.includes("endExec") && termEvents.includes("close"));

			shim.__kairoDispose();
		} finally {
			fs.rmSync(storageDir, { recursive: true, force: true });
		}
	});

	it("implements Stage 5 window interactions, dialogs, progress, status bar, clipboard, openExternal, and diagnostics", async () => {
		const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-shim-stage5-"));
		const openedUrls = [];
		let clipboardText = "initial";
		const logs = [];

		const kairoTools = {
			env: {
				openExternal: async (url) => {
					if (!/^https?:|^mailto:/i.test(url)) {
						const err = new Error("Unsupported scheme");
						err.code = "UNSUPPORTED_URL_SCHEME";
						throw err;
					}
					openedUrls.push(url);
					return { opened: true };
				},
				clipboardRead: async () => ({ text: clipboardText }),
				clipboardWrite: async (text) => { clipboardText = text; return { written: true }; },
			},
			ui: {
				showMessage: async (payload) => ({ choice: payload.items[0] ?? null }),
				showOpenDialog: async () => ({ paths: [path.join(storageDir, "picked.ts")] }),
				showSaveDialog: async () => ({ path: path.join(storageDir, "saved.ts") }),
				showInputBox: async (opts) => ({ value: `input:${opts.prompt}` }),
				showQuickPick: async (opts) =>
					opts.canPickMany ? { selected: opts.items.map((i) => i.label) } : { selected: opts.items[1]?.label ?? null },
			},
		};

		try {
			const shim = createKairoVSCodeShim({
				extensionPath: storageDir,
				workspacePath: storageDir,
				storageDir,
				kairoTools,
				onLog: (m) => logs.push(m),
				requestSecret: async () => ({ ok: true, value: null }),
			});

			// Interactive messages (string + item object signatures)
			const chosen = await shim.window.showWarningMessage("Proceed?", { modal: true }, { title: "Yes" }, { title: "No" });
			assert.deepEqual(chosen, { title: "Yes" });
			const infoChoice = await shim.window.showInformationMessage("Saved", "Open", "Ignore");
			assert.equal(infoChoice, "Open");

			// Dialogs
			const opened = await shim.window.showOpenDialog({ canSelectMany: false });
			assert.equal(opened?.[0]?.fsPath, path.join(storageDir, "picked.ts"));
			const saved = await shim.window.showSaveDialog({});
			assert.equal(saved?.fsPath, path.join(storageDir, "saved.ts"));
			assert.equal(await shim.window.showInputBox({ prompt: "Token" }), "input:Token");
			assert.equal(await shim.window.showQuickPick(["one", "two"]), "two");
			assert.deepEqual(await shim.window.showQuickPick(["one", "two"], { canPickMany: true }), ["one", "two"]);

			// Progress reports and cleans up on thrown errors
			const progressResult = await shim.window.withProgress({ title: "Indexing" }, async (p) => {
				p.report({ message: "50%" });
				return "done";
			});
			assert.equal(progressResult, "done");
			assert.ok(logs.some((l) => l.includes("[progress] Indexing 50%")));
			await assert.rejects(() => shim.window.withProgress({ title: "Fail" }, async () => { throw new Error("boom"); }), /boom/);

			// Status bar item lifecycle + explicit createWebviewPanel rejection
			const sb = shim.window.createStatusBarItem(1, 10);
			sb.text = "Ready";
			sb.show();
			assert.equal(sb.visible, true);
			sb.dispose();
			assert.equal(sb.visible, false);
			assert.throws(() => shim.window.createWebviewPanel("id", "title"), (e) => e.code === "UNSUPPORTED_API");

			// Clipboard & openExternal
			await shim.env.clipboard.writeText("copied-value");
			assert.equal(await shim.env.clipboard.readText(), "copied-value");
			assert.equal(await shim.env.openExternal(shim.Uri.parse("https://example.com")), true);
			assert.deepEqual(openedUrls, ["https://example.com"]);
			await assert.rejects(
				() => shim.env.openExternal(shim.Uri.parse("javascript:alert(1)")),
				(e) => e.code === "UNSUPPORTED_URL_SCHEME",
			);

			// Diagnostics registry + change event
			const diagChanges = [];
			shim.languages.onDidChangeDiagnostics((e) => diagChanges.push(e.uris.length));
			const diagUri = shim.Uri.file(path.join(storageDir, "a.ts"));
			assert.deepEqual(shim.languages.getDiagnostics(diagUri), []);
			shim.__kairoSetDiagnostics(diagUri, [{ message: "err", severity: 0 }]);
			assert.equal(shim.languages.getDiagnostics(diagUri).length, 1);
			assert.equal(diagChanges.length, 1);
			shim.__kairoSetDiagnostics(diagUri, []);
			assert.deepEqual(shim.languages.getDiagnostics(diagUri), []);

			shim.__kairoDispose();
		} finally {
			fs.rmSync(storageDir, { recursive: true, force: true });
		}
	});

	it("evaluates all Roo 3.53.0 provider configurations accurately without leaking secrets", () => {
		// API-key providers
		const apiKeyCases = [
			["anthropic", "apiKey"],
			["openrouter", "openRouterApiKey"],
			["openai-native", "openAiNativeApiKey"],
			["gemini", "geminiApiKey"],
			["deepseek", "deepSeekApiKey"],
			["mistral", "mistralApiKey"],
			["xai", "xaiApiKey"],
			["moonshot", "moonshotApiKey"],
			["minimax", "minimaxApiKey"],
			["requesty", "requestyApiKey"],
			["unbound", "unboundApiKey"],
			["poe", "poeApiKey"],
			["sambanova", "sambaNovaApiKey"],
			["zai", "zaiApiKey"],
			["fireworks", "fireworksApiKey"],
			["vercel-ai-gateway", "vercelAiGatewayApiKey"],
			["baseten", "basetenApiKey"],
		];
		for (const [provider, field] of apiKeyCases) {
			const missing = evaluateProviderConfiguration({ apiProvider: provider });
			assert.equal(missing.configured, false, `${provider} should require ${field}`);
			assert.equal(missing.reason, "MISSING_API_KEY");

			const ok = evaluateProviderConfiguration({ apiProvider: provider, [field]: "sk-secret-value" });
			assert.equal(ok.configured, true, `${provider} should be configured when ${field} is set`);
			assert.ok(!JSON.stringify(ok).includes("sk-secret-value"), "Must never leak secret values");
		}

		// Multi-field cloud providers
		assert.equal(evaluateProviderConfiguration({ apiProvider: "bedrock" }).configured, false);
		assert.equal(
			evaluateProviderConfiguration({ apiProvider: "bedrock", awsAccessKey: "AKIA", awsSecretKey: "sec" }).configured,
			true,
		);
		assert.equal(
			evaluateProviderConfiguration({ apiProvider: "bedrock", awsUseProfile: true, awsProfile: "dev" }).configured,
			true,
		);
		assert.equal(evaluateProviderConfiguration({ apiProvider: "vertex", vertexProjectId: "p" }).configured, false);
		assert.equal(
			evaluateProviderConfiguration({ apiProvider: "vertex", vertexProjectId: "p", vertexRegion: "us-central1" }).configured,
			true,
		);
		assert.equal(
			evaluateProviderConfiguration({ apiProvider: "openai", openAiBaseUrl: "http://localhost:8000/v1", openAiModelId: "qwen" }).configured,
			true,
		);
		assert.equal(
			evaluateProviderConfiguration({ apiProvider: "litellm", litellmBaseUrl: "http://localhost:4000", litellmApiKey: "k" }).configured,
			true,
		);

		// Local providers (configured != ready)
		assert.equal(evaluateProviderConfiguration({ apiProvider: "ollama" }).authKind, "local");
		assert.equal(evaluateProviderConfiguration({ apiProvider: "lmstudio" }).authKind, "local");

		// Disabled faux provider & retired providers
		assert.equal(evaluateProviderConfiguration({ apiProvider: "fake-ai" }).configured, false);
		assert.equal(evaluateProviderConfiguration({ apiProvider: "fake-ai" }).reason, "FAUX_PROVIDER_DISABLED");
		assert.equal(evaluateProviderConfiguration({ apiProvider: "groq" }).configured, false);
		assert.equal(evaluateProviderConfiguration({ apiProvider: "groq" }).reason, "RETIRED_PROVIDER");

		// OAuth & internal LM
		assert.equal(evaluateProviderConfiguration({ apiProvider: "openai-codex" }).configured, false);
		assert.equal(evaluateProviderConfiguration({ apiProvider: "vscode-lm", vsCodeLmModelSelector: { vendor: "copilot", family: "gpt-4o" } }).reason, "INTERNAL_LM_UNAVAILABLE");
	});

	it("implements workspace.getWorkspaceFolder, terminal interactive approval, and shellIntegration.executeCommand", async () => {
		const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-shim-hotfix-"));
		const wsDir = path.join(storageDir, "proj");
		fs.mkdirSync(path.join(wsDir, "src"), { recursive: true });
		let readCount = 0;
		let allowDialog = true;
		const kairoTools = {
			ui: {
				showMessage: async () => ({ choice: allowDialog ? "Allow" : "Deny" }),
			},
			terminal: {
				create: async (_opts, meta) => {
					if (!meta?.approved) {
						const err = new Error("APPROVAL_REQUIRED");
						err.code = "APPROVAL_REQUIRED";
						throw err;
					}
					return { sessionId: "pty-live" };
				},
				write: async () => ({ written: true }),
				readOutput: async () => {
					readCount += 1;
					if (readCount === 1) return { output: "", status: "running", exitCode: null };
					return { output: "hello from pty\r\n", status: "exited", exitCode: 0 };
				},
				kill: async () => ({ killed: true }),
			},
		};
		try {
			const shim = createKairoVSCodeShim({
				extensionPath: storageDir,
				workspacePath: wsDir,
				storageDir,
				kairoTools,
				requestSecret: async () => ({ ok: true, value: null }),
			});

			// getWorkspaceFolder
			assert.equal(shim.workspace.getWorkspaceFolder(shim.Uri.file(wsDir))?.name, "proj");
			assert.equal(shim.workspace.getWorkspaceFolder(shim.Uri.file(path.join(wsDir, "src", "a.ts")))?.name, "proj");
			assert.equal(shim.workspace.getWorkspaceFolder(shim.Uri.file(storageDir)), undefined);

			// TabInput / tabGroups.close / CodeAction / CancellationError / lm / LanguageModel* classes
			const diffTab = new shim.TabInputTextDiff(shim.Uri.file(wsDir), shim.Uri.file(wsDir));
			assert.equal(diffTab instanceof shim.TabInputTextDiff, true);
			assert.equal(new shim.TabInputText(shim.Uri.file(wsDir)) instanceof shim.TabInputText, true);
			assert.equal(await shim.window.tabGroups.close({}), true);
			assert.equal(new shim.CodeAction("Fix", shim.CodeActionKind.QuickFix).title, "Fix");
			assert.equal(new shim.CancellationError() instanceof Error, true);
			assert.deepEqual(await shim.lm.selectChatModels({}), []);
			assert.equal(shim.LanguageModelChatMessage.User("hi").content, "hi");
			assert.equal(new shim.LanguageModelTextPart("txt").value, "txt");

			// Denied approval still blocks terminal execution
			allowDialog = false;
			const deniedTerm = shim.window.createTerminal({ name: "Denied" });
			await assert.rejects(() => deniedTerm.sendText("echo no"), (e) => e.code === "APPROVAL_REQUIRED");
			await deniedTerm.dispose();

			// Allowed approval runs real shellIntegration.executeCommand and streams PTY output
			allowDialog = true;
			const term = shim.window.createTerminal({ name: "Allowed" });
			assert.ok(term.shellIntegration?.executeCommand);
			const endCodes = [];
			shim.window.onDidEndTerminalShellExecution((e) => endCodes.push(e.exitCode));
			const exec = term.shellIntegration.executeCommand("echo hello");
			const chunks = [];
			for await (const chunk of exec.read()) {
				chunks.push(chunk);
			}
			assert.ok(chunks.includes("\x1b]633;C\x07"));
			assert.ok(chunks.some((c) => c.includes("hello from pty")));
			assert.equal(endCodes[0], 0);
			await term.dispose();

			shim.__kairoDispose();
		} finally {
			fs.rmSync(storageDir, { recursive: true, force: true });
		}
	});
});
