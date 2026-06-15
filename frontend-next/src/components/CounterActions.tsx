"use client";

/**
 * @file CounterActions.tsx
 * @description Encrypted add/sub panel with three-phase busy state and a Confirmed block-explorer link.
 */

import { useEffect, useState } from "react";
import {
  useAccount,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { CONTRACT_ADDRESS, COUNTER_ABI } from "../lib/contract";
import { encryptUint64, txUrl } from "../lib/fhe";
import { Spinner } from "./Spinner";
import { Check } from "./Check";

type Phase = "encrypting" | "confirm" | "confirming" | null;
type ActiveFn = "add" | "sub" | null;

const PHASE_LABEL: Record<Exclude<Phase, null>, string> = {
  encrypting: "Encrypting…",
  confirm: "Confirm in wallet…",
  confirming: "Confirming…",
};

export function CounterPanel() {
  const { address } = useAccount();
  const [value, setValue] = useState("");
  const [activeFn, setActiveFn] = useState<ActiveFn>(null);
  const [phase, setPhase] = useState<Phase>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    writeContract,
    data: txHash,
    isPending,
    reset,
    error: writeError,
  } = useWriteContract();
  const {
    isLoading: isConfirming,
    isSuccess,
    isError: isReceiptError,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  useEffect(() => {
    if (!activeFn) return;
    if (isPending) setPhase("confirm");
    else if (isConfirming) setPhase("confirming");
  }, [activeFn, isPending, isConfirming]);

  useEffect(() => {
    if (isSuccess) {
      const t = setTimeout(() => {
        setActiveFn(null);
        setPhase(null);
        reset();
      }, 3000);
      return () => clearTimeout(t);
    }
  }, [isSuccess, reset]);

  /* Reset busy state and surface a user-facing message when the write path fails
   * (wallet rejection or receipt-level revert). `isSuccess` is the only cleanup
   * trigger above, so failures must be handled explicitly to avoid a stuck phase. */
  useEffect(() => {
    if (!activeFn) return;
    if (phase === "encrypting") return;
    const err = writeError ?? (isReceiptError ? receiptError : null);
    if (err) {
      setErrorMsg(err.message.split("\n")[0].slice(0, 240));
      setActiveFn(null);
      setPhase(null);
      reset();
    }
  }, [activeFn, phase, writeError, isReceiptError, receiptError, reset]);

  async function callEncrypted(fn: "add" | "sub") {
    if (!address || activeFn) return;
    const trimmed = value.trim();
    if (!trimmed) {
      setErrorMsg("Enter a value first.");
      return;
    }
    let amount: bigint;
    try {
      amount = BigInt(trimmed);
    } catch {
      setErrorMsg("Value must be a non-negative integer.");
      return;
    }
    if (amount < 0n) {
      setErrorMsg("Value must be non-negative.");
      return;
    }

    setErrorMsg(null);
    setActiveFn(fn);
    setPhase("encrypting");

    try {
      const encrypted = await encryptUint64(address, amount);
      writeContract({
        address: CONTRACT_ADDRESS,
        abi: COUNTER_ABI,
        functionName: fn,
        args: [encrypted.handle, encrypted.inputProof],
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Encryption failed");
      setActiveFn(null);
      setPhase(null);
    }
  }

  const busy = activeFn !== null;

  function renderButton(
    fn: "add" | "sub",
    idleLabel: string,
    variantCls: string,
  ) {
    const isActive = activeFn === fn;

    if (isActive && isSuccess && txHash) {
      return (
        <a
          className={`btn btn--full btn--confirmed`}
          href={txUrl(txHash)}
          target="_blank"
          rel="noreferrer"
          title="View on block explorer"
        >
          <Check />
          Confirmed
        </a>
      );
    }

    return (
      <button
        className={`btn ${variantCls} ${isActive ? "btn--busy" : ""}`}
        onClick={() => callEncrypted(fn)}
        disabled={busy}
      >
        {isActive && phase ? (
          <>
            <Spinner />
            {PHASE_LABEL[phase]}
          </>
        ) : (
          idleLabel
        )}
      </button>
    );
  }

  return (
    <>
      <input
        type="number"
        placeholder="Amount"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        min="0"
        disabled={busy}
      />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
        {renderButton("add", "Add", "")}
        {renderButton("sub", "Subtract", "btn--outline")}
      </div>
      {errorMsg && (
        <div className="status-msg status-msg--error">{errorMsg}</div>
      )}
    </>
  );
}
