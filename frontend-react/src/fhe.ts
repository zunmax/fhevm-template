/**
 * @file fhe.ts
 * @description Browser FHEVM SDK (@zama-fhe/relayer-sdk/web): instance cache, encrypt helper, and decrypt helpers bound to ConfidentialCounter.
 */

import {
  createInstance,
  initSDK,
  SepoliaConfig,
  MainnetConfig,
} from "@zama-fhe/relayer-sdk/web";
import type { FhevmInstance } from "@zama-fhe/relayer-sdk/web";
import { CONTRACT_ADDRESS, CONTRACT_CHAIN_ID } from "./contract";

function bytesToHex(u8: Uint8Array): `0x${string}` {
  let out = "0x";
  for (const b of u8) out += b.toString(16).padStart(2, "0");
  return out as `0x${string}`;
}

export function txUrl(txHash: string, chainId = 11155111): string {
  switch (chainId) {
    case 1:
      return `https://etherscan.io/tx/${txHash}`;
    case 11155111:
    default:
      return `https://sepolia.etherscan.io/tx/${txHash}`;
  }
}

type CreateInstanceConfig = Parameters<typeof createInstance>[0];

const SEPOLIA_FALLBACK_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const MAINNET_FALLBACK_RPC = "https://ethereum-rpc.publicnode.com";

function getInjectedProvider(): CreateInstanceConfig["network"] | undefined {
  if (typeof window === "undefined") return undefined;
  const eth = (window as Window & { ethereum?: unknown }).ethereum;
  return eth as CreateInstanceConfig["network"] | undefined;
}

let instance: FhevmInstance | null = null;
let initPromise: Promise<FhevmInstance> | null = null;

export async function getFhevmInstance(): Promise<FhevmInstance> {
  if (instance) return instance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await initSDK();
      /* Prefer the injected provider so the SDK observes the same chain as the active
       * wallet session. Fall back to a public RPC for WalletConnect-only sessions where
       * no EIP-1193 provider is exposed on `window`. */
      /* Cast: the generated literal narrows to whichever chain was deployed last,
       * so TS would reject a same-type comparison otherwise. */
      const isMainnet = (CONTRACT_CHAIN_ID as number) === 1;
      const fallbackRpc = isMainnet ? MAINNET_FALLBACK_RPC : SEPOLIA_FALLBACK_RPC;
      const network = getInjectedProvider() ?? fallbackRpc;

      let cfg: CreateInstanceConfig;
      if (isMainnet) {
        /* Mainnet relayer is authenticated. The browser must NEVER hold the API
         * key - instead, point `relayerUrl` at a backend proxy that injects
         * `x-api-key` server-side. See README → "Mainnet". */
        const proxyUrl = import.meta.env.VITE_RELAYER_PROXY_URL as string | undefined;
        if (!proxyUrl) {
          throw new Error(
            "VITE_RELAYER_PROXY_URL is not set. Mainnet requires a backend proxy that injects the Zama API key.",
          );
        }
        /* Non-Zama URL: SDK skips path-based detection and defaults to v2
         * (camelCase). Upstream /v1 is snake_case, so pin v1 explicitly. */
        cfg = { ...MainnetConfig, network, relayerUrl: proxyUrl, relayerRouteVersion: 1 };
      } else {
        cfg = { ...SepoliaConfig, network };
      }

      const inst = await createInstance(cfg);
      instance = inst;
      return inst;
    } catch (err) {
      /* Invalidate the cached promise on failure. A cached rejection would cause every
       * subsequent caller to re-throw the original error with no path to retry. */
      initPromise = null;
      throw err;
    }
  })();

  return initPromise;
}

/**
 * @notice Encrypt a uint64 value for ConfidentialCounter and return the handle + proof as hex.
 */
export async function encryptUint64(
  userAddress: string,
  value: bigint,
): Promise<{ handle: `0x${string}`; inputProof: `0x${string}` }> {
  const inst = await getFhevmInstance();
  const input = inst.createEncryptedInput(CONTRACT_ADDRESS, userAddress);
  input.add64(value);
  const encrypted = await input.encrypt();
  const firstHandle = encrypted.handles[0];
  if (!firstHandle) throw new Error("Relayer returned no handle for add64");
  return {
    handle: bytesToHex(firstHandle),
    inputProof: bytesToHex(encrypted.inputProof),
  };
}

/**
 * @notice Public-decrypt a euint64 handle. The handle must already have been
 *         marked publicly decryptable on-chain via `requestReveal()`.
 */
export async function publicDecryptUint64(handle: `0x${string}`): Promise<bigint> {
  const inst = await getFhevmInstance();
  const results = await inst.publicDecrypt([handle]);
  const clear = results.clearValues[handle];
  if (clear === undefined) throw new Error("Handle missing from publicDecrypt results");
  return BigInt(clear as bigint | string | number);
}

type SignTypedDataFn = (args: {
  domain: unknown;
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  message: Record<string, unknown>;
}) => Promise<`0x${string}`>;

/**
 * @notice User-decrypt a euint64 handle via an EIP-712-signed request.
 */
export async function userDecryptUint64(
  userAddress: `0x${string}`,
  handle: `0x${string}`,
  signTypedData: SignTypedDataFn,
): Promise<bigint> {
  const inst = await getFhevmInstance();

  const { publicKey, privateKey } = inst.generateKeypair();
  const startTimestamp = Math.floor(Date.now() / 1000);
  const durationDays = 7;
  const eip712 = inst.createEIP712(publicKey, [CONTRACT_ADDRESS], startTimestamp, durationDays);

  /* viem/wagmi derives EIP712Domain itself; stripping avoids a duplicate-type error. */
  const { EIP712Domain: _strip, ...types } = eip712.types as unknown as Record<
    string,
    { name: string; type: string }[]
  >;

  const signature = await signTypedData({
    domain: eip712.domain,
    types,
    primaryType: eip712.primaryType,
    message: eip712.message as Record<string, unknown>,
  });

  const results = await inst.userDecrypt(
    [{ handle, contractAddress: CONTRACT_ADDRESS }],
    privateKey,
    publicKey,
    signature.replace(/^0x/, ""),
    [CONTRACT_ADDRESS],
    userAddress,
    startTimestamp,
    durationDays,
  );

  const clear = results[handle];
  if (clear === undefined) throw new Error("Handle missing from userDecrypt results");
  return BigInt(clear as bigint | string | number);
}
