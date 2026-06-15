/**
 * @file deploy.ts
 * @description Deploys ConfidentialCounter and syncs ABI + address into the frontend and scripts-node workspaces.
 */

import { ethers, network, artifacts, run } from "hardhat";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const CONTRACT_NAME = "ConfidentialCounter";

const REPO_ROOT = resolve(__dirname, "..", "..");
/* Sync targets: each is `<workspace-marker> -> <generated-dir>`. We only write
 * to a workspace if its `package.json` exists, so removing one of the frontends
 * or running before `npm install` doesn't auto-revive it. */
const SYNC_TARGETS: Array<{ marker: string; generated: string; label: string }> = [
    {
        label: "frontend-react",
        marker: join(REPO_ROOT, "frontend-react", "package.json"),
        generated: join(REPO_ROOT, "frontend-react", "src", "generated"),
    },
    {
        label: "frontend-next",
        marker: join(REPO_ROOT, "frontend-next", "package.json"),
        generated: join(REPO_ROOT, "frontend-next", "src", "generated"),
    },
    {
        label: "scripts-node",
        marker: join(REPO_ROOT, "scripts-node", "package.json"),
        generated: join(REPO_ROOT, "scripts-node", "src", "generated"),
    },
];
/* Path A's informational records go to a separate folder. hardhat-deploy (Path B)
 * owns `contracts/deployments/` and refuses to share it - any extra file there
 * causes "you are expected to create a '.chainId' file" on the next deploy. */
const PATH_A_INFO_DIR = join(REPO_ROOT, "contracts", "deployments-info");

async function main() {
    console.log(`\n[deploy] network: ${network.name} (chainId ${network.config.chainId})`);

    const [deployer] = await ethers.getSigners();
    const balance = await ethers.provider.getBalance(deployer.address);
    console.log(`[deploy] deployer: ${deployer.address}`);
    console.log(`[deploy] balance:  ${ethers.formatEther(balance)} ETH`);

    if (balance === 0n) {
        throw new Error("Deployer has 0 ETH; fund the account before deploying");
    }

    const factory = await ethers.getContractFactory(CONTRACT_NAME);
    const contract = await factory.deploy();
    const tx = contract.deploymentTransaction();
    console.log(`[deploy] tx: ${tx?.hash}`);
    await contract.waitForDeployment();
    const address = await contract.getAddress();
    console.log(`[deploy] ${CONTRACT_NAME} -> ${address}`);

    const artifact = await artifacts.readArtifact(CONTRACT_NAME);
    const chainId = Number(network.config.chainId ?? 0);

    const record = {
        contractName: CONTRACT_NAME,
        address,
        chainId,
        network: network.name,
        deployer: deployer.address,
        deployedAt: new Date().toISOString(),
        transactionHash: tx?.hash ?? null,
        abi: artifact.abi,
    };

    /* Write Path A's informational record under deployments-info/<network>/ - a
     * sibling folder so hardhat-deploy (Path B) can own deployments/ exclusively. */
    const infoDir = join(PATH_A_INFO_DIR, network.name);
    mkdirSync(infoDir, { recursive: true });
    const recordPath = join(infoDir, `${CONTRACT_NAME}.json`);
    writeFileSync(recordPath, JSON.stringify(record, null, 2));
    console.log(`[deploy] wrote ${recordPath}`);

    /* In-process deploys are ephemeral; skip sync so the shared generated/
     * files keep pointing at the last real deployment. */
    if (network.name === "hardhat") {
        console.log(`[deploy] in-process network; skipping generated/ sync.`);
    } else {
        const tsSource = buildTsModule(CONTRACT_NAME, address, chainId, artifact.abi);
        for (const target of SYNC_TARGETS) {
            if (!existsSync(target.marker)) {
                console.log(`[deploy] skip ${target.label} (no package.json)`);
                continue;
            }
            mkdirSync(target.generated, { recursive: true });
            writeFileSync(join(target.generated, `${CONTRACT_NAME}.ts`), tsSource);
            console.log(`[deploy] synced ${target.generated}/${CONTRACT_NAME}.ts`);
        }
    }

    const etherscanKey = process.env.ETHERSCAN_API_KEY?.trim();
    const keyIsReal = !!etherscanKey && etherscanKey !== "your_etherscan_api_key";
    const verifiable = network.name === "sepolia" || network.name === "mainnet";
    if (verifiable && keyIsReal) {
        console.log(`[deploy] waiting 30s for Etherscan indexing before verify...`);
        await new Promise((r) => setTimeout(r, 30_000));
        try {
            await run("verify:verify", { address, constructorArguments: [] });
            console.log(`[deploy] verified on Etherscan`);
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            console.log(`[deploy] verify skipped: ${msg}`);
        }
    } else if (verifiable) {
        console.log(`[deploy] ETHERSCAN_API_KEY not set; skipping verify.`);
    }

    console.log(`\n[deploy] done.\n`);
}

function buildTsModule(
    name: string,
    address: string,
    chainId: number,
    abi: unknown,
): string {
    return `/**
 * @file ${name}.ts
 * @description AUTO-GENERATED. Re-run \`npx hardhat run scripts/deploy.ts --network <net>\`.
 */

export const ${name}Address = "${address}" as \`0x\${string}\`;
export const ${name}ChainId = ${chainId};
export const ${name}ABI = ${JSON.stringify(abi, null, 2)} as const;
`;
}

main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});
