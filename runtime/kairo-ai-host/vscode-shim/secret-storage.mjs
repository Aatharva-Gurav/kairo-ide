/**
 * Modified for Kairo IDE from Roo Code packages/vscode-shim (Apache-2.0)
 * Base commit: b867ec9145750d0ae1ff7f02d35406e9bf2a0b16
 *
 * Replaces upstream plaintext FileSecretStorage (secrets.json) with a
 * protocol-backed secret store bridged to Kairo's Rust supervisor.
 * Never persists secrets in plaintext JSON or logs secret values.
 */
import { EventEmitter } from "node:events";

export class BridgeSecretStorage {
	#requestSecret;
	#emitter = new EventEmitter();
	#available = true;

	/**
	 * @param {(op: "get" | "store" | "delete", key: string, value?: string) => Promise<{ ok: boolean, value?: string | null, error?: string }>} requestSecret
	 */
	constructor(requestSecret) {
		this.#requestSecret = requestSecret;
	}

	async get(key) {
		if (typeof key !== "string" || key.trim().length === 0) {
			throw new Error("INVALID_SECRET_KEY: Secret key must be a non-empty string.");
		}
		const res = await this.#requestSecret("get", key);
		if (!res || !res.ok) {
			this.#available = false;
			throw new Error(res?.error || "SECRET_STORAGE_UNAVAILABLE: Failed to retrieve secret.");
		}
		return typeof res.value === "string" ? res.value : undefined;
	}

	async store(key, value) {
		if (typeof key !== "string" || key.trim().length === 0) {
			throw new Error("INVALID_SECRET_KEY: Secret key must be a non-empty string.");
		}
		if (typeof value !== "string") {
			throw new Error("INVALID_SECRET_VALUE: Secret value must be a string.");
		}
		const res = await this.#requestSecret("store", key, value);
		if (!res || !res.ok) {
			this.#available = false;
			throw new Error(res?.error || "SECRET_STORAGE_UNAVAILABLE: Failed to store secret.");
		}
		this.#emitter.emit("change", { key });
	}

	async delete(key) {
		if (typeof key !== "string" || key.trim().length === 0) {
			throw new Error("INVALID_SECRET_KEY: Secret key must be a non-empty string.");
		}
		const res = await this.#requestSecret("delete", key);
		if (!res || !res.ok) {
			this.#available = false;
			throw new Error(res?.error || "SECRET_STORAGE_UNAVAILABLE: Failed to delete secret.");
		}
		this.#emitter.emit("change", { key });
	}

	get onDidChange() {
		return (listener) => {
			this.#emitter.on("change", listener);
			return { dispose: () => this.#emitter.off("change", listener) };
		};
	}

	get isAvailable() {
		return this.#available;
	}
}
