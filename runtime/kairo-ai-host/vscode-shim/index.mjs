/**
 * Modified for Kairo IDE from Roo Code packages/vscode-shim (Apache-2.0)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 *
 * Minimal VS Code API shim for running the Kairo AI extension bundle inside
 * Kairo IDE's managed Node.js sidecar. Unsupported APIs throw structured
 * UNSUPPORTED_API errors instead of returning fabricated success values.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { EventEmitter as NodeEmitter } from "node:events";
import { pathToFileURL, fileURLToPath } from "node:url";
import { BridgeSecretStorage } from "./secret-storage.mjs";

function unsupported(apiName) {
	const err = new Error(`UNSUPPORTED_API: VS Code API "${apiName}" is not implemented in Kairo's Stage 4 shim.`);
	err.code = "UNSUPPORTED_API";
	return err;
}

export class ShimEventEmitter {
	#emitter = new NodeEmitter();

	get event() {
		return (listener, thisArgs) => {
			const wrapped = thisArgs ? listener.bind(thisArgs) : listener;
			this.#emitter.on("fire", wrapped);
			return { dispose: () => this.#emitter.off("fire", wrapped) };
		};
	}

	fire(data) {
		this.#emitter.emit("fire", data);
	}

	dispose() {
		this.#emitter.removeAllListeners();
	}
}

export class ShimUri {
	constructor(scheme, fsPath) {
		this.scheme = scheme;
		this.fsPath = fsPath;
		this.path = fsPath.replace(/\\/g, "/");
		this.authority = "";
		this.query = "";
		this.fragment = "";
	}

	toString() {
		if (this.scheme === "file") {
			return pathToFileURL(this.fsPath).toString();
		}
		if (this._rawUri) {
			return this._rawUri;
		}
		const query = this.query ? `?${this.query}` : "";
		const fragment = this.fragment ? `#${this.fragment}` : "";
		if (this.authority) {
			return `${this.scheme}://${this.authority}${this.path}${query}${fragment}`;
		}
		return `${this.scheme}:${this.path}${query}${fragment}`;
	}

	static file(p) {
		return new ShimUri("file", path.resolve(p));
	}

	static parse(raw) {
		if (typeof raw === "string" && raw.startsWith("file://")) {
			return new ShimUri("file", fileURLToPath(raw));
		}
		const str = String(raw || "");
		const idx = str.indexOf(":");
		if (idx > 0) {
			const scheme = str.slice(0, idx);
			const rest = str.slice(idx + 1);
			if (rest.startsWith("//")) {
				try {
					const parsed = new URL(str);
					const uri = new ShimUri(scheme, `${parsed.pathname || ""}`);
					uri.authority = parsed.host || "";
					uri.query = parsed.search ? parsed.search.slice(1) : "";
					uri.fragment = parsed.hash ? parsed.hash.slice(1) : "";
					uri._rawUri = str;
					return uri;
				} catch {
					const uri = new ShimUri(scheme, rest);
					uri._rawUri = str;
					return uri;
				}
			}
			const uri = new ShimUri(scheme, rest);
			uri._rawUri = str;
			return uri;
		}
		return new ShimUri("file", str);
	}

	static joinPath(base, ...segments) {
		return new ShimUri(base.scheme, path.join(base.fsPath, ...segments));
	}
}

const CONFIG_SCHEMA_VERSION = 1;
const SKIP_SCAN_DIRS = new Set(["node_modules", ".git", "dist", "out", ".next", "target"]);
const SENSITIVE_BASENAMES = [/^\.env($|\.)/i, /\.pem$/i, /\.key$/i, /^id_rsa/i, /^id_ed25519/i];

function isSensitiveBasename(name) {
	return SENSITIVE_BASENAMES.some((re) => re.test(name));
}

function normalizePosix(filePath) {
	return String(filePath || "").replace(/\\/g, "/");
}

function globToRegExp(rawPattern) {
	if (!rawPattern) return /^.*$/;
	const pattern = typeof rawPattern === "string" ? rawPattern : rawPattern?.pattern || "";
	const normalized = normalizePosix(pattern).replace(/^\.\//, "");
	let re = "^";
	let i = 0;
	while (i < normalized.length) {
		const ch = normalized[i];
		if (ch === "*") {
			if (normalized[i + 1] === "*") {
				if (normalized[i + 2] === "/") {
					re += "(?:.*/)?";
					i += 3;
					continue;
				}
				re += ".*";
				i += 2;
				continue;
			}
			re += "[^/]*";
			i += 1;
			continue;
		}
		if (ch === "?") {
			re += "[^/]";
			i += 1;
			continue;
		}
		if (ch === "{") {
			const end = normalized.indexOf("}", i + 1);
			if (end !== -1) {
				const parts = normalized
					.slice(i + 1, end)
					.split(",")
					.map((p) => p.replace(/[.+^${}()|[\]\\]/g, "\\$&"));
				re += `(?:${parts.join("|")})`;
				i = end + 1;
				continue;
			}
		}
		re += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
		i += 1;
	}
	re += "$";
	return new RegExp(re, process.platform === "win32" ? "i" : "");
}

function matchesPattern(relOrAbsPath, pattern, workspaceRoot) {
	if (!pattern) return false;
	const candidate = normalizePosix(relOrAbsPath);
	const rx = globToRegExp(pattern);
	if (rx.test(candidate)) return true;
	const base =
		typeof pattern === "object" && pattern?.base
			? typeof pattern.base === "string"
				? pattern.base
				: pattern.base?.fsPath || pattern.base?.uri?.fsPath
			: workspaceRoot;
	if (base && path.isAbsolute(relOrAbsPath)) {
		const rel = normalizePosix(path.relative(base, relOrAbsPath));
		if (!rel.startsWith("..") && rx.test(rel)) return true;
	}
	return false;
}

function inferLanguageId(filePath) {
	const ext = path.extname(String(filePath || "")).toLowerCase();
	switch (ext) {
		case ".ts": return "typescript";
		case ".tsx": return "typescriptreact";
		case ".js":
		case ".mjs":
		case ".cjs": return "javascript";
		case ".jsx": return "javascriptreact";
		case ".json": return "json";
		case ".md":
		case ".markdown": return "markdown";
		case ".rs": return "rust";
		case ".py": return "python";
		case ".html":
		case ".htm": return "html";
		case ".css": return "css";
		case ".scss": return "scss";
		case ".toml": return "toml";
		case ".yaml":
		case ".yml": return "yaml";
		case ".sh":
		case ".bash": return "shellscript";
		case ".go": return "go";
		case ".java": return "java";
		case ".c": return "c";
		case ".cpp":
		case ".cc":
		case ".h":
		case ".hpp": return "cpp";
		case ".sql": return "sql";
		case ".xml":
		case ".svg": return "xml";
		default: return "plaintext";
	}
}

function workspaceKeyFor(workspacePath) {
	if (!workspacePath) return "__global__";
	const normalized = normalizePosix(path.resolve(workspacePath)).toLowerCase();
	return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 16);
}

export class PersistentConfigStore {
	#filePath;
	#data = { version: CONFIG_SCHEMA_VERSION, global: {}, workspaces: {} };

	constructor(filePath) {
		this.#filePath = filePath;
		this.#load();
	}

	#load() {
		try {
			if (!fs.existsSync(this.#filePath)) return;
			const parsed = JSON.parse(fs.readFileSync(this.#filePath, "utf8"));
			if (
				parsed &&
				typeof parsed === "object" &&
				parsed.version === CONFIG_SCHEMA_VERSION &&
				parsed.global &&
				typeof parsed.global === "object" &&
				parsed.workspaces &&
				typeof parsed.workspaces === "object"
			) {
				this.#data = parsed;
			}
		} catch {
			this.#data = { version: CONFIG_SCHEMA_VERSION, global: {}, workspaces: {} };
		}
	}

	#persist() {
		fs.mkdirSync(path.dirname(this.#filePath), { recursive: true });
		const tmpPath = `${this.#filePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		fs.writeFileSync(tmpPath, JSON.stringify(this.#data, null, 2), "utf8");
		fs.renameSync(tmpPath, this.#filePath);
	}

	get(fullKey, workspacePath, defaultValue) {
		if (workspacePath) {
			const wsKey = workspaceKeyFor(workspacePath);
			const wsBucket = this.#data.workspaces[wsKey];
			if (wsBucket && Object.prototype.hasOwnProperty.call(wsBucket, fullKey)) {
				return wsBucket[fullKey];
			}
		}
		if (Object.prototype.hasOwnProperty.call(this.#data.global, fullKey)) {
			return this.#data.global[fullKey];
		}
		return defaultValue;
	}

	has(fullKey, workspacePath) {
		if (workspacePath) {
			const wsBucket = this.#data.workspaces[workspaceKeyFor(workspacePath)];
			if (wsBucket && Object.prototype.hasOwnProperty.call(wsBucket, fullKey)) return true;
		}
		return Object.prototype.hasOwnProperty.call(this.#data.global, fullKey);
	}

	inspect(fullKey, workspacePath) {
		const globalValue = Object.prototype.hasOwnProperty.call(this.#data.global, fullKey)
			? this.#data.global[fullKey]
			: undefined;
		let workspaceValue = undefined;
		if (workspacePath) {
			const wsBucket = this.#data.workspaces[workspaceKeyFor(workspacePath)];
			if (wsBucket && Object.prototype.hasOwnProperty.call(wsBucket, fullKey)) {
				workspaceValue = wsBucket[fullKey];
			}
		}
		return { key: fullKey, globalValue, workspaceValue };
	}

	set(fullKey, value, target = 1, workspacePath = null) {
		const useWorkspace = (target === 2 || target === 3) && Boolean(workspacePath);
		if (useWorkspace) {
			const wsKey = workspaceKeyFor(workspacePath);
			if (!this.#data.workspaces[wsKey]) {
				this.#data.workspaces[wsKey] = {};
			}
			if (value === undefined) {
				delete this.#data.workspaces[wsKey][fullKey];
			} else {
				this.#data.workspaces[wsKey][fullKey] = value;
			}
		} else if (value === undefined) {
			delete this.#data.global[fullKey];
		} else {
			this.#data.global[fullKey] = value;
		}
		this.#persist();
	}
}

export class ShimPosition {
	constructor(line = 0, character = 0) {
		this.line = Math.max(0, Math.trunc(Number(line) || 0));
		this.character = Math.max(0, Math.trunc(Number(character) || 0));
	}
	isBefore(other) {
		return this.compareTo(other) < 0;
	}
	isBeforeOrEqual(other) {
		return this.compareTo(other) <= 0;
	}
	isAfter(other) {
		return this.compareTo(other) > 0;
	}
	isAfterOrEqual(other) {
		return this.compareTo(other) >= 0;
	}
	isEqual(other) {
		return Boolean(other) && this.line === other.line && this.character === other.character;
	}
	compareTo(other) {
		if (!other) return 1;
		return this.line !== other.line ? this.line - other.line : this.character - other.character;
	}
	translate(lineDelta = 0, characterDelta = 0) {
		if (typeof lineDelta === "object" && lineDelta !== null) {
			return new ShimPosition(
				this.line + (lineDelta.lineDelta ?? 0),
				this.character + (lineDelta.characterDelta ?? 0),
			);
		}
		return new ShimPosition(this.line + lineDelta, this.character + characterDelta);
	}
	with(line = this.line, character = this.character) {
		if (typeof line === "object" && line !== null) {
			return new ShimPosition(line.line ?? this.line, line.character ?? this.character);
		}
		return new ShimPosition(line, character);
	}
}

export class ShimRange {
	constructor(startLineOrPos, startCharOrEndPos, endLine, endChar) {
		let a;
		let b;
		if (typeof startLineOrPos === "object" && startLineOrPos !== null) {
			a = startLineOrPos instanceof ShimPosition
				? startLineOrPos
				: new ShimPosition(startLineOrPos.line, startLineOrPos.character);
			b = startCharOrEndPos instanceof ShimPosition
				? startCharOrEndPos
				: new ShimPosition(startCharOrEndPos?.line ?? a.line, startCharOrEndPos?.character ?? a.character);
		} else {
			a = new ShimPosition(startLineOrPos, startCharOrEndPos);
			b = new ShimPosition(endLine, endChar);
		}
		if (a.compareTo(b) <= 0) {
			this.start = a;
			this.end = b;
		} else {
			this.start = b;
			this.end = a;
		}
	}
	get isEmpty() {
		return this.start.isEqual(this.end);
	}
	get isSingleLine() {
		return this.start.line === this.end.line;
	}
	isEqual(other) {
		return Boolean(other) && this.start.isEqual(other.start) && this.end.isEqual(other.end);
	}
	contains(posOrRange) {
		if (!posOrRange) return false;
		if (posOrRange.start && posOrRange.end) {
			return this.start.isBeforeOrEqual(posOrRange.start) && this.end.isAfterOrEqual(posOrRange.end);
		}
		const pos = posOrRange instanceof ShimPosition ? posOrRange : new ShimPosition(posOrRange.line, posOrRange.character);
		return this.start.isBeforeOrEqual(pos) && this.end.isAfterOrEqual(pos);
	}
	intersection(other) {
		if (!other) return undefined;
		const start = this.start.isAfter(other.start) ? this.start : other.start;
		const end = this.end.isBefore(other.end) ? this.end : other.end;
		return start.isAfter(end) ? undefined : new ShimRange(start, end);
	}
	union(other) {
		if (!other) return new ShimRange(this.start, this.end);
		const start = this.start.isBefore(other.start) ? this.start : other.start;
		const end = this.end.isAfter(other.end) ? this.end : other.end;
		return new ShimRange(start, end);
	}
	with(start = this.start, end = this.end) {
		return new ShimRange(start, end);
	}
}

export class ShimSelection extends ShimRange {
	constructor(anchorLineOrPos, anchorCharOrActivePos, activeLine, activeChar) {
		let anchor;
		let active;
		if (typeof anchorLineOrPos === "object" && anchorLineOrPos !== null) {
			anchor = anchorLineOrPos instanceof ShimPosition
				? anchorLineOrPos
				: new ShimPosition(anchorLineOrPos.line, anchorLineOrPos.character);
			active = anchorCharOrActivePos instanceof ShimPosition
				? anchorCharOrActivePos
				: new ShimPosition(anchorCharOrActivePos?.line ?? anchor.line, anchorCharOrActivePos?.character ?? anchor.character);
		} else {
			anchor = new ShimPosition(anchorLineOrPos, anchorCharOrActivePos);
			active = new ShimPosition(activeLine, activeChar);
		}
		super(anchor, active);
		this.anchor = anchor;
		this.active = active;
	}
	get isReversed() {
		return this.anchor.isAfter(this.active);
	}
}

export class ShimWorkspaceEdit {
	constructor() {
		this._entries = new Map();
		this._fileOps = [];
	}
	_ensureBucket(uri) {
		const key = String(uri);
		if (!this._entries.has(key)) this._entries.set(key, []);
		return this._entries.get(key);
	}
	replace(uri, range, newText) {
		const normRange = range instanceof ShimRange ? range : new ShimRange(range.start, range.end);
		this._ensureBucket(uri).push({ range: normRange, newText: String(newText ?? "") });
	}
	insert(uri, position, newText) {
		const pos = position instanceof ShimPosition ? position : new ShimPosition(position.line, position.character);
		this._ensureBucket(uri).push({ range: new ShimRange(pos, pos), newText: String(newText ?? "") });
	}
	delete(uri, range) {
		const normRange = range instanceof ShimRange ? range : new ShimRange(range.start, range.end);
		this._ensureBucket(uri).push({ range: normRange, newText: "" });
	}
	set(uri, edits) {
		const key = String(uri);
		if (edits === undefined) {
			this._entries.delete(key);
			return;
		}
		this._entries.set(
			key,
			(Array.isArray(edits) ? edits : []).map((e) => ({
				range: e.range instanceof ShimRange ? e.range : new ShimRange(e.range.start, e.range.end),
				newText: String(e.newText ?? ""),
			})),
		);
	}
	has(uri) {
		const list = this._entries.get(String(uri));
		return Boolean(list && list.length > 0);
	}
	get(uri) {
		return this._entries.get(String(uri)) ?? [];
	}
	createFile(uri, options = {}) {
		this._fileOps.push({ kind: "create", uri, options: { ...options } });
	}
	deleteFile(uri, options = {}) {
		this._fileOps.push({ kind: "delete", uri, options: { ...options } });
	}
	renameFile(oldUri, newUri, options = {}) {
		this._fileOps.push({ kind: "rename", oldUri, newUri, options: { ...options } });
	}
	get size() {
		return this._entries.size + this._fileOps.length;
	}
	entries() {
		return Array.from(this._entries.entries());
	}
}

function createShimTextDocument({ uri, text = "", languageId, isUntitled = false, isDirty = false, version = 1, onSave }) {
	let content = String(text);
	let currentVersion = version;
	let dirty = Boolean(isDirty);
	let closed = false;
	const docLang = languageId || inferLanguageId(uri?.fsPath || uri?.path || "");

	const getLines = () => content.split(/\r?\n/);

	const offsetAt = (position) => {
		const targetLine = Math.max(0, position?.line ?? 0);
		const targetChar = Math.max(0, position?.character ?? 0);
		const rawLines = content.split("\n");
		let offset = 0;
		for (let i = 0; i < Math.min(targetLine, rawLines.length - 1); i += 1) {
			offset += rawLines[i].length + 1;
		}
		const lineText = rawLines[Math.min(targetLine, rawLines.length - 1)] ?? "";
		return offset + Math.min(targetChar, lineText.length);
	};

	const positionAt = (offset) => {
		const clamped = Math.max(0, Math.min(content.length, offset));
		const before = content.slice(0, clamped);
		const parts = before.split("\n");
		const line = parts.length - 1;
		const character = (parts[line] ?? "").replace(/\r$/, "").length;
		return { line, character };
	};

	const clampPosition = (pos) => {
		const lines = getLines();
		const line = Math.max(0, Math.min(lines.length - 1, pos?.line ?? 0));
		const character = Math.max(0, Math.min((lines[line] ?? "").length, pos?.character ?? 0));
		return { line, character };
	};

	const doc = {
		uri,
		fileName: uri?.fsPath || uri?.path || "",
		isUntitled: Boolean(isUntitled),
		languageId: docLang,
		get version() { return currentVersion; },
		get isDirty() { return dirty; },
		get isClosed() { return closed; },
		get eol() { return content.includes("\r\n") ? 2 : 1; },
		get lineCount() { return getLines().length; },
		getText(range) {
			if (!range) return content;
			const start = offsetAt(range.start);
			const end = offsetAt(range.end);
			return content.slice(Math.min(start, end), Math.max(start, end));
		},
		lineAt(lineOrPos) {
			const lines = getLines();
			const lineNum = typeof lineOrPos === "number" ? lineOrPos : lineOrPos?.line ?? 0;
			const idx = Math.max(0, Math.min(lines.length - 1, lineNum));
			const lineText = lines[idx] ?? "";
			const firstNonWs = lineText.search(/\S/);
			return {
				lineNumber: idx,
				text: lineText,
				range: { start: { line: idx, character: 0 }, end: { line: idx, character: lineText.length } },
				rangeIncludingLineBreak: {
					start: { line: idx, character: 0 },
					end: idx < lines.length - 1 ? { line: idx + 1, character: 0 } : { line: idx, character: lineText.length },
				},
				firstNonWhitespaceCharacterIndex: firstNonWs === -1 ? lineText.length : firstNonWs,
				isEmptyOrWhitespace: firstNonWs === -1,
			};
		},
		offsetAt,
		positionAt,
		validatePosition: clampPosition,
		validateRange(range) {
			return { start: clampPosition(range?.start), end: clampPosition(range?.end) };
		},
		getWordRangeAtPosition(position, regex = /[A-Za-z0-9_]+/g) {
			const line = doc.lineAt(position);
			const flags = regex.flags.includes("g") ? regex.flags : `${regex.flags}g`;
			const rx = new RegExp(regex.source, flags);
			let m;
			while ((m = rx.exec(line.text)) !== null) {
				const start = m.index;
				const end = start + m[0].length;
				if (position.character >= start && position.character <= end) {
					return { start: { line: line.lineNumber, character: start }, end: { line: line.lineNumber, character: end } };
				}
				if (m[0].length === 0) rx.lastIndex += 1;
			}
			return undefined;
		},
		async save() {
			if (typeof onSave !== "function") return false;
			return onSave(doc, content);
		},
		__updateContent(nextText, nextDirty = dirty, incrementVersion = true) {
			content = String(nextText);
			dirty = Boolean(nextDirty);
			if (incrementVersion) currentVersion += 1;
		},
		__markSaved() {
			dirty = false;
		},
		__markClosed() {
			closed = true;
		},
	};
	return doc;
}

function collectLocalFilesSafe(rootDir, maxFiles, token) {
	const results = [];
	const stack = [rootDir];
	while (stack.length > 0 && results.length < maxFiles) {
		if (token?.isCancellationRequested) break;
		const dir = stack.pop();
		let entries;
		try {
			entries = fs.readdirSync(dir, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			if (token?.isCancellationRequested || results.length >= maxFiles) break;
			if (entry.isSymbolicLink()) continue;
			if (isSensitiveBasename(entry.name)) continue;
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				if (SKIP_SCAN_DIRS.has(entry.name)) continue;
				stack.push(full);
			} else if (entry.isFile()) {
				results.push(full);
			}
		}
	}
	return results;
}

export function workspaceStateFileName(workspacePath) {
	if (!workspacePath) return "workspace-state-global.json";
	const normalized = path.resolve(workspacePath).replace(/\\/g, "/").toLowerCase();
	const hash = crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 16);
	return `workspace-state-${hash}.json`;
}

export class FileMemento {
	#filePath;
	#data = {};

	constructor(filePath) {
		this.#filePath = filePath;
		this.#reload();
	}

	#reload() {
		try {
			if (fs.existsSync(this.#filePath)) {
				this.#data = JSON.parse(fs.readFileSync(this.#filePath, "utf8"));
			} else {
				this.#data = {};
			}
		} catch {
			this.#data = {};
		}
	}

	__switchFile(nextFilePath) {
		if (nextFilePath === this.#filePath) return;
		this.#filePath = nextFilePath;
		this.#reload();
	}

	get filePath() {
		return this.#filePath;
	}

	keys() {
		return Object.keys(this.#data);
	}

	get(key, defaultValue) {
		return Object.prototype.hasOwnProperty.call(this.#data, key) ? this.#data[key] : defaultValue;
	}

	async update(key, value) {
		if (value === undefined) {
			delete this.#data[key];
		} else {
			this.#data[key] = value;
		}
		fs.mkdirSync(path.dirname(this.#filePath), { recursive: true });
		fs.writeFileSync(this.#filePath, JSON.stringify(this.#data, null, 2), "utf8");
	}

	setKeysForSync() {
		// No cloud settings sync in Kairo.
	}
}

export class ShimCancellationTokenSource {
	#cancelled = false;
	#emitter = new ShimEventEmitter();

	constructor() {
		this.token = {
			isCancellationRequested: false,
			onCancellationRequested: this.#emitter.event,
		};
	}

	cancel() {
		if (this.#cancelled) return;
		this.#cancelled = true;
		this.token.isCancellationRequested = true;
		this.#emitter.fire(undefined);
	}

	dispose() {
		this.#emitter.dispose();
	}
}

class ShimOutputChannel {
	constructor(name, onLog) {
		this.name = name;
		this.#onLog = onLog;
	}
	#onLog;
	append(value) {
		this.#onLog?.(`[${this.name}] ${value}`);
	}
	appendLine(value) {
		this.#onLog?.(`[${this.name}] ${value}`);
	}
	clear() {}
	show() {}
	hide() {}
	dispose() {}
}

/**
 * Creates an isolated VS Code API shim wired to Kairo's runtime host and
 * protocol-backed secret storage.
 */
export function createKairoVSCodeShim({
	extensionPath,
	workspacePath,
	storageDir,
	requestSecret,
	kairoTools,
	onLog,
	onRegisterWebviewProvider,
}) {
	const resolvedStorage = storageDir
		? path.resolve(storageDir)
		: path.join(os.tmpdir(), "kairo-ai-runtime");
	try {
		fs.mkdirSync(resolvedStorage, { recursive: true });
	} catch (cause) {
		const err = new Error(
			`STORAGE_DIR_UNWRITABLE: Cannot create storageDir "${resolvedStorage}" (${cause instanceof Error ? cause.message : String(cause)}).`,
		);
		err.code = "STORAGE_DIR_UNWRITABLE";
		throw err;
	}

	let currentWorkspacePath = workspacePath || null;

	const secretStorage = new BridgeSecretStorage(requestSecret);
	const globalState = new FileMemento(path.join(resolvedStorage, "global-state.json"));
	const workspaceState = new FileMemento(
		path.join(resolvedStorage, workspaceStateFileName(currentWorkspacePath)),
	);
	const configStore = new PersistentConfigStore(path.join(resolvedStorage, "config.json"));
	const registeredCommands = new Map();
	const configEmitter = new ShimEventEmitter();
	const workspaceFoldersEmitter = new ShimEventEmitter();
	const openDocEmitter = new ShimEventEmitter();
	const closeDocEmitter = new ShimEventEmitter();
	const changeDocEmitter = new ShimEventEmitter();
	const saveDocEmitter = new ShimEventEmitter();
	const activeEditorEmitter = new ShimEventEmitter();
	const visibleEditorsEmitter = new ShimEventEmitter();
	const selectionEmitter = new ShimEventEmitter();
	const openTerminalEmitter = new ShimEventEmitter();
	const closeTerminalEmitter = new ShimEventEmitter();
	const activeTerminalEmitter = new ShimEventEmitter();
	const startShellExecEmitter = new ShimEventEmitter();
	const endShellExecEmitter = new ShimEventEmitter();
	const diagnosticsEmitter = new ShimEventEmitter();
	const diagnosticsMap = new Map();
	const openDocs = new Map();
	const contentProviders = new Map();
	const contentProviderSubs = new Map();
	const activeWatchers = new Set();
	const visibleEditors = [];
	let activeEditor = undefined;
	const activeTerminals = [];
	let activeTerminal = undefined;
	let untitledSeq = 0;
	let terminalSeq = 0;

	const createShimTextEditor = (doc, viewColumn = 1, initialSelection = null) => {
		let currentSelection = initialSelection
			? new ShimSelection(initialSelection.anchor ?? initialSelection.start, initialSelection.active ?? initialSelection.end)
			: new ShimSelection(0, 0, 0, 0);
		const editor = {
			document: doc,
			viewColumn,
			get selection() {
				return currentSelection;
			},
			set selection(next) {
				currentSelection = new ShimSelection(next.anchor ?? next.start, next.active ?? next.end);
				selectionEmitter.fire({ textEditor: editor, selections: [currentSelection], kind: undefined });
			},
			get selections() {
				return [currentSelection];
			},
			set selections(nextList) {
				if (Array.isArray(nextList) && nextList.length > 0) {
					const first = nextList[0];
					currentSelection = new ShimSelection(first.anchor ?? first.start, first.active ?? first.end);
					selectionEmitter.fire({ textEditor: editor, selections: [currentSelection], kind: undefined });
				}
			},
			options: { tabSize: 4, insertSpaces: true },
			visibleRanges: [new ShimRange(0, 0, Math.max(0, doc.lineCount - 1), 0)],
			edit: async (callback) => {
				const wsEdit = new ShimWorkspaceEdit();
				const builder = {
					replace: (loc, value) => {
						const range = loc instanceof ShimRange ? loc : new ShimRange(loc.start ?? loc, loc.end ?? loc);
						wsEdit.replace(doc.uri, range, value);
					},
					insert: (pos, value) => wsEdit.insert(doc.uri, pos, value),
					delete: (range) => wsEdit.delete(doc.uri, range),
				};
				callback(builder);
				return vscode.workspace.applyEdit(wsEdit);
			},
			setDecorations: () => {},
			revealRange: () => {},
		};
		return editor;
	};

	const docKeyForUri = (uri) => {
		const raw = typeof uri === "string" ? uri : uri?.scheme === "file" ? uri.fsPath : uri?.toString?.() || "";
		if (uri?.scheme && uri.scheme !== "file") return uri.toString();
		return normalizePosix(path.resolve(raw)).toLowerCase();
	};

	const emitFsWatcherEvent = (kind, fsPath) => {
		if (!fsPath) return;
		const uri = ShimUri.file(fsPath);
		for (const watcher of activeWatchers) {
			if (watcher.disposed) continue;
			if (kind === "create" && watcher.ignoreCreateEvents) continue;
			if (kind === "change" && watcher.ignoreChangeEvents) continue;
			if (kind === "delete" && watcher.ignoreDeleteEvents) continue;
			if (!matchesPattern(fsPath, watcher.globPattern, currentWorkspacePath)) continue;
			if (kind === "create") watcher.createEmitter.fire(uri);
			else if (kind === "change") watcher.changeEmitter.fire(uri);
			else if (kind === "delete") watcher.deleteEmitter.fire(uri);
		}
	};

	const registerOrGetDoc = (uri, text, options = {}) => {
		const key = docKeyForUri(uri);
		if (openDocs.has(key)) {
			return openDocs.get(key);
		}
		const doc = createShimTextDocument({
			uri,
			text,
			languageId: options.languageId,
			isUntitled: options.isUntitled,
			isDirty: options.isDirty,
			onSave: async (targetDoc, contentToSave) => {
				if (targetDoc.uri.scheme !== "file") return false;
				await vscode.workspace.fs.writeFile(targetDoc.uri, Buffer.from(contentToSave, "utf8"));
				targetDoc.__markSaved();
				saveDocEmitter.fire(targetDoc);
				return true;
			},
		});
		openDocs.set(key, doc);
		openDocEmitter.fire(doc);
		return doc;
	};

	const getWorkspaceFolders = () =>
		currentWorkspacePath
			? [
					{
						uri: ShimUri.file(currentWorkspacePath),
						name: path.basename(currentWorkspacePath),
						index: 0,
					},
			  ]
			: undefined;

	const context = {
		extensionPath,
		extensionUri: ShimUri.file(extensionPath),
		globalStoragePath: resolvedStorage,
		globalStorageUri: ShimUri.file(resolvedStorage),
		storagePath: resolvedStorage,
		storageUri: ShimUri.file(resolvedStorage),
		logPath: path.join(resolvedStorage, "logs"),
		logUri: ShimUri.file(path.join(resolvedStorage, "logs")),
		extensionMode: 1, // Production
		subscriptions: [],
		globalState,
		workspaceState,
		secrets: secretStorage,
		asAbsolutePath: (rel) => path.join(extensionPath, rel),
		extension: {
			id: "KairoIDE.roo-runtime",
			packageJSON: { name: "kairo-ai", version: "0.1.0", publisher: "KairoIDE" },
		},
	};

	const vscode = {
		context,
		Uri: ShimUri,
		EventEmitter: ShimEventEmitter,
		CancellationTokenSource: ShimCancellationTokenSource,
		Disposable: class Disposable {
			constructor(callOnDispose) {
				this._fn = callOnDispose;
			}
			dispose() {
				this._fn?.();
			}
			static from(...disposables) {
				return new Disposable(() => disposables.forEach((d) => d?.dispose?.()));
			}
		},
		ViewColumn: { Active: -1, Beside: -2, One: 1, Two: 2, Three: 3 },
		ExtensionMode: { Production: 1, Development: 2, Test: 3 },
		ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
		DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
		DiagnosticTag: { Unnecessary: 1, Deprecated: 2 },
		EndOfLine: { LF: 1, CRLF: 2 },
		UIKind: { Desktop: 1, Web: 2 },
		FileType: { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 },
		StatusBarAlignment: { Left: 1, Right: 2 },
		TextEditorRevealType: { Default: 0, InCenter: 1, InCenterIfOutsideViewport: 2, AtTop: 3 },
		DecorationRangeBehavior: { OpenOpen: 0, ClosedClosed: 1, OpenClosed: 2, ClosedOpen: 3 },
		OverviewRulerLane: { Left: 1, Center: 2, Right: 4, Full: 7 },
		Position: ShimPosition,
		Range: ShimRange,
		Selection: ShimSelection,
		TabInputText: class TabInputText {
			constructor(uri) {
				this.uri = uri;
			}
		},
		TabInputTextDiff: class TabInputTextDiff {
			constructor(original, modified) {
				this.original = original;
				this.modified = modified;
			}
		},
		CodeAction: class CodeAction {
			constructor(title, kind) {
				this.title = title;
				this.kind = kind;
			}
		},
		CancellationError: class CancellationError extends Error {
			constructor(message = "Canceled") {
				super(message);
				this.name = "CancellationError";
			}
		},
		LanguageModelTextPart: class LanguageModelTextPart {
			constructor(value) {
				this.value = value;
			}
		},
		LanguageModelToolCallPart: class LanguageModelToolCallPart {
			constructor(callId, name, input) {
				this.callId = callId;
				this.name = name;
				this.input = input;
			}
		},
		LanguageModelToolResultPart: class LanguageModelToolResultPart {
			constructor(callId, content) {
				this.callId = callId;
				this.content = content;
			}
		},
		LanguageModelChatMessage: class LanguageModelChatMessage {
			constructor(role, content, name) {
				this.role = role;
				this.content = content;
				this.name = name;
			}
			static User(content, name) {
				return new this(1, content, name);
			}
			static Assistant(content, name) {
				return new this(2, content, name);
			}
		},
		lm: {
			selectChatModels: async () => [],
			onDidChangeChatModels: () => ({ dispose: () => {} }),
			registerTool: () => ({ dispose: () => {} }),
		},
		CodeActionKind: Object.assign(
			class CodeActionKind {
				constructor(value) {
					this.value = value;
				}
				append(parts) {
					return new CodeActionKind(`${this.value}.${parts}`);
				}
				contains(other) {
					return other.value === this.value || other.value.startsWith(`${this.value}.`);
				}
			},
			{
				Empty: { value: "" },
				QuickFix: { value: "quickfix" },
				Refactor: { value: "refactor" },
				RefactorExtract: { value: "refactor.extract" },
				RefactorInline: { value: "refactor.inline" },
				RefactorRewrite: { value: "refactor.rewrite" },
				Source: { value: "source" },
				SourceOrganizeImports: { value: "source.organizeImports" },
				SourceFixAll: { value: "source.fixAll" },
			},
		),
		ThemeColor: class ThemeColor {
			constructor(id) {
				this.id = id;
			}
		},
		ThemeIcon: class ThemeIcon {
			constructor(id, color) {
				this.id = id;
				this.color = color;
			}
		},
		FileSystemError: class FileSystemError extends Error {
			constructor(messageOrUri, code = "Unknown") {
				super(typeof messageOrUri === "string" ? messageOrUri : String(messageOrUri));
				this.code = code;
			}
			static FileNotFound(msg) { return new FileSystemError(msg, "FileNotFound"); }
			static FileExists(msg) { return new FileSystemError(msg, "FileExists"); }
			static FileNotADirectory(msg) { return new FileSystemError(msg, "FileNotADirectory"); }
			static FileIsADirectory(msg) { return new FileSystemError(msg, "FileIsADirectory"); }
			static NoPermissions(msg) { return new FileSystemError(msg, "NoPermissions"); }
			static Unavailable(msg) { return new FileSystemError(msg, "Unavailable"); }
		},
		RelativePattern: class RelativePattern {
			constructor(base, pattern) {
				this.base = base;
				this.pattern = pattern;
			}
		},
		Diagnostic: class Diagnostic {
			constructor(range, message, severity = 0) {
				this.range = range;
				this.message = message;
				this.severity = severity;
			}
		},
		Location: class Location {
			constructor(uri, rangeOrPosition) {
				this.uri = uri;
				this.range = rangeOrPosition;
			}
		},
		TextEdit: class TextEdit {
			constructor(range, newText) {
				this.range = range instanceof ShimRange ? range : new ShimRange(range.start, range.end);
				this.newText = newText;
			}
			static replace(range, newText) { return new TextEdit(range, newText); }
			static insert(pos, newText) { return new TextEdit(new ShimRange(pos, pos), newText); }
			static delete(range) { return new TextEdit(range, ""); }
		},
		WorkspaceEdit: ShimWorkspaceEdit,
		env: {
			language: "en",
			appName: "Kairo IDE",
			appRoot: path.dirname(extensionPath),
			uriScheme: "kairo",
			machineId: "kairo-local",
			clipboard: {
				readText: async () => {
					if (!kairoTools?.env?.clipboardRead) {
						throw unsupported("env.clipboard.readText");
					}
					const res = await kairoTools.env.clipboardRead();
					return typeof res?.text === "string" ? res.text : "";
				},
				writeText: async (text) => {
					if (!kairoTools?.env?.clipboardWrite) {
						throw unsupported("env.clipboard.writeText");
					}
					await kairoTools.env.clipboardWrite(String(text ?? ""));
				},
			},
			openExternal: async (targetUri) => {
				if (!kairoTools?.env?.openExternal) {
					throw unsupported("env.openExternal");
				}
				const url = typeof targetUri === "string" ? targetUri : targetUri?.toString?.() ?? "";
				const res = await kairoTools.env.openExternal(url);
				return Boolean(res?.opened ?? true);
			},
		},
		workspace: {
			get workspaceFolders() {
				return getWorkspaceFolders();
			},
			getWorkspaceFolder(uri) {
				const folders = getWorkspaceFolders();
				if (!folders || folders.length === 0 || !uri) return undefined;
				const rawTarget =
					typeof uri === "string" ? uri : uri?.fsPath || uri?.path || "";
				if (!rawTarget) return undefined;
				const normTarget = normalizePosix(path.resolve(rawTarget));
				const targetCmp = process.platform === "win32" ? normTarget.toLowerCase() : normTarget;
				for (const folder of folders) {
					const normRoot = normalizePosix(path.resolve(folder.uri.fsPath)).replace(/\/+$/, "");
					const rootCmp = process.platform === "win32" ? normRoot.toLowerCase() : normRoot;
					if (targetCmp === rootCmp || targetCmp.startsWith(`${rootCmp}/`)) {
						return folder;
					}
				}
				return undefined;
			},
			get name() {
				return currentWorkspacePath ? path.basename(currentWorkspacePath) : undefined;
			},
			get textDocuments() {
				return Array.from(openDocs.values());
			},
			onDidChangeConfiguration: configEmitter.event,
			onDidChangeWorkspaceFolders: workspaceFoldersEmitter.event,
			onDidOpenTextDocument: openDocEmitter.event,
			onDidCloseTextDocument: closeDocEmitter.event,
			onDidChangeTextDocument: changeDocEmitter.event,
			onDidSaveTextDocument: saveDocEmitter.event,
			openTextDocument: async (uriOrPathOrOptions) => {
				if (
					uriOrPathOrOptions &&
					typeof uriOrPathOrOptions === "object" &&
					!(uriOrPathOrOptions instanceof ShimUri) &&
					!("scheme" in uriOrPathOrOptions)
				) {
					untitledSeq += 1;
					const untitledUri = new ShimUri("untitled", `Untitled-${untitledSeq}`);
					return registerOrGetDoc(untitledUri, uriOrPathOrOptions.content ?? "", {
						languageId: uriOrPathOrOptions.language || "plaintext",
						isUntitled: true,
						isDirty: Boolean(uriOrPathOrOptions.content),
					});
				}
				const uri =
					typeof uriOrPathOrOptions === "string"
						? uriOrPathOrOptions.includes("://")
							? ShimUri.parse(uriOrPathOrOptions)
							: ShimUri.file(uriOrPathOrOptions)
						: uriOrPathOrOptions;
				if (!uri || !uri.scheme) {
					throw new Error("INVALID_URI: Expected a valid URI or file path for openTextDocument.");
				}
				const existingKey = docKeyForUri(uri);
				if (openDocs.has(existingKey)) {
					return openDocs.get(existingKey);
				}
				if (uri.scheme !== "file" && uri.scheme !== "untitled") {
					const provider = contentProviders.get(uri.scheme);
					if (!provider || typeof provider.provideTextDocumentContent !== "function") {
						const err = new Error(`UNSUPPORTED_SCHEME: No TextDocumentContentProvider registered for scheme "${uri.scheme}".`);
						err.code = "UNSUPPORTED_SCHEME";
						throw err;
					}
					const virtualText = await provider.provideTextDocumentContent(uri);
					return registerOrGetDoc(uri, virtualText ?? "", { isUntitled: false, isDirty: false });
				}
				const buf = await vscode.workspace.fs.readFile(uri);
				return registerOrGetDoc(uri, Buffer.from(buf).toString("utf8"));
			},
			findFiles: async (include, exclude = null, maxResults = 1000, token = null) => {
				if (token?.isCancellationRequested) return [];
				const limit = Math.max(1, Math.min(5000, Number.isFinite(maxResults) ? Math.floor(maxResults) : 1000));
				const baseRoot =
					include && typeof include === "object" && include.base
						? typeof include.base === "string"
							? include.base
							: include.base?.fsPath || include.base?.uri?.fsPath
						: currentWorkspacePath;
				if (!baseRoot) return [];

				let rawFiles;
				if (kairoTools?.fs?.listFiles) {
					const res = await kairoTools.fs.listFiles(baseRoot, Math.min(5000, limit * 4));
					rawFiles = Array.isArray(res?.files) ? res.files : Array.isArray(res) ? res : [];
				} else {
					rawFiles = collectLocalFilesSafe(baseRoot, Math.min(5000, limit * 4), token);
				}

				const matches = [];
				for (const entry of rawFiles) {
					if (token?.isCancellationRequested || matches.length >= limit) break;
					const absPath = path.isAbsolute(entry) ? path.resolve(entry) : path.resolve(baseRoot, entry);
					if (include && !matchesPattern(absPath, include, baseRoot)) continue;
					if (exclude && matchesPattern(absPath, exclude, baseRoot)) continue;
					matches.push(ShimUri.file(absPath));
				}
				return matches;
			},
			asRelativePath: (pathOrUri) => {
				const target = typeof pathOrUri === "string" ? pathOrUri : pathOrUri?.fsPath || "";
				if (!currentWorkspacePath) return target;
				return path.relative(currentWorkspacePath, target).replace(/\\/g, "/");
			},
			getConfiguration: (section) => ({
				get: (key, defaultValue) => {
					const full = section ? `${section}.${key}` : key;
					return configStore.get(full, currentWorkspacePath, defaultValue);
				},
				has: (key) => configStore.has(section ? `${section}.${key}` : key, currentWorkspacePath),
				update: async (key, value, target = 1) => {
					const full = section ? `${section}.${key}` : key;
					configStore.set(full, value, target, currentWorkspacePath);
					configEmitter.fire({ affectsConfiguration: (s) => !s || full === s || full.startsWith(`${s}.`) });
				},
				inspect: (key) => configStore.inspect(section ? `${section}.${key}` : key, currentWorkspacePath),
			}),
			fs: {
				readFile: async (uri) => {
					const fsPath = typeof uri === "string" ? uri : uri?.fsPath;
					if (kairoTools?.fs) {
						const res = await kairoTools.fs.readFile(fsPath);
						return Buffer.from(res?.content ?? "", "utf8");
					}
					return fs.promises.readFile(fsPath);
				},
				writeFile: async (uri, content) => {
					const fsPath = typeof uri === "string" ? uri : uri?.fsPath;
					const text =
						typeof content === "string"
							? content
							: Buffer.from(content).toString("utf8");
					let existed = false;
					if (kairoTools?.fs) {
						try {
							const check = await kairoTools.fs.exists?.(fsPath);
							existed = Boolean(check?.exists ?? check);
						} catch {
							existed = false;
						}
						await kairoTools.fs.writeFile(fsPath, text);
					} else {
						existed = fs.existsSync(fsPath);
						await fs.promises.mkdir(path.dirname(fsPath), { recursive: true });
						await fs.promises.writeFile(fsPath, content);
					}
					emitFsWatcherEvent(existed ? "change" : "create", fsPath);
				},
				createDirectory: async (uri) => {
					const fsPath = typeof uri === "string" ? uri : uri?.fsPath;
					if (kairoTools?.fs) {
						try {
							await kairoTools.fs.createDirectory(fsPath);
						} catch (err) {
							if (err?.code === "ALREADY_EXISTS") {
								const meta = await kairoTools.fs.metadata(fsPath);
								if (meta?.isDirectory) return;
							}
							throw err;
						}
					} else {
						await fs.promises.mkdir(fsPath, { recursive: true });
					}
					emitFsWatcherEvent("create", fsPath);
				},
				delete: async (uri, options) => {
					const fsPath = typeof uri === "string" ? uri : uri?.fsPath;
					if (kairoTools?.fs) {
						const isDir = Boolean(options?.recursive);
						await kairoTools.fs.delete(fsPath, isDir, { approved: Boolean(options?.approved) });
					} else {
						await fs.promises.rm(fsPath, { recursive: Boolean(options?.recursive), force: false });
					}
					emitFsWatcherEvent("delete", fsPath);
				},
				rename: async (source, target) => {
					const oldPath = typeof source === "string" ? source : source?.fsPath;
					const newPath = typeof target === "string" ? target : target?.fsPath;
					if (kairoTools?.fs) {
						await kairoTools.fs.rename(oldPath, newPath);
					} else {
						await fs.promises.rename(oldPath, newPath);
					}
					emitFsWatcherEvent("delete", oldPath);
					emitFsWatcherEvent("create", newPath);
				},
				readDirectory: async (uri) => {
					const fsPath = typeof uri === "string" ? uri : uri?.fsPath;
					if (kairoTools?.fs) {
						const entries = await kairoTools.fs.readDirectory(fsPath);
						return (Array.isArray(entries) ? entries : []).map((entry) => [
							entry.name,
							entry.isDirectory ? 2 : 1,
						]);
					}
					const entries = await fs.promises.readdir(fsPath, { withFileTypes: true });
					return entries.map((e) => [e.name, e.isDirectory() ? 2 : 1]);
				},
				copy: async (source, target, options) => {
					const srcPath = typeof source === "string" ? source : source?.fsPath;
					const destPath = typeof target === "string" ? target : target?.fsPath;
					if (!srcPath || !destPath) {
						throw new Error("INVALID_URI: workspace.fs.copy requires valid source and target URIs.");
					}
					const overwrite = Boolean(options?.overwrite);
					if (kairoTools?.fs?.copy) {
						await kairoTools.fs.copy(srcPath, destPath, { overwrite });
						emitFsWatcherEvent("create", destPath);
						return;
					}
					if (!fs.existsSync(srcPath)) {
						throw vscode.FileSystemError.FileNotFound(srcPath);
					}
					if (!overwrite && fs.existsSync(destPath)) {
						throw vscode.FileSystemError.FileExists(destPath);
					}
					const srcResolved = path.resolve(srcPath);
					const destResolved = path.resolve(destPath);
					const stat = await fs.promises.lstat(srcResolved);
					if (stat.isDirectory()) {
						const rel = path.relative(srcResolved, destResolved);
						if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
							throw new Error("INVALID_OPERATION: Cannot copy a directory into itself.");
						}
						await fs.promises.cp(srcResolved, destResolved, { recursive: true, force: overwrite, errorOnExist: !overwrite });
					} else {
						await fs.promises.mkdir(path.dirname(destResolved), { recursive: true });
						await fs.promises.copyFile(srcResolved, destResolved);
					}
					emitFsWatcherEvent("create", destResolved);
				},
				stat: async (uri) => {
					const fsPath = typeof uri === "string" ? uri : uri?.fsPath;
					if (kairoTools?.fs) {
						const meta = await kairoTools.fs.metadata(fsPath);
						return {
							type: meta?.isDirectory ? 2 : 1,
							ctime: meta?.createdAt ?? meta?.modifiedAt ?? 0,
							mtime: meta?.modifiedAt ?? 0,
							size: meta?.size ?? 0,
						};
					}
					const s = await fs.promises.stat(fsPath);
					return { type: s.isDirectory() ? 2 : 1, ctime: s.ctimeMs, mtime: s.mtimeMs, size: s.size };
				},
			},
			applyEdit: async (edit) => {
				if (!edit || typeof edit.entries !== "function") {
					throw unsupported("workspace.applyEdit");
				}
				// Execute file operations through workspace.fs (WorkspaceGuard + approvals).
				if (Array.isArray(edit._fileOps)) {
					for (const op of edit._fileOps) {
						if (op.kind === "create") {
							const opts = op.options || {};
							if (opts.ignoreIfExists && !opts.overwrite) {
								try {
									await vscode.workspace.fs.stat(op.uri);
									continue;
								} catch {
									// proceed to create
								}
							}
							await vscode.workspace.fs.writeFile(op.uri, Buffer.from("", "utf8"));
						} else if (op.kind === "delete") {
							const opts = op.options || {};
							try {
								await vscode.workspace.fs.delete(op.uri, {
									recursive: Boolean(opts.recursive),
									approved: Boolean(opts.approved),
								});
							} catch (err) {
								if (opts.ignoreIfNotExists && err?.code === "NOT_FOUND") continue;
								throw err;
							}
						} else if (op.kind === "rename") {
							const opts = op.options || {};
							if (opts.ignoreIfExists && !opts.overwrite) {
								try {
									await vscode.workspace.fs.stat(op.newUri);
									continue;
								} catch {
									// proceed to rename
								}
							}
							await vscode.workspace.fs.rename(op.oldUri, op.newUri);
						}
					}
				}

				const entries = edit.entries();
				for (const [uriStr, edits] of entries) {
					const uri = ShimUri.parse(uriStr);
					const buf = await vscode.workspace.fs.readFile(uri);
					let lines = Buffer.from(buf).toString("utf8").split("\n");
					// Sort edits bottom-to-top so earlier offsets remain valid.
					const sorted = [...edits].sort((a, b) => {
						const lineDiff = (b.range?.start?.line ?? 0) - (a.range?.start?.line ?? 0);
						return lineDiff !== 0
							? lineDiff
							: (b.range?.start?.character ?? 0) - (a.range?.start?.character ?? 0);
					});
					for (const textEdit of sorted) {
						const sl = Math.max(0, Math.min(lines.length - 1, textEdit.range?.start?.line ?? 0));
						const sc = Math.max(0, textEdit.range?.start?.character ?? 0);
						const el = Math.max(sl, Math.min(lines.length - 1, textEdit.range?.end?.line ?? sl));
						const ec = Math.max(0, textEdit.range?.end?.character ?? (lines[el]?.length ?? 0));
						const prefix = (lines[sl] ?? "").slice(0, sc);
						const suffix = (lines[el] ?? "").slice(ec);
						const replacement = `${prefix}${textEdit.newText ?? ""}${suffix}`.split("\n");
						lines.splice(sl, el - sl + 1, ...replacement);
					}
					const nextText = lines.join("\n");
					await vscode.workspace.fs.writeFile(uri, Buffer.from(nextText, "utf8"));
					const doc = openDocs.get(docKeyForUri(uri));
					if (doc) {
						doc.__updateContent(nextText, false, true);
						changeDocEmitter.fire({ document: doc, contentChanges: [] });
					}
				}
				return true;
			},
			createFileSystemWatcher: (globPattern, ignoreCreateEvents = false, ignoreChangeEvents = false, ignoreDeleteEvents = false) => {
				const createEmitter = new ShimEventEmitter();
				const changeEmitter = new ShimEventEmitter();
				const deleteEmitter = new ShimEventEmitter();
				const watcher = {
					globPattern,
					ignoreCreateEvents: Boolean(ignoreCreateEvents),
					ignoreChangeEvents: Boolean(ignoreChangeEvents),
					ignoreDeleteEvents: Boolean(ignoreDeleteEvents),
					createEmitter,
					changeEmitter,
					deleteEmitter,
					disposed: false,
				};
				activeWatchers.add(watcher);
				return {
					ignoreCreateEvents: watcher.ignoreCreateEvents,
					ignoreChangeEvents: watcher.ignoreChangeEvents,
					ignoreDeleteEvents: watcher.ignoreDeleteEvents,
					onDidCreate: createEmitter.event,
					onDidChange: changeEmitter.event,
					onDidDelete: deleteEmitter.event,
					dispose: () => {
						if (watcher.disposed) return;
						watcher.disposed = true;
						activeWatchers.delete(watcher);
						createEmitter.dispose();
						changeEmitter.dispose();
						deleteEmitter.dispose();
					},
				};
			},
			registerTextDocumentContentProvider: (scheme, provider) => {
				if (!scheme || typeof scheme !== "string") {
					throw new Error("INVALID_SCHEME: registerTextDocumentContentProvider requires a non-empty scheme.");
				}
				contentProviders.set(scheme, provider);
				let sub = null;
				if (typeof provider?.onDidChange === "function") {
					sub = provider.onDidChange(async (uri) => {
						const doc = openDocs.get(docKeyForUri(uri));
						if (doc && typeof provider.provideTextDocumentContent === "function") {
							const updated = await provider.provideTextDocumentContent(uri);
							doc.__updateContent(updated ?? "", false, true);
							changeDocEmitter.fire({ document: doc, contentChanges: [] });
						}
					});
					contentProviderSubs.set(scheme, sub);
				}
				return {
					dispose: () => {
						if (contentProviders.get(scheme) === provider) {
							contentProviders.delete(scheme);
						}
						sub?.dispose?.();
						contentProviderSubs.delete(scheme);
					},
				};
			},
		},
		window: {
			createOutputChannel: (name) => new ShimOutputChannel(name, onLog),
			createTextEditorDecorationType: () => ({
				key: `kairo-deco-${Date.now()}-${Math.random().toString(36).slice(2)}`,
				dispose: () => {},
			}),
			registerWebviewViewProvider: (viewId, provider) => {
				onRegisterWebviewProvider?.(viewId, provider);
				return { dispose: () => {} };
			},
			registerUriHandler: () => ({ dispose: () => {} }),
			showInformationMessage: async (msg, ...rest) => {
				onLog?.(`[info] ${msg}`);
				if (!kairoTools?.ui?.showMessage) return undefined;
				const hasOpts = rest[0] && typeof rest[0] === "object" && !("title" in rest[0]);
				const opts = hasOpts ? rest[0] : {};
				const rawItems = hasOpts ? rest.slice(1) : rest;
				const labels = rawItems.map((item) => (typeof item === "string" ? item : String(item?.title ?? "")));
				const res = await kairoTools.ui.showMessage({
					level: "info",
					message: String(msg),
					modal: Boolean(opts.modal),
					detail: opts.detail,
					items: labels,
				});
				if (!res?.choice) return undefined;
				return rawItems.find((item) => (typeof item === "string" ? item : item?.title) === res.choice);
			},
			showWarningMessage: async (msg, ...rest) => {
				onLog?.(`[warn] ${msg}`);
				if (!kairoTools?.ui?.showMessage) return undefined;
				const hasOpts = rest[0] && typeof rest[0] === "object" && !("title" in rest[0]);
				const opts = hasOpts ? rest[0] : {};
				const rawItems = hasOpts ? rest.slice(1) : rest;
				const labels = rawItems.map((item) => (typeof item === "string" ? item : String(item?.title ?? "")));
				const res = await kairoTools.ui.showMessage({
					level: "warning",
					message: String(msg),
					modal: Boolean(opts.modal),
					detail: opts.detail,
					items: labels,
				});
				if (!res?.choice) return undefined;
				return rawItems.find((item) => (typeof item === "string" ? item : item?.title) === res.choice);
			},
			showErrorMessage: async (msg, ...rest) => {
				onLog?.(`[error] ${msg}`);
				if (!kairoTools?.ui?.showMessage) return undefined;
				const hasOpts = rest[0] && typeof rest[0] === "object" && !("title" in rest[0]);
				const opts = hasOpts ? rest[0] : {};
				const rawItems = hasOpts ? rest.slice(1) : rest;
				const labels = rawItems.map((item) => (typeof item === "string" ? item : String(item?.title ?? "")));
				const res = await kairoTools.ui.showMessage({
					level: "error",
					message: String(msg),
					modal: Boolean(opts.modal),
					detail: opts.detail,
					items: labels,
				});
				if (!res?.choice) return undefined;
				return rawItems.find((item) => (typeof item === "string" ? item : item?.title) === res.choice);
			},
			showOpenDialog: async (options = {}) => {
				if (!kairoTools?.ui?.showOpenDialog) {
					throw unsupported("window.showOpenDialog");
				}
				const payload = {
					title: options.title,
					defaultPath: options.defaultUri?.fsPath ?? options.defaultUri?.path,
					canSelectFolders: Boolean(options.canSelectFolders),
					canSelectMany: Boolean(options.canSelectMany),
					filters: options.filters,
				};
				const res = await kairoTools.ui.showOpenDialog(payload);
				if (!Array.isArray(res?.paths) || res.paths.length === 0) return undefined;
				return res.paths.map((p) => ShimUri.file(p));
			},
			showSaveDialog: async (options = {}) => {
				if (!kairoTools?.ui?.showSaveDialog) {
					throw unsupported("window.showSaveDialog");
				}
				const payload = {
					title: options.title,
					defaultPath: options.defaultUri?.fsPath ?? options.defaultUri?.path,
					filters: options.filters,
				};
				const res = await kairoTools.ui.showSaveDialog(payload);
				return res?.path ? ShimUri.file(res.path) : undefined;
			},
			showInputBox: async (options = {}) => {
				if (!kairoTools?.ui?.showInputBox) {
					throw unsupported("window.showInputBox");
				}
				const res = await kairoTools.ui.showInputBox({
					title: options.title,
					prompt: options.prompt,
					placeHolder: options.placeHolder,
					value: options.value ?? "",
					password: Boolean(options.password),
				});
				return typeof res?.value === "string" ? res.value : undefined;
			},
			showQuickPick: async (itemsOrPromise, options = {}) => {
				if (!kairoTools?.ui?.showQuickPick) {
					throw unsupported("window.showQuickPick");
				}
				const resolvedItems = await Promise.resolve(itemsOrPromise);
				const list = Array.isArray(resolvedItems) ? resolvedItems : [];
				const serialized = list.map((item) =>
					typeof item === "string"
						? { label: item }
						: { label: String(item?.label ?? ""), description: item?.description, detail: item?.detail },
				);
				const res = await kairoTools.ui.showQuickPick({
					title: options.title,
					placeHolder: options.placeHolder,
					canPickMany: Boolean(options.canPickMany),
					items: serialized,
				});
				if (options.canPickMany) {
					if (!Array.isArray(res?.selected)) return undefined;
					return res.selected
						.map((label) => list.find((item) => (typeof item === "string" ? item : item?.label) === label))
						.filter((item) => item !== undefined);
				}
				if (typeof res?.selected !== "string") return undefined;
				return list.find((item) => (typeof item === "string" ? item : item?.label) === res.selected);
			},
			withProgress: async (options, task) => {
				const cts = new ShimCancellationTokenSource();
				const title = typeof options?.title === "string" ? options.title : "";
				const progress = {
					report: (update) => {
						const msg = update?.message ? ` ${update.message}` : "";
						onLog?.(`[progress] ${title}${msg}`);
					},
				};
				try {
					return await task(progress, cts.token);
				} finally {
					cts.dispose();
				}
			},
			createStatusBarItem: (alignmentOrId, priority) => {
				const item = {
					id: typeof alignmentOrId === "string" ? alignmentOrId : undefined,
					alignment: typeof alignmentOrId === "number" ? alignmentOrId : 1,
					priority: typeof priority === "number" ? priority : 0,
					text: "",
					tooltip: undefined,
					command: undefined,
					visible: false,
					show() { item.visible = true; },
					hide() { item.visible = false; },
					dispose() { item.visible = false; },
				};
				return item;
			},
			createWebviewPanel: () => {
				throw unsupported("window.createWebviewPanel");
			},
			showTextDocument: async (docOrUri, columnOrOptions) => {
				const doc =
					docOrUri && typeof docOrUri === "object" && "getText" in docOrUri && "uri" in docOrUri
						? docOrUri
						: await vscode.workspace.openTextDocument(docOrUri);
				const viewColumn =
					typeof columnOrOptions === "number"
						? columnOrOptions
						: columnOrOptions?.viewColumn ?? 1;
				const initialSelection =
					typeof columnOrOptions === "object" ? columnOrOptions?.selection ?? null : null;

				if (kairoTools?.editor?.openFile && doc.uri?.scheme === "file") {
					await kairoTools.editor.openFile(doc.uri.fsPath);
				}

				const docKey = docKeyForUri(doc.uri);
				let editor = visibleEditors.find((e) => docKeyForUri(e.document.uri) === docKey);
				if (!editor) {
					editor = createShimTextEditor(doc, viewColumn, initialSelection);
					visibleEditors.push(editor);
					visibleEditorsEmitter.fire([...visibleEditors]);
				} else if (initialSelection) {
					editor.selection = initialSelection;
				}
				activeEditor = editor;
				activeEditorEmitter.fire(activeEditor);
				return editor;
			},
			createTerminal: (nameOrOptions) => {
				if (!kairoTools?.terminal?.create) {
					throw unsupported("window.createTerminal");
				}
				const opts =
					typeof nameOrOptions === "string"
						? { name: nameOrOptions }
						: { ...(nameOrOptions || {}) };
				terminalSeq += 1;
				const termName = opts.name || `Kairo Terminal ${terminalSeq}`;
				const explicitApproved = Boolean(opts.approved);
				let userApproved = explicitApproved;
				let sessionId = null;
				let createPromise = null;
				let disposed = false;
				let exitStatus = undefined;

				const requestTerminalApproval = async (detailText) => {
					if (userApproved) return true;
					if (!kairoTools?.ui?.showMessage) return false;
					const res = await kairoTools.ui.showMessage({
						level: "warning",
						modal: true,
						message: `Allow Kairo AI to use terminal "${termName}"?`,
						detail: detailText,
						items: ["Allow", "Deny"],
					});
					if (res?.choice === "Allow") {
						userApproved = true;
						return true;
					}
					return false;
				};

				const ensureCreated = async (detailText = "Kairo AI wants to create a terminal session inside your workspace.") => {
					if (disposed) {
						throw new Error("TERMINAL_DISPOSED: Terminal has already been disposed.");
					}
					if (sessionId) return sessionId;
					if (!createPromise) {
						createPromise = (async () => {
							const allowed = await requestTerminalApproval(detailText);
							if (!allowed) {
								const err = new Error("APPROVAL_REQUIRED: Terminal execution was not approved.");
								err.code = "APPROVAL_REQUIRED";
								throw err;
							}
							const createArgs = {};
							if (opts.cwd) {
								createArgs.cwd = typeof opts.cwd === "string" ? opts.cwd : opts.cwd.fsPath;
							}
							if (opts.shellPath) createArgs.executable = opts.shellPath;
							if (Array.isArray(opts.shellArgs)) createArgs.args = opts.shellArgs;
							const info = await kairoTools.terminal.create(createArgs, { approved: true });
							sessionId = info?.sessionId || info?.id || null;
							if (!sessionId) {
								throw new Error("TERMINAL_CREATE_FAILED: Native terminal did not return a sessionId.");
							}
							return info;
						})().catch((err) => {
							createPromise = null;
							throw err;
						});
					}
					await createPromise;
					return sessionId;
				};

				const getCwdUri = () => {
					const cwdPath = opts.cwd
						? typeof opts.cwd === "string"
							? opts.cwd
							: opts.cwd.fsPath
						: currentWorkspacePath;
					return cwdPath ? ShimUri.file(cwdPath) : undefined;
				};

				const createShellExecution = (commandLineText) => {
					const cmdText = String(commandLineText ?? "");
					const execution = {
						commandLine: { value: cmdText, isTrusted: false, confidence: 2 },
						cwd: getCwdUri(),
						async *read() {
							const sid = await ensureCreated(`Command: ${cmdText}`);
							let baseline = "";
							if (kairoTools?.terminal?.readOutput) {
								try {
									const snap = await kairoTools.terminal.readOutput(sid, 262_144);
									baseline = typeof snap?.output === "string" ? snap.output : typeof snap?.data === "string" ? snap.data : "";
								} catch {
									baseline = "";
								}
							}

							const payload = cmdText.endsWith("\n") ? cmdText : `${cmdText}\n`;
							await kairoTools.terminal.write(sid, payload, { approved: true });

							// Emit VSCE shell integration output-start marker so Roo begins streaming output.
							yield "\x1b]633;C\x07";

							if (!kairoTools?.terminal?.readOutput) {
								endShellExecEmitter.fire({ terminal, execution, exitCode: 0 });
								return;
							}

							let emitted = baseline;
							let seenOutput = false;
							let lastChangeAt = Date.now();
							let finalExitCode = 0;
							const startedAt = Date.now();
							const IDLE_SETTLE_MS = 2500;
							const MAX_WAIT_WITHOUT_OUTPUT_MS = 10_000;
							const MAX_EXEC_MS = 120_000;

							while (!disposed && Date.now() - startedAt < MAX_EXEC_MS) {
								await new Promise((r) => setTimeout(r, 250));
								if (disposed) break;
								let nextOutput = emitted;
								let snapStatus = null;
								try {
									const snap = await kairoTools.terminal.readOutput(sid, 262_144);
									nextOutput = typeof snap?.output === "string" ? snap.output : typeof snap?.data === "string" ? snap.data : emitted;
									snapStatus = snap?.status ?? null;
									if (typeof snap?.exitCode === "number") {
										finalExitCode = snap.exitCode;
									}
								} catch {
									break;
								}
								if (nextOutput.length > emitted.length) {
									const delta = nextOutput.startsWith(emitted)
										? nextOutput.slice(emitted.length)
										: nextOutput.slice(Math.max(0, emitted.length - 64));
									emitted = nextOutput;
									seenOutput = true;
									lastChangeAt = Date.now();
									if (delta.length > 0) {
										yield delta;
									}
								} else if (snapStatus === "exited") {
									break;
								} else if (seenOutput && Date.now() - lastChangeAt >= IDLE_SETTLE_MS) {
									break;
								} else if (!seenOutput && Date.now() - startedAt >= MAX_WAIT_WITHOUT_OUTPUT_MS) {
									break;
								}
							}
							endShellExecEmitter.fire({ terminal, execution, exitCode: finalExitCode });
						},
					};
					return execution;
				};

				const shellIntegration = {
					get cwd() {
						return getCwdUri();
					},
					executeCommand: (cmdOrExe) => {
						const cmdText =
							typeof cmdOrExe === "string"
								? cmdOrExe
								: String(cmdOrExe?.commandLine ?? cmdOrExe ?? "");
						const execution = createShellExecution(cmdText);
						startShellExecEmitter.fire({ terminal, execution });
						return execution;
					},
				};

				const terminal = {
					name: termName,
					creationOptions: opts,
					shellIntegration,
					get processId() {
						return ensureCreated().then(() => sessionId);
					},
					get exitStatus() {
						return exitStatus;
					},
					sendText: async (text, addNewLine = true) => {
						const sid = await ensureCreated(`Command: ${String(text)}`);
						const payload = addNewLine && !String(text).endsWith("\n") ? `${text}\n` : String(text);
						startShellExecEmitter.fire({ terminal, execution: { commandLine: { value: String(text) } } });
						await kairoTools.terminal.write(sid, payload, { approved: true });
						return true;
					},
					show: () => {
						activeTerminal = terminal;
						activeTerminalEmitter.fire(activeTerminal);
					},
					hide: () => {
						if (activeTerminal === terminal) {
							activeTerminal = undefined;
							activeTerminalEmitter.fire(undefined);
						}
					},
					dispose: async () => {
						if (disposed) return;
						disposed = true;
						const sid = sessionId;
						if (sid && kairoTools?.terminal?.kill) {
							try {
								await kairoTools.terminal.kill(sid);
							} catch {
								// Ignore kill errors during disposal if already exited.
							}
						}
						exitStatus = { code: 0, reason: 0 };
						const idx = activeTerminals.indexOf(terminal);
						if (idx !== -1) activeTerminals.splice(idx, 1);
						if (activeTerminal === terminal) {
							activeTerminal = activeTerminals[activeTerminals.length - 1];
							activeTerminalEmitter.fire(activeTerminal);
						}
						endShellExecEmitter.fire({ terminal, exitCode: 0 });
						closeTerminalEmitter.fire(terminal);
					},
				};

				activeTerminals.push(terminal);
				activeTerminal = terminal;
				openTerminalEmitter.fire(terminal);
				activeTerminalEmitter.fire(activeTerminal);
				return terminal;
			},
			get activeTextEditor() {
				return activeEditor;
			},
			get visibleTextEditors() {
				return [...visibleEditors];
			},
			get terminals() {
				return [...activeTerminals];
			},
			get activeTerminal() {
				return activeTerminal;
			},
			activeColorTheme: { kind: 2 }, // Dark
			onDidCloseTerminal: closeTerminalEmitter.event,
			onDidOpenTerminal: openTerminalEmitter.event,
			onDidChangeActiveTerminal: activeTerminalEmitter.event,
			onDidStartTerminalShellExecution: startShellExecEmitter.event,
			onDidEndTerminalShellExecution: endShellExecEmitter.event,
			onDidChangeActiveTextEditor: activeEditorEmitter.event,
			onDidChangeVisibleTextEditors: visibleEditorsEmitter.event,
			onDidChangeTextEditorSelection: selectionEmitter.event,
			onDidChangeActiveColorTheme: () => ({ dispose: () => {} }),
			tabGroups: {
				all: [],
				activeTabGroup: { tabs: [] },
				onDidChangeTabs: () => ({ dispose: () => {} }),
				close: async () => true,
			},
		},
		commands: {
			registerCommand: (command, callback) => {
				registeredCommands.set(command, callback);
				return { dispose: () => registeredCommands.delete(command) };
			},
			executeCommand: async (command, ...args) => {
				if (registeredCommands.has(command)) {
					return registeredCommands.get(command)(...args);
				}
				if (command === "vscode.open") {
					const target = args[0];
					if (!target) {
						throw new Error("INVALID_URI: vscode.open requires a target URI.");
					}
					return vscode.window.showTextDocument(target, args[1]);
				}
				if (command === "vscode.diff") {
					const [leftUri, rightUri, title] = args;
					if (!leftUri || !rightUri) {
						throw new Error("INVALID_URI: vscode.diff requires left and right URIs.");
					}
					// Resolve both documents (supports virtual schemes registered by Roo).
					const leftDoc = await vscode.workspace.openTextDocument(leftUri);
					const rightDoc = await vscode.workspace.openTextDocument(rightUri);
					if (kairoTools?.editor?.openFile && rightDoc.uri?.scheme === "file") {
						await kairoTools.editor.openFile(rightDoc.uri.fsPath);
					}
					const editor = await vscode.window.showTextDocument(rightDoc);
					return { opened: true, title: title ?? null, leftUri: leftDoc.uri, rightUri: rightDoc.uri, editor };
				}
				throw unsupported(`commands.executeCommand(${command})`);
			},
			getCommands: async () => Array.from(new Set([...registeredCommands.keys(), "vscode.open", "vscode.diff"])),
		},
		languages: {
			registerCodeActionsProvider: () => ({ dispose: () => {} }),
			getDiagnostics: (uri) => {
				if (uri) {
					return diagnosticsMap.get(docKeyForUri(uri)) ?? [];
				}
				return Array.from(diagnosticsMap.entries()).map(([key, list]) => [ShimUri.file(key), list]);
			},
			onDidChangeDiagnostics: diagnosticsEmitter.event,
		},
		extensions: {
			all: [],
			getExtension: () => undefined,
			onDidChange: () => ({ dispose: () => {} }),
		},
		__kairoSetWorkspace(newPath) {
			const previous = currentWorkspacePath;
			const next = newPath || null;
			if (previous === next) return;
			const removed = previous
				? [{ uri: ShimUri.file(previous), name: path.basename(previous), index: 0 }]
				: [];
			const added = next
				? [{ uri: ShimUri.file(next), name: path.basename(next), index: 0 }]
				: [];
			currentWorkspacePath = next;
			workspaceState.__switchFile(
				path.join(resolvedStorage, workspaceStateFileName(currentWorkspacePath)),
			);
			// Close stale file-backed documents belonging to the previous workspace.
			for (const [key, doc] of openDocs.entries()) {
				if (doc.uri?.scheme === "file") {
					doc.__markClosed();
					openDocs.delete(key);
					closeDocEmitter.fire(doc);
				}
			}
			workspaceFoldersEmitter.fire({ added, removed });
		},
		__kairoNotifyFsEvent(kind, fsPath) {
			emitFsWatcherEvent(kind, fsPath);
		},
		__kairoNotifyDocumentChange(uriOrPath, nextText, isDirty = true) {
			const uri = typeof uriOrPath === "string" ? ShimUri.file(uriOrPath) : uriOrPath;
			const key = docKeyForUri(uri);
			const existing = openDocs.get(key);
			if (existing) {
				existing.__updateContent(nextText, isDirty, true);
				changeDocEmitter.fire({ document: existing, contentChanges: [] });
				return existing;
			}
			return registerOrGetDoc(uri, nextText, { isDirty });
		},
		__kairoNotifyDocumentSave(uriOrPath) {
			const uri = typeof uriOrPath === "string" ? ShimUri.file(uriOrPath) : uriOrPath;
			const existing = openDocs.get(docKeyForUri(uri));
			if (existing) {
				existing.__markSaved();
				saveDocEmitter.fire(existing);
			}
		},
		__kairoNotifyDocumentClose(uriOrPath) {
			const uri = typeof uriOrPath === "string" ? ShimUri.file(uriOrPath) : uriOrPath;
			const key = docKeyForUri(uri);
			const existing = openDocs.get(key);
			if (existing) {
				existing.__markClosed();
				openDocs.delete(key);
				closeDocEmitter.fire(existing);
			}
		},
		__kairoSetConfig(section, values, target = 1) {
			if (!values || typeof values !== "object") return;
			for (const [k, v] of Object.entries(values)) {
				const full = section ? `${section}.${k}` : k;
				configStore.set(full, v, target, currentWorkspacePath);
			}
			configEmitter.fire({ affectsConfiguration: (s) => !s || s === section || String(section).startsWith(`${s}.`) });
		},
		__kairoSyncActiveEditor(snapshot) {
			if (!snapshot || !snapshot.path) {
				activeEditor = undefined;
				activeEditorEmitter.fire(undefined);
				return undefined;
			}
			const uri = ShimUri.file(snapshot.path);
			const key = docKeyForUri(uri);
			let doc = openDocs.get(key);
			if (doc) {
				if (typeof snapshot.content === "string") {
					doc.__updateContent(snapshot.content, Boolean(snapshot.isDirty), false);
				}
			} else {
				doc = registerOrGetDoc(uri, snapshot.content ?? "", { isDirty: Boolean(snapshot.isDirty) });
			}
			let editor = visibleEditors.find((e) => docKeyForUri(e.document.uri) === key);
			if (!editor) {
				editor = createShimTextEditor(doc, 1);
				visibleEditors.push(editor);
				visibleEditorsEmitter.fire([...visibleEditors]);
			}
			if (snapshot.cursorPosition && typeof snapshot.cursorPosition.line === "number") {
				const line = Math.max(0, snapshot.cursorPosition.line - 1);
				const ch = Math.max(0, (snapshot.cursorPosition.column ?? 1) - 1);
				editor.selection = new ShimSelection(line, ch, line, ch);
			}
			activeEditor = editor;
			activeEditorEmitter.fire(activeEditor);
			return editor;
		},
		__kairoSetDiagnostics(uriOrPath, diagnostics) {
			const uri = typeof uriOrPath === "string" ? ShimUri.file(uriOrPath) : uriOrPath;
			const key = docKeyForUri(uri);
			if (!Array.isArray(diagnostics) || diagnostics.length === 0) {
				diagnosticsMap.delete(key);
			} else {
				diagnosticsMap.set(key, diagnostics);
			}
			diagnosticsEmitter.fire({ uris: [uri] });
		},
		__kairoDispose() {
			for (const sub of context.subscriptions) {
				try {
					sub?.dispose?.();
				} catch {
					// ignore dispose errors
				}
			}
			context.subscriptions.length = 0;
			for (const sub of contentProviderSubs.values()) {
				try {
					sub?.dispose?.();
				} catch {
					// ignore dispose errors
				}
			}
			contentProviderSubs.clear();
			contentProviders.clear();
			for (const watcher of activeWatchers) {
				watcher.disposed = true;
				watcher.createEmitter.dispose();
				watcher.changeEmitter.dispose();
				watcher.deleteEmitter.dispose();
			}
			activeWatchers.clear();
			visibleEditors.length = 0;
			activeEditor = undefined;
			activeTerminals.length = 0;
			activeTerminal = undefined;
			openDocs.clear();
			configEmitter.dispose();
			workspaceFoldersEmitter.dispose();
			openDocEmitter.dispose();
			closeDocEmitter.dispose();
			changeDocEmitter.dispose();
			saveDocEmitter.dispose();
			activeEditorEmitter.dispose();
			visibleEditorsEmitter.dispose();
			selectionEmitter.dispose();
			openTerminalEmitter.dispose();
			closeTerminalEmitter.dispose();
			activeTerminalEmitter.dispose();
			startShellExecEmitter.dispose();
			endShellExecEmitter.dispose();
			diagnosticsEmitter.dispose();
			diagnosticsMap.clear();
			registeredCommands.clear();
		},
	};

	return vscode;
}
