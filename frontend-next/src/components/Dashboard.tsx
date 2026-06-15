"use client";

/**
 * @file Dashboard.tsx
 * @description Six-panel bento: state, initialize, mutate, reveal/rehide, user decrypt, public decrypt.
 */

import { useEffect, useState } from "react";
import {
  useAccount,
  useChainId,
  useDisconnect,
  useReadContract,
  useSignTypedData,
  useSwitchChain,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import {
  CONTRACT_ADDRESS,
  CONTRACT_CHAIN_ID,
  COUNTER_ABI,
} from "../lib/contract";
import { publicDecryptUint64, txUrl, userDecryptUint64 } from "../lib/fhe";
import { CounterPanel } from "./CounterActions";
import { Spinner } from "./Spinner";
import { Check } from "./Check";

type WriteFn = "initialize" | "requestReveal" | "rehide";

const ZERO_HANDLE =
  "0x0000000000000000000000000000000000000000000000000000000000000000";
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export function Dashboard() {
  const { address } = useAccount();
  const chainId = useChainId();
  const { disconnect } = useDisconnect();
  const hasContract = CONTRACT_ADDRESS !== ZERO_ADDRESS;
  const wrongChain = chainId !== CONTRACT_CHAIN_ID;
  const enabled = !!address && hasContract && !wrongChain;

  const { data: isInit, refetch: refetchInit, error: initError } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: COUNTER_ABI,
    functionName: "isUserInitialized",
    args: address ? [address] : undefined,
    query: { enabled },
  });

  const { data: counterHandle, refetch: refetchHandle, error: handleError } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: COUNTER_ABI,
    functionName: "getCounter",
    args: address ? [address] : undefined,
    query: { enabled: enabled && !!isInit },
  });

  const { data: revealed, refetch: refetchRevealed, error: revealedError } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: COUNTER_ABI,
    functionName: "isRevealed",
    args: address ? [address] : undefined,
    query: { enabled: enabled && !!isInit },
  });

  const readError = initError ?? handleError ?? revealedError ?? null;

  const {
    writeContract,
    data: txHash,
    isPending,
    reset: resetWrite,
    error: writeError,
  } = useWriteContract();
  const {
    isLoading: isConfirming,
    isSuccess: txSuccess,
    isError: isReceiptError,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  const [activeWrite, setActiveWrite] = useState<WriteFn | null>(null);
  const [txErrorMsg, setTxErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (txSuccess) {
      void refetchInit();
      void refetchHandle();
      void refetchRevealed();
      const t = setTimeout(() => {
        setActiveWrite(null);
        resetWrite();
      }, 3000);
      return () => clearTimeout(t);
    }
  }, [txSuccess, refetchInit, refetchHandle, refetchRevealed, resetWrite]);

  useEffect(() => {
    if (!isPending && !isConfirming && !txSuccess && activeWrite && !txHash) {
      setActiveWrite(null);
    }
  }, [isPending, isConfirming, txSuccess, activeWrite, txHash]);

  /* Forward write-path failures (wallet rejection, pre-flight simulation error,
   * or receipt-level revert) into the error strip. */
  useEffect(() => {
    const err = writeError ?? (isReceiptError ? receiptError : null);
    if (err) {
      setTxErrorMsg(err.message.split("\n")[0].slice(0, 240));
    }
  }, [writeError, isReceiptError, receiptError]);

  const busy = isPending || isConfirming || activeWrite !== null;

  function call(fn: WriteFn) {
    if (activeWrite) return;
    setTxErrorMsg(null);
    setActiveWrite(fn);
    writeContract({
      address: CONTRACT_ADDRESS,
      abi: COUNTER_ABI,
      functionName: fn,
    });
  }

  function writeButton(params: {
    fn: WriteFn;
    idleLabel: string | React.ReactNode;
    variantCls?: string;
    disabled?: boolean;
  }) {
    const { fn, idleLabel, variantCls = "", disabled } = params;
    const isActive = activeWrite === fn;

    if (isActive && txSuccess && txHash) {
      return (
        <a
          className="btn btn--full btn--confirmed"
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

    const phase = isActive
      ? isConfirming
        ? "Confirming…"
        : "Confirm in wallet…"
      : null;

    return (
      <button
        className={`btn btn--full ${variantCls} ${isActive ? "btn--busy" : ""}`}
        onClick={() => call(fn)}
        disabled={disabled ?? busy}
      >
        {phase ? (
          <>
            <Spinner />
            {phase}
          </>
        ) : (
          idleLabel
        )}
      </button>
    );
  }

  const counterEncrypted = counterHandle && counterHandle !== ZERO_HANDLE;
  const handleHex = counterEncrypted ? (counterHandle as `0x${string}`) : null;

  const { signTypedDataAsync } = useSignTypedData();
  const [clearValue, setClearValue] = useState<bigint | null>(null);
  const [clearSource, setClearSource] = useState<"user" | "public" | null>(null);
  const [decryptingPath, setDecryptingPath] = useState<"user" | "public" | null>(
    null,
  );
  const [decryptError, setDecryptError] = useState<string | null>(null);

  useEffect(() => {
    setClearValue(null);
    setClearSource(null);
    setDecryptError(null);
  }, [handleHex, revealed]);

  async function runUserDecrypt() {
    if (!address || !handleHex) return;
    setDecryptingPath("user");
    setDecryptError(null);
    try {
      const val = await userDecryptUint64(
        address,
        handleHex,
        ({ domain, types, primaryType, message }) =>
          signTypedDataAsync({
            domain: domain as Parameters<typeof signTypedDataAsync>[0]["domain"],
            types,
            primaryType,
            message,
          }),
      );
      setClearValue(val);
      setClearSource("user");
    } catch (err) {
      setDecryptError(err instanceof Error ? err.message : String(err));
    } finally {
      setDecryptingPath(null);
    }
  }

  async function runPublicDecrypt() {
    if (!handleHex) return;
    setDecryptingPath("public");
    setDecryptError(null);
    try {
      const val = await publicDecryptUint64(handleHex);
      setClearValue(val);
      setClearSource("public");
    } catch (err) {
      setDecryptError(err instanceof Error ? err.message : String(err));
    } finally {
      setDecryptingPath(null);
    }
  }

  if (!hasContract) {
    return (
      <div className="bento">
        <div className="card b-full">
          <div className="card-header">
            <span>setup</span>
            <span className="card-header-num">missing address</span>
          </div>
          <div className="card-body">
            <p className="hint">
              <code>frontend-next/src/generated/ConfidentialCounter.ts</code>{" "}
              has no deployed address. From the repo root run{" "}
              <code>npm run deploy:sepolia</code>. The ABI and address sync
              into this workspace automatically.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (wrongChain) {
    return <WrongChainCard currentChainId={chainId} />;
  }

  return (
    <div className="bento">
      {/* State */}
      <div className="card card--hero b-state">
        <div className="card-header">
          <span>state</span>
          <span className="card-header-tail">
            <span className="card-header-num">live</span>
            <button
              type="button"
              className="card-header-icon-btn"
              onClick={() => disconnect()}
              title="Disconnect wallet"
              aria-label="Disconnect wallet"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
          </span>
        </div>
        <div className="state-body">
          <div className="state-display">
            {clearValue !== null && (
              <button
                type="button"
                className="state-hide"
                title="Hide cleartext"
                aria-label="Hide cleartext"
                onClick={() => {
                  setClearValue(null);
                  setClearSource(null);
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-6.06" />
                  <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.77 21.77 0 0 1-3.17 4.24" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                  <path d="M14.12 14.12A3 3 0 1 1 9.88 9.88" />
                </svg>
              </button>
            )}
            {clearValue !== null ? (
              <>
                <div className="state-value">{clearValue.toString()}</div>
                <div className="state-label">
                  {clearSource === "public"
                    ? "publicDecrypt · no signature"
                    : "userDecrypt · EIP-712 signed"}
                </div>
              </>
            ) : !isInit ? (
              <>
                <div className="state-value state-value--encrypted">null</div>
                <div className="state-label">Not initialized</div>
              </>
            ) : counterEncrypted ? (
              <>
                <div className="state-value state-value--encrypted">
                  ∗ ∗ ∗ ∗
                </div>
                <div className="state-label">Encrypted on-chain</div>
              </>
            ) : (
              <>
                <div className="state-value">0</div>
                <div className="state-label">Encrypted zero</div>
              </>
            )}

            <div className="state-badges">
              <span className="badge badge--success">chain #{chainId}</span>
              <span
                className={`badge ${isInit ? "badge--success" : "badge--danger"}`}
              >
                init · {isInit ? "yes" : "no"}
              </span>
              <span
                className={`badge ${revealed ? "badge--success" : "badge--danger"}`}
              >
                public · {revealed ? "yes" : "no"}
              </span>
            </div>

          </div>

          <div className="state-info">
            <div className="state-info-row">
              <span className="state-info-key">contract</span>
              <span className="state-info-val" title={CONTRACT_ADDRESS}>
                {CONTRACT_ADDRESS.slice(0, 10)}…{CONTRACT_ADDRESS.slice(-6)}
              </span>
            </div>
            <div className="state-info-row">
              <span className="state-info-key">you</span>
              <span className="state-info-val" title={address}>
                {address?.slice(0, 10)}…{address?.slice(-6)}
              </span>
            </div>
            <div className="state-info-row">
              <span className="state-info-key">handle</span>
              <span className="state-info-val" title={handleHex ?? "none"}>
                {handleHex
                  ? `${handleHex.slice(0, 10)}…${handleHex.slice(-8)}`
                  : "none"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Initialize */}
      <div className="card b-init">
        <div className="card-header">
          <span>initialize</span>
          <span className="card-header-num">step 1</span>
        </div>
        <div className="card-body">
          <p className="hint">
            <code>initialize()</code> creates an encrypted zero and grants ACL
            to the contract and caller. Once per address.
          </p>
          {isInit ? (
            <button className="btn btn--full" disabled>
              Already initialized
            </button>
          ) : (
            writeButton({
              fn: "initialize",
              idleLabel: "Initialize",
              disabled: !!isInit || busy,
            })
          )}
        </div>
      </div>

      {/* Mutate */}
      <div className="card b-mutate">
        <div className="card-header">
          <span>add · sub</span>
          <span className="card-header-num">step 2</span>
        </div>
        <div className="card-body">
          <p className="hint">
            Encrypts the amount via the relayer SDK, then calls{" "}
            <code>add</code> or <code>sub</code>. Each call rotates the handle
            and clears any prior reveal.
          </p>
          {isInit ? <CounterPanel /> : <p className="hint">Initialize first.</p>}
        </div>
      </div>

      {/* Reveal / Rehide */}
      <div className="card b-reveal">
        <div className="card-header">
          <span>{revealed ? "rehide" : "reveal"}</span>
          <span className="card-header-num">
            {revealed ? "rotate" : "one-way"}
          </span>
        </div>
        <div className="card-body">
          {revealed ? (
            <>
              <p className="hint">
                Current handle is public. <code>rehide()</code> does{" "}
                <code>FHE.add(counter, 0)</code> to rotate to a fresh handle
                that was never made public.
              </p>
              {writeButton({ fn: "rehide", idleLabel: "Rehide" })}
            </>
          ) : (
            <>
              <p className="hint">
                <code>FHE.makePubliclyDecryptable(handle)</code>. Irreversible
                for <em>this</em> ciphertext. Subsequent mutations rotate to a
                new private handle automatically.
              </p>
              {writeButton({
                fn: "requestReveal",
                idleLabel: "Reveal",
                variantCls: "btn--danger",
                disabled: !isInit || busy,
              })}
            </>
          )}
        </div>
      </div>

      {/* User decrypt */}
      <div className="card b-user">
        <div className="card-header">
          <span>user decrypt</span>
          <span className="card-header-num">private</span>
        </div>
        <div className="card-body">
          <p className="hint">
            <code>generateKeypair → createEIP712 → signTypedData →
              userDecrypt</code>. Requires an ACL grant for your address; no
            on-chain tx.
          </p>
          <button
            className={`btn btn--full ${decryptingPath === "user" ? "btn--busy" : ""}`}
            onClick={runUserDecrypt}
            disabled={!isInit || !counterEncrypted || decryptingPath !== null}
          >
            {decryptingPath === "user" ? (
              <>
                <Spinner />
                Signing & decrypting…
              </>
            ) : (
              "Decrypt with signature"
            )}
          </button>
        </div>
      </div>

      {/* Public decrypt */}
      <div className="card b-public">
        <div className="card-header">
          <span>public decrypt</span>
          <span className="card-header-num">open</span>
        </div>
        <div className="card-body">
          <p className="hint">
            <code>publicDecrypt([handle])</code>. Anyone can call, no
            signature. Works only after the current handle has been marked
            publicly decryptable.
          </p>
          <button
            className={`btn btn--full ${decryptingPath === "public" ? "btn--busy" : ""}`}
            onClick={runPublicDecrypt}
            disabled={!revealed || !counterEncrypted || decryptingPath !== null}
          >
            {!revealed ? (
              "Not revealed"
            ) : decryptingPath === "public" ? (
              <>
                <Spinner />
                Decrypting…
              </>
            ) : (
              "Decrypt publicly"
            )}
          </button>
        </div>
      </div>

      {/* Error strip */}
      {(txErrorMsg || decryptError || readError) && (
        <div className="card b-full">
          <div className="card-body">
            {txErrorMsg && (
              <div className="status-msg status-msg--error">
                transaction error · {txErrorMsg}
              </div>
            )}
            {decryptError && (
              <div className="status-msg status-msg--error">
                decrypt error · {decryptError}
              </div>
            )}
            {readError && (
              <div className="status-msg status-msg--error">
                read error · {readError.message.split("\n")[0].slice(0, 240)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function WrongChainCard({ currentChainId }: { currentChainId: number }) {
  const { chains, switchChain, isPending, error } = useSwitchChain();
  const target = chains.find((c) => c.id === CONTRACT_CHAIN_ID);
  const targetName = target?.name ?? `chain ${CONTRACT_CHAIN_ID}`;
  const supported = !!target;
  const [autoTried, setAutoTried] = useState(false);

  /* Auto-prompt the wallet once on mount; user can retry via the button if
   * they reject. If the chain isn't in the wagmi config we skip the prompt
   * and surface a configuration hint instead. */
  useEffect(() => {
    if (!supported || autoTried) return;
    setAutoTried(true);
    switchChain({ chainId: CONTRACT_CHAIN_ID });
  }, [supported, autoTried, switchChain]);

  const rejected =
    error &&
    /reject|denied|user/i.test(error.message ?? (error as Error).toString());

  return (
    <div className="bento">
      <div className="card b-full">
        <div className="card-header">
          <span>network</span>
          <span className="card-header-num">wrong chain</span>
        </div>
        <div className="card-body">
          <p className="hint">
            You are on chain <strong>{currentChainId}</strong>. The contract is
            deployed on <strong>{targetName}</strong> (chain{" "}
            <strong>{CONTRACT_CHAIN_ID}</strong>).
          </p>
          {supported ? (
            <button
              type="button"
              className={`btn btn--full ${isPending ? "btn--busy" : ""}`}
              disabled={isPending}
              onClick={() => switchChain({ chainId: CONTRACT_CHAIN_ID })}
            >
              {isPending ? (
                <>
                  <Spinner /> awaiting wallet…
                </>
              ) : (
                <>Switch to {targetName}</>
              )}
            </button>
          ) : (
            <p className="hint">
              Add chain <strong>{CONTRACT_CHAIN_ID}</strong> to{" "}
              <code>frontend-next/src/lib/wagmi.ts</code> (the{" "}
              <code>chains</code> array) and reload.
            </p>
          )}
          {error && (
            <div className="status-msg status-msg--error">
              {rejected
                ? "Wallet rejected the network switch. Click the button to retry."
                : `switch failed · ${(error.message ?? String(error))
                    .split("\n")[0]
                    .slice(0, 240)}`}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

