#!/usr/bin/env node
/**
 * @file setup.mjs
 * @description One-time setup: install root + scripts-node + proxy deps and compile contracts.
 */

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

/* CVE-2024-27980: Node 20.12+ requires `shell: true` to spawn .cmd shims on
 * Windows. Args here are constants, so no shell-injection surface. */
const IS_WIN = process.platform === "win32";
const SPAWN_OPTS = { stdio: "inherit", shell: IS_WIN };
const NPM = "npm";
const NPX = "npx";

function checkNodeVersion() {
    const major = Number(process.versions.node.split(".")[0]);
    if (major < 20) {
        console.error(
            `ERROR: Node ${process.version} detected; this template requires Node 20+.\n` +
                `       Install via https://nodejs.org/ or "nvm install 20".`,
        );
        process.exit(1);
    }
}

function run(label, bin, args, cwd) {
    console.log(`\n[setup] ${label}`);
    console.log(`        $ ${bin} ${args.join(" ")}  (cwd: ${cwd})`);
    const result = spawnSync(bin, args, { ...SPAWN_OPTS, cwd });
    if (result.error) {
        console.error(`[setup] failed to spawn ${bin}: ${result.error.message}`);
        process.exit(1);
    }
    if (result.status !== 0) {
        console.error(`[setup] command failed with exit code ${result.status}`);
        process.exit(result.status ?? 1);
    }
}

function maybeInstall(label, dir) {
    if (!existsSync(resolve(dir, "package.json"))) {
        console.log(`[setup] skip ${label} (no package.json at ${dir})`);
        return;
    }
    run(label, NPM, ["install"], dir);
}

checkNodeVersion();

run("[1/4] Installing workspace dependencies (contracts + frontend-react + frontend-next)...", NPM, ["install"], ROOT);
maybeInstall("[2/4] Installing scripts-node dependencies...", resolve(ROOT, "scripts-node"));
maybeInstall("[3/4] Installing proxy dependencies...", resolve(ROOT, "proxy"));
run("[4/4] Compiling contracts...", NPX, ["hardhat", "compile"], resolve(ROOT, "contracts"));

console.log(
    [
        "",
        "Setup complete.",
        "",
        "Next steps",
        "----------",
        "1. Create the single root .env (Hardhat, scripts-node, and Vite all read from it):",
        "     cp .env.example .env",
        "     # fill PRIVATE_KEY, RPC_URL, ETHERSCAN_API_KEY, VITE_WALLETCONNECT_PROJECT_ID",
        "",
        "2. Mock-network tests:",
        "     npm run test",
        "",
        "3. Deploy to Sepolia (auto-syncs ABI + address into both frontends + scripts-node):",
        "     npm run deploy:sepolia",
        "",
        "4. Launch the /web dApp (pick a framework):",
        "     npm run web:react           # Vite + React on http://localhost:5173",
        "     npm run web:next            # Next.js on http://localhost:5173",
        "",
        "5. Or run a /node script:",
        "     npm run node:encrypt -- 42",
        "     npm run node:user-decrypt",
        "     npm run node:public-decrypt -- 0xAbC...123",
        "",
        "6. For MAINNET in the browser, also run the relayer proxy in a second shell:",
        "     npm run proxy",
        "     # then set VITE_RELAYER_PROXY_URL=http://localhost:8787/relayer/v1 in .env",
    ].join("\n"),
);
