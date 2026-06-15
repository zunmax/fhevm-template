/**
 * @file common.ts
 * @description Shared Node-side setup. Loads root .env, builds the FHEVM `/node` SDK instance, wires an ethers signer and the ConfidentialCounter contract.
 */

import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";
import {
  createInstance,
  SepoliaConfig,
  MainnetConfig,
} from "@zama-fhe/relayer-sdk/node";
import type { FhevmInstance } from "@zama-fhe/relayer-sdk/node";
import {
  ConfidentialCounterABI,
  ConfidentialCounterAddress,
  ConfidentialCounterChainId,
} from "./generated/ConfidentialCounter.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(__dirname, "../../.env") });

const REQUIRED_ENV = ["PRIVATE_KEY"] as const;
for (const key of REQUIRED_ENV) {
  if (!process.env[key]) {
    throw new Error(`Missing env var: ${key}. Copy .env.example → .env first.`);
  }
}

export const PRIVATE_KEY = process.env.PRIVATE_KEY as string;

/* The deployed-to chain wins. The generated module records the chainId Path A/B
 * wrote on the last real deploy, so the Node CLI matches whatever is on-chain.
 * Cast to number because the generated literal narrows to whichever chain was
 * deployed last and TS would reject a same-type comparison otherwise. */
const isMainnet = (ConfidentialCounterChainId as number) === 1;
const RPC_URL_RAW = isMainnet ? process.env.MAINNET_RPC_URL : process.env.RPC_URL;
if (!RPC_URL_RAW) {
  throw new Error(
    isMainnet
      ? "Missing env var: MAINNET_RPC_URL. The generated contract is on chainId 1."
      : "Missing env var: RPC_URL. Copy .env.example → .env first.",
  );
}
export const RPC_URL = RPC_URL_RAW;

export const provider = new ethers.JsonRpcProvider(RPC_URL);
export const wallet = new ethers.Wallet(PRIVATE_KEY, provider);

export const contract = new ethers.Contract(
  ConfidentialCounterAddress,
  ConfidentialCounterABI as unknown as ethers.InterfaceAbi,
  wallet,
);

export const CONTRACT_ADDRESS = ConfidentialCounterAddress;

let _instance: FhevmInstance | null = null;
export async function getInstance(): Promise<FhevmInstance> {
  if (_instance) return _instance;
  if (isMainnet) {
    /* Zama mainnet relayer is authenticated. Server-side is the ONLY safe place
     * for the raw key; never let it reach a browser bundle. */
    const apiKey = process.env.ZAMA_FHEVM_API_KEY?.trim();
    if (!apiKey || apiKey === "your_zama_relayer_api_key") {
      throw new Error(
        "Missing env var: ZAMA_FHEVM_API_KEY. Apply at https://forms.gle/jq84zEek1oiv3kBz9 and set it in .env.",
      );
    }
    /* trim() only strips outer whitespace; an internal space from a paste artifact
     * survives and ships upstream as a malformed key, producing silent 401s. */
    if (/\s/.test(apiKey)) {
      throw new Error(
        "ZAMA_FHEVM_API_KEY contains internal whitespace - paste artifact? Re-copy the key without leading/trailing newlines or embedded spaces.",
      );
    }
    _instance = await createInstance({
      ...MainnetConfig,
      network: RPC_URL,
      auth: { __type: "ApiKeyHeader", value: apiKey },
    });
  } else {
    _instance = await createInstance({
      ...SepoliaConfig,
      network: RPC_URL,
    });
  }
  return _instance;
}

export function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
