/* SPDX-License-Identifier: MIT */
pragma solidity ^0.8.28;

/**
 * @file ConfidentialCounter.sol
 * @description Per-user encrypted uint64 counter on Zama FHEVM v0.11.
 */

import { FHE, euint64, externalEuint64, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

/**
 * @title ConfidentialCounter
 * @notice Per-user encrypted uint64 counter with add, saturating sub, rotate, and one-shot public reveal.
 * @dev Every storage write routes through `_store` to keep ACL grants and the `_revealed` flag in sync.
 */
contract ConfidentialCounter is ZamaEthereumConfig {
    mapping(address => euint64) private _counters;
    mapping(address => bool) private _revealed;

    event CounterUpdated(address indexed user);
    event CounterRevealed(address indexed user);

    error CounterNotInitialized();
    error AlreadyRevealed();

    modifier initialized() {
        if (!FHE.isInitialized(_counters[msg.sender])) revert CounterNotInitialized();
        _;
    }

    /**
     * @notice Create a fresh encrypted-zero counter for the caller.
     */
    function initialize() external {
        euint64 zero = FHE.asEuint64(0);
        _counters[msg.sender] = zero;
        FHE.allowThis(zero);
        FHE.allow(zero, msg.sender);
        _revealed[msg.sender] = false;
        emit CounterUpdated(msg.sender);
    }

    /**
     * @notice Add an encrypted amount to the caller's counter.
     * @param encAmount  user-supplied externalEuint64 handle
     * @param inputProof ZK proof produced alongside `encAmount`
     */
    function add(externalEuint64 encAmount, bytes calldata inputProof) external initialized {
        euint64 amount = FHE.fromExternal(encAmount, inputProof);
        euint64 result = FHE.add(_counters[msg.sender], amount);
        _store(msg.sender, result);
        emit CounterUpdated(msg.sender);
    }

    /**
     * @notice Subtract an encrypted amount; if amount > counter the counter is unchanged.
     * @dev Uses `FHE.select` because encrypted booleans cannot gate `require`.
     */
    function sub(externalEuint64 encAmount, bytes calldata inputProof) external initialized {
        euint64 amount = FHE.fromExternal(encAmount, inputProof);
        ebool hasEnough = FHE.le(amount, _counters[msg.sender]);
        euint64 subtracted = FHE.sub(_counters[msg.sender], amount);
        euint64 result = FHE.select(hasEnough, subtracted, _counters[msg.sender]);
        _store(msg.sender, result);
        emit CounterUpdated(msg.sender);
    }

    /**
     * @notice Rotate the counter to a fresh handle with the same cleartext value.
     * @dev Used after a public reveal to move the live value into a new private handle.
     *      The previously-revealed handle remains publicly decryptable forever.
     */
    function rehide() external initialized {
        euint64 rotated = FHE.add(_counters[msg.sender], uint64(0));
        _store(msg.sender, rotated);
        emit CounterUpdated(msg.sender);
    }

    /**
     * @notice Mark the caller's current counter handle as publicly decryptable.
     * @dev `_revealed[user]` tracks whether the CURRENT handle is public. A subsequent
     *      add/sub/rehide rotates to a new private handle and clears the flag; the
     *      previously-revealed handle remains public forever (cannot be revoked).
     */
    function requestReveal() external initialized {
        if (_revealed[msg.sender]) revert AlreadyRevealed();
        FHE.makePubliclyDecryptable(_counters[msg.sender]);
        _revealed[msg.sender] = true;
        emit CounterRevealed(msg.sender);
    }

    /**
     * @notice Read the caller-or-anyone-readable encrypted counter handle for a user.
     * @dev Returns the raw `bytes32` handle. ACL still gates off-chain decryption: only
     *      `user` (granted via `FHE.allow`) can `userDecrypt`; if the handle was made
     *      publicly decryptable, anyone can `publicDecrypt` it.
     * @param user address whose counter handle to fetch
     * @return current encrypted counter handle for `user`
     */
    function getCounter(address user) external view returns (euint64) {
        return _counters[user];
    }

    /**
     * @notice Whether `user` has called `initialize()` (counter handle is non-zero).
     * @param user address to check
     * @return true once the user has been initialized
     */
    function isUserInitialized(address user) external view returns (bool) {
        return FHE.isInitialized(_counters[user]);
    }

    /**
     * @notice Whether `user`'s CURRENT counter handle is publicly decryptable.
     * @dev Cleared on every write. Previously-revealed handles remain public forever.
     * @param user address to check
     * @return true if the current handle was made publicly decryptable and not yet rotated
     */
    function isRevealed(address user) external view returns (bool) {
        return _revealed[user];
    }

    /**
     * @dev Store an updated counter and re-grant ACL. ACL is per-handle, so every
     *      new computation requires a fresh grant. `_revealed` is cleared because
     *      the new handle has not been made publicly decryptable.
     */
    function _store(address user, euint64 value) internal {
        _counters[user] = value;
        FHE.allowThis(value);
        FHE.allow(value, user);
        _revealed[user] = false;
    }
}
