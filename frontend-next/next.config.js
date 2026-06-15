/**
 * @file next.config.js
 * @description Next 15 config for the FHEVM dApp: COOP/COEP for SharedArrayBuffer
 *   (credentialless to keep RainbowKit/WalletConnect iframes), `asyncWebAssembly`
 *   for SDK WASM, and `transpilePackages` for the relayer-sdk web build.
 */

import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* Bridge VITE_* -> NEXT_PUBLIC_* so the root .env works for both frontends. */
dotenv.config({ path: path.resolve(__dirname, "..", ".env") });
for (const key of Object.keys(process.env)) {
    if (key.startsWith("VITE_")) {
        const aliased = "NEXT_PUBLIC_" + key.slice(5);
        if (process.env[aliased] === undefined) {
            process.env[aliased] = process.env[key];
        }
    }
}

/** @type {import('next').NextConfig} */
const config = {
    reactStrictMode: true,
    /* Pin tracing root so Next doesn't walk up to a parent lockfile. */
    outputFileTracingRoot: path.resolve(__dirname, ".."),
    transpilePackages: ["@zama-fhe/relayer-sdk"],
    async headers() {
        return [
            {
                source: "/(.*)",
                headers: [
                    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
                    /* `credentialless` keeps RainbowKit/WalletConnect iframes alive. */
                    { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
                ],
            },
        ];
    },
    webpack: (cfg) => {
        cfg.experiments = { ...(cfg.experiments ?? {}), asyncWebAssembly: true, layers: true };
        /* Stub Node-only modules viem/wagmi reach for in the browser bundle. */
        cfg.resolve.fallback = { ...(cfg.resolve.fallback ?? {}), fs: false, net: false, tls: false };
        return cfg;
    },
};

export default config;
