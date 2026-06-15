/**
 * @file lib/wagmi.ts
 * @description wagmi + RainbowKit config. Custom transports because wagmi's
 *   default mainnet RPC (`eth.merkle.io`) blocks browser CORS. Override via
 *   `VITE_MAINNET_RPC_URL` / `VITE_SEPOLIA_RPC_URL`.
 */

import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { http } from "wagmi";
import { mainnet, sepolia } from "wagmi/chains";

const WALLETCONNECT_PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;

const MAINNET_RPC_URL =
  process.env.NEXT_PUBLIC_MAINNET_RPC_URL ||
  "https://ethereum-rpc.publicnode.com";
const SEPOLIA_RPC_URL =
  process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ||
  "https://ethereum-sepolia-rpc.publicnode.com";

if (!WALLETCONNECT_PROJECT_ID) {
  console.warn(
    "[wagmi] NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is not defined. " +
      "WalletConnect-based connectors will fail to initialize. " +
      "Obtain a project ID at https://cloud.walletconnect.com and set it in .env.",
  );
}

export const config = getDefaultConfig({
  appName: "Confidential Counter",
  projectId: WALLETCONNECT_PROJECT_ID || "YOUR_PROJECT_ID",
  chains: [sepolia, mainnet],
  transports: {
    [mainnet.id]: http(MAINNET_RPC_URL),
    [sepolia.id]: http(SEPOLIA_RPC_URL),
  },
});
