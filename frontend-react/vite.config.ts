/**
 * @file vite.config.ts
 * @description Vite config. COOP/COEP for the relayer SDK's SharedArrayBuffer, Node polyfills for wagmi/viem.
 */

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";

export default defineConfig({
  envDir: "..",
  plugins: [
    react(),
    nodePolyfills({
      globals: { Buffer: true },
    }),
  ],
  server: {
    port: 5173,
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless",
    },
  },
  preview: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless",
    },
  },
  /* Excluded from pre-bundling: the SDK loads WASM via `new URL(..., import.meta.url)`
   * which Vite's dep optimizer rewrites to a path that returns the SPA HTML fallback. */
  optimizeDeps: {
    exclude: ["@zama-fhe/relayer-sdk"],
  },
  worker: {
    format: "es",
  },
});
