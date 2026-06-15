#!/usr/bin/env node
/**
 * @file run-node.mjs
 * @description Cross-platform launcher for the scripts-node workspace's npm scripts.
 *   argv: [node, run-node.mjs, scriptName, ...passthrough]
 */

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

/* Node 20.12+ refuses to spawn npm.cmd without `shell: true` (CVE-2024-27980).
 * On Windows we route through cmd.exe; passthrough args are validated against a
 * strict allowlist so shell metacharacters cannot slip into the command line. */
const IS_WIN = process.platform === "win32";

/* Allow alphanumerics + a small set of structural chars (paths, flags, hex). */
const SAFE_ARG = /^[\w\-+=:.@,/\\]*$/;

const [, , script, ...rest] = process.argv;
if (!script) {
    console.error("usage: node scripts/run-node.mjs <script-name> [args...]");
    process.exit(1);
}
for (const a of rest) {
    if (!SAFE_ARG.test(a)) {
        console.error(`[run-node] refusing arg with disallowed character: ${JSON.stringify(a)}`);
        console.error(`[run-node] only alphanumerics, _ - + = : . @ , / \\ are accepted in passthrough args.`);
        process.exit(1);
    }
}

const result = spawnSync("npm", ["run", script, "--", ...rest], {
    cwd: resolve(ROOT, "scripts-node"),
    stdio: "inherit",
    shell: IS_WIN,
});

if (result.error) {
    console.error(`[run-node] failed to spawn npm: ${result.error.message}`);
    process.exit(1);
}
process.exit(result.status ?? 0);
