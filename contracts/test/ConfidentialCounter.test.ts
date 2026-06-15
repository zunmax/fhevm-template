/**
 * @file ConfidentialCounter.test.ts
 * @description Mock-network test suite; encryption is simulated but the full ACL + handle lifecycle is enforced.
 */

import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import {
  ConfidentialCounter,
  ConfidentialCounter__factory,
} from "../typechain-types";

describe("ConfidentialCounter", function () {
    let counter: ConfidentialCounter;
    let counterAddr: string;
    let alice: Awaited<ReturnType<typeof ethers.getSigners>>[number];
    let bob: Awaited<ReturnType<typeof ethers.getSigners>>[number];

    async function callEnc(
        fn: "add" | "sub",
        signer: typeof alice,
        value: bigint,
    ) {
        const input = fhevm.createEncryptedInput(counterAddr, signer.address);
        input.add64(value);
        const enc = await input.encrypt();
        const tx = await counter
            .connect(signer)
            [fn](enc.handles[0], enc.inputProof);
        return tx.wait();
    }

    async function readCounter(signer: typeof alice): Promise<bigint> {
        const handle = await counter.getCounter(signer.address);
        return fhevm.userDecryptEuint(
            FhevmType.euint64,
            handle,
            counterAddr,
            signer,
        );
    }

    beforeEach(async function () {
        [alice, bob] = await ethers.getSigners();
        counter = await new ConfidentialCounter__factory(alice).deploy();
        await counter.waitForDeployment();
        counterAddr = await counter.getAddress();
    });

    it("reports not-initialized before initialize()", async function () {
        expect(await counter.isUserInitialized(alice.address)).to.equal(false);
    });

    it("initialize() sets an encrypted zero with correct ACL", async function () {
        await (await counter.connect(alice).initialize()).wait();

        expect(await counter.isUserInitialized(alice.address)).to.equal(true);
        expect(await counter.isRevealed(alice.address)).to.equal(false);
        expect(await readCounter(alice)).to.equal(0n);
    });

    it("reverts add/sub before initialize()", async function () {
        const input = fhevm.createEncryptedInput(counterAddr, alice.address);
        input.add64(5n);
        const enc = await input.encrypt();
        await expect(
            counter.connect(alice).add(enc.handles[0], enc.inputProof),
        ).to.be.revertedWithCustomError(counter, "CounterNotInitialized");
    });

    it("add() increments the encrypted counter", async function () {
        await (await counter.connect(alice).initialize()).wait();
        await callEnc("add", alice, 5n);
        expect(await readCounter(alice)).to.equal(5n);
        await callEnc("add", alice, 7n);
        expect(await readCounter(alice)).to.equal(12n);
    });

    it("add() emits CounterUpdated", async function () {
        await (await counter.connect(alice).initialize()).wait();
        const input = fhevm.createEncryptedInput(counterAddr, alice.address);
        input.add64(42n);
        const enc = await input.encrypt();
        await expect(counter.connect(alice).add(enc.handles[0], enc.inputProof))
            .to.emit(counter, "CounterUpdated")
            .withArgs(alice.address);
    });

    it("sub() decrements the encrypted counter when sufficient", async function () {
        await (await counter.connect(alice).initialize()).wait();
        await callEnc("add", alice, 100n);
        await callEnc("sub", alice, 40n);
        expect(await readCounter(alice)).to.equal(60n);
    });

    it("sub() leaves counter unchanged on underflow (no wrap)", async function () {
        await (await counter.connect(alice).initialize()).wait();
        await callEnc("add", alice, 10n);
        await callEnc("sub", alice, 25n);
        expect(await readCounter(alice)).to.equal(10n);
    });

    it("sub() exact amount zeroes the counter", async function () {
        await (await counter.connect(alice).initialize()).wait();
        await callEnc("add", alice, 50n);
        await callEnc("sub", alice, 50n);
        expect(await readCounter(alice)).to.equal(0n);
    });

    it("counters are isolated per user", async function () {
        await (await counter.connect(alice).initialize()).wait();
        await (await counter.connect(bob).initialize()).wait();

        await callEnc("add", alice, 100n);
        await callEnc("add", bob, 7n);

        expect(await readCounter(alice)).to.equal(100n);
        expect(await readCounter(bob)).to.equal(7n);
    });

    it("Alice cannot decrypt Bob's counter", async function () {
        await (await counter.connect(bob).initialize()).wait();
        await callEnc("add", bob, 999n);

        const bobHandle = await counter.getCounter(bob.address);
        let rejected = false;
        try {
            await fhevm.userDecryptEuint(
                FhevmType.euint64,
                bobHandle,
                counterAddr,
                alice,
            );
        } catch {
            rejected = true;
        }
        expect(rejected, "Alice should not be able to decrypt Bob's handle").to.equal(true);
    });

    it("requestReveal() flips the revealed flag and allows public decrypt", async function () {
        await (await counter.connect(alice).initialize()).wait();
        await callEnc("add", alice, 123n);

        expect(await counter.isRevealed(alice.address)).to.equal(false);
        await expect(counter.connect(alice).requestReveal())
            .to.emit(counter, "CounterRevealed")
            .withArgs(alice.address);
        expect(await counter.isRevealed(alice.address)).to.equal(true);

        const handle = await counter.getCounter(alice.address);
        const clear = await fhevm.publicDecryptEuint(
            FhevmType.euint64,
            handle,
        );
        expect(clear).to.equal(123n);
    });

    it("requestReveal() reverts if already revealed", async function () {
        await (await counter.connect(alice).initialize()).wait();
        await (await counter.connect(alice).requestReveal()).wait();

        await expect(
            counter.connect(alice).requestReveal(),
        ).to.be.revertedWithCustomError(counter, "AlreadyRevealed");
    });

    it("requestReveal() reverts if not initialized", async function () {
        await expect(
            counter.connect(alice).requestReveal(),
        ).to.be.revertedWithCustomError(counter, "CounterNotInitialized");
    });

    it("add/sub after reveal reset the revealed flag", async function () {
        await (await counter.connect(alice).initialize()).wait();
        await callEnc("add", alice, 10n);
        await (await counter.connect(alice).requestReveal()).wait();
        expect(await counter.isRevealed(alice.address)).to.equal(true);

        await callEnc("add", alice, 1n);
        expect(await counter.isRevealed(alice.address)).to.equal(false);
    });

    it("rehide() rotates the handle, preserves value, clears revealed", async function () {
        await (await counter.connect(alice).initialize()).wait();
        await callEnc("add", alice, 42n);
        const handleBefore = await counter.getCounter(alice.address);
        await (await counter.connect(alice).requestReveal()).wait();

        await (await counter.connect(alice).rehide()).wait();

        const handleAfter = await counter.getCounter(alice.address);
        expect(handleAfter).to.not.equal(handleBefore);
        expect(await counter.isRevealed(alice.address)).to.equal(false);
        expect(await readCounter(alice)).to.equal(42n);
    });

    it("rehide() reverts if not initialized", async function () {
        await expect(
            counter.connect(alice).rehide(),
        ).to.be.revertedWithCustomError(counter, "CounterNotInitialized");
    });
});
