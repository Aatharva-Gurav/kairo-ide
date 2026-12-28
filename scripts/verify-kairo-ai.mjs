/**
 * Verifies standalone Kairo AI UI build outputs exist and are non-empty before
 * Kairo IDE's frontend build / Tauri packaging runs.
 */
import fs from "node:fs";
import path from "node:path";

const kairoAiDir = path.resolve(process.cwd(), "public", "kairo-ai");
const requiredFiles = [
	"index.html",
	path.join("assets", "index.js"),
	path.join("assets", "index.css"),
];

const missing = [];
for (const rel of requiredFiles) {
	const full = path.join(kairoAiDir, rel);
	if (!fs.existsSync(full)) {
		missing.push(`${rel} (missing)`);
		continue;
	}
	const stat = fs.statSync(full);
	if (!stat.isFile() || stat.size === 0) {
		missing.push(`${rel} (empty or not a file)`);
	}
}

if (missing.length > 0) {
	console.error(
		`[verify:kairo-ai] Missing required Kairo AI UI assets in "${kairoAiDir}":\n  - ${missing.join("\n  - ")}`,
	);
	process.exit(1);
}

console.log(`[verify:kairo-ai] Verified ${requiredFiles.length} required Kairo AI UI assets in "${kairoAiDir}".`);
