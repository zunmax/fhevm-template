/**
 * @file lib/contract.ts
 * @description Re-exports generated bindings; honors NEXT_PUBLIC_CONTRACT_ADDRESS override.
 */

import {
  ConfidentialCounterABI,
  ConfidentialCounterAddress,
  ConfidentialCounterChainId,
} from "../generated/ConfidentialCounter";

const override = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS as `0x${string}` | undefined;

export const CONTRACT_ADDRESS: `0x${string}` =
  override && override !== "0x0000000000000000000000000000000000000000"
    ? override
    : ConfidentialCounterAddress;

export const COUNTER_ABI = ConfidentialCounterABI;
export const CONTRACT_CHAIN_ID = ConfidentialCounterChainId;
