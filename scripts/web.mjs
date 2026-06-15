#!/usr/bin/env node
/**
 * @file web.mjs
 * @description Dispatcher for `web:react|web:next` and `build:react|build:next`.
 *   argv: [node, web.mjs, mode, framework, ...passthrough]
 *     mode = "dev" | "build", framework = "--react" | "--next"
 */

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

/* Node 20.12+ refuses to spawn npm.cmd without `shell: true` (CVE-2024-27980).
 * On Windows we go through cmd.exe; passthrough args from `npm run ... -- <args>`
 * are validated against a strict character allowlist below to keep shell
 * metacharacters out of the cmd.exe command line. */
const IS_WIN = process.platform === "win32";

/* Allow alphanumerics, `_`, `-`, `+`, `=`, `:`, `.`, `@`, `,`, `/`, `\`. Covers
 * flags (`--react`, `--port=5174`), numbers (`42`), addresses (`0xAbC...123`),
 * paths, etc. Rejects shell metacharacters: & | < > ^ % ( ) " ! \r \n. */
const SAFE_ARG = /^[\w\-+=:.@,/\\]*$/;
function assertSafeArgs(args) {
    for (const a of args) {
        if (!SAFE_ARG.test(a)) {
            console.error(`[web] refusing arg with disallowed character: ${JSON.stringify(a)}`);
            console.error(`[web] only alphanumerics, _ - + = : . @ , / \\ are accepted in passthrough args.`);
            process.exit(1);
        }
    }
}

function usage(code = 1) {
    console.log(
        [
            "Usage:",
            "  npm run web:react      # Vite + React dev server (port 5173)",
            "  npm run web:next       # Next.js dev server (port 5173)",
            "  npm run build:react    # Vite production build",
            "  npm run build:next     # Next.js production build",
        ].join("\n"),
    );
    process.exit(code);
}

const [, , mode, framework, ...rest] = process.argv;

if (mode !== "dev" && mode !== "build") usage();

let workspace;
switch (framework) {
    case "--react":
        workspace = resolve(ROOT, "frontend-react");
        break;
    case "--next":
        workspace = resolve(ROOT, "frontend-next");
        break;
    default:
        usage();
}

assertSafeArgs(rest);
const script = mode === "build" ? "build" : "dev";
const args = ["run", script, "--", ...rest];
const result = spawnSync("npm", args, { cwd: workspace, stdio: "inherit", shell: IS_WIN });

if (result.error) {
    console.error(`[web] failed to spawn npm: ${result.error.message}`);
    process.exit(1);
}
process.exit(result.status ?? 0);
