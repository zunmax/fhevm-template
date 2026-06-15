/**
 * @file user-decrypt.ts
 * @description EIP-712 user-decrypt of the caller's counter handle. Usage: npm run node:user-decrypt
 */

import { ethers } from "ethers";
import { assert, contract, CONTRACT_ADDRESS, getInstance, wallet } from "./common.js";

async function main() {
  const userAddress = await wallet.getAddress();
  console.log(`[user-decrypt] signer: ${userAddress}`);

  const handle: string = await contract.getCounter(userAddress);
  console.log(`[user-decrypt] handle: ${handle}`);
  assert(
    handle !== ethers.ZeroHash,
    "counter not initialized; run encrypt-and-add or initialize() first",
  );

  const instance = await getInstance();

  const { publicKey, privateKey } = instance.generateKeypair();
  const startTimestamp = Math.floor(Date.now() / 1000);
  const durationDays = 7;
  const eip712 = instance.createEIP712(
    publicKey,
    [CONTRACT_ADDRESS],
    startTimestamp,
    durationDays,
  );

  /* ethers.signTypedData derives the domain separator itself and rejects
   * EIP712Domain inside `types`. */
  const { EIP712Domain: _strip, ...types } = eip712.types as unknown as Record<
    string,
    ethers.TypedDataField[]
  >;
  const signature = await wallet.signTypedData(
    eip712.domain as unknown as ethers.TypedDataDomain,
    types,
    eip712.message as unknown as Record<string, unknown>,
  );

  const results = await instance.userDecrypt(
    [{ handle, contractAddress: CONTRACT_ADDRESS }],
    privateKey,
    publicKey,
    signature.replace(/^0x/, ""),
    [CONTRACT_ADDRESS],
    userAddress,
    startTimestamp,
    durationDays,
  );

  const clear = results[handle as `0x${string}`];
  console.log(`[user-decrypt] cleartext: ${clear}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
