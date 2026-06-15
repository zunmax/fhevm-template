/**
 * @file check-balance.ts
 * @description Prints the deployer signer's address and ETH balance on the active network.
 */

import { ethers, network } from "hardhat";

async function main() {
  const [signer] = await ethers.getSigners();
  const balance = await ethers.provider.getBalance(signer.address);
  console.log(`Network: ${network.name} (chainId ${network.config.chainId})`);
  console.log("Deployer:", signer.address);
  console.log("Balance:", ethers.formatEther(balance), "ETH");
}

main().catch(console.error);
