/**
 * @file vite-env.d.ts
 * @description Ambient TypeScript declarations for Vite-specific `import.meta.env` keys.
 */

interface ImportMetaEnv {
  readonly VITE_WALLETCONNECT_PROJECT_ID: string;
  readonly VITE_CONTRACT_ADDRESS: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
