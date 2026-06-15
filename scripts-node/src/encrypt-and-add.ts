/**
 * @file encrypt-and-add.ts
 * @description Encrypts a uint64 and submits `add()`. Auto-initializes the counter if the caller hasn't yet. Usage: npm run node:encrypt -- 42
 */

import { assert, contract, CONTRACT_ADDRESS, getInstance, wallet } from "./common.js";

async function main() {
  const arg = process.argv[2] ?? "5";
  const amount = BigInt(arg);
  assert(amount >= 0n, "amount must be non-negative");

  const signerAddress = await wallet.getAddress();
  console.log(`[encrypt-and-add] signer: ${signerAddress}`);
  console.log(`[encrypt-and-add] amount: ${amount}`);

  /* The contract's `initialized` modifier reverts add()/sub()/rehide() for
   * addresses that have never called initialize(). Run it once on first use. */
  const already: boolean = await contract.isUserInitialized(signerAddress);
  if (!already) {
    console.log(`[encrypt-and-add] counter not initialized; calling initialize() first...`);
    const initTx = await contract.initialize();
    await initTx.wait();
    console.log(`[encrypt-and-add] initialize tx: ${initTx.hash}`);
  }

  const instance = await getInstance();

  const input = instance.createEncryptedInput(CONTRACT_ADDRESS, signerAddress);
  input.add64(amount);
  const encrypted = await input.encrypt();
  console.log(`[encrypt-and-add] handle[0] bytes: ${encrypted.handles[0].length}`);
  console.log(`[encrypt-and-add] inputProof bytes: ${encrypted.inputProof.length}`);

  const tx = await contract.add(encrypted.handles[0], encrypted.inputProof);
  console.log(`[encrypt-and-add] tx: ${tx.hash}`);
  const receipt = await tx.wait();
  console.log(`[encrypt-and-add] mined in block ${receipt?.blockNumber}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
