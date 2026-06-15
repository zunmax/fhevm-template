/**
 * @file initialize.ts
 * @description Calls `initialize()` to create an encrypted-zero counter for the caller. Idempotent: no-op if already initialized.
 */

import { contract, wallet } from "./common.js";

async function main() {
  const signerAddress = await wallet.getAddress();
  console.log(`[initialize] signer: ${signerAddress}`);

  const already: boolean = await contract.isUserInitialized(signerAddress);
  if (already) {
    console.log(`[initialize] already initialized; nothing to do.`);
    return;
  }

  const tx = await contract.initialize();
  console.log(`[initialize] tx: ${tx.hash}`);
  const receipt = await tx.wait();
  console.log(`[initialize] mined in block ${receipt?.blockNumber}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
