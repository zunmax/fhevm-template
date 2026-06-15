/**
 * @file public-decrypt.ts
 * @description Publicly decrypts the given address's counter (must have called requestReveal). Usage: npm run node:public-decrypt -- 0xAbC...123
 */

import { ethers } from "ethers";
import { assert, contract, getInstance, wallet } from "./common.js";

async function main() {
  const target = (process.argv[2] ?? (await wallet.getAddress())) as string;
  console.log(`[public-decrypt] target: ${target}`);

  const revealed: boolean = await contract.isRevealed(target);
  assert(revealed, `${target} has not called requestReveal() yet`);

  const handle: string = await contract.getCounter(target);
  assert(handle !== ethers.ZeroHash, `${target} has no initialized counter`);
  console.log(`[public-decrypt] handle: ${handle}`);

  const instance = await getInstance();
  const results = await instance.publicDecrypt([handle]);
  const clear = results.clearValues[handle as `0x${string}`];
  console.log(`[public-decrypt] cleartext: ${clear}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
