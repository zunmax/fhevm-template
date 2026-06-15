"use client";

/**
 * @file ConnectPill.tsx
 * @description Thin wrapper over RainbowKit's ConnectButton.Custom applying the site's `.btn` styles.
 */

import { ConnectButton } from "@rainbow-me/rainbowkit";

type Props = {
  size?: "md" | "lg";
  label?: string;
};

export function ConnectPill({ size = "md", label = "Connect wallet" }: Props) {
  const cls = size === "lg" ? "btn btn--lg" : "btn";

  return (
    <ConnectButton.Custom>
      {({ account, chain, openAccountModal, openChainModal, openConnectModal, mounted }) => {
        const ready = mounted;
        const connected = ready && account && chain;

        if (!ready) {
          return (
            <button className={cls} disabled>
              …
            </button>
          );
        }

        if (!connected) {
          return (
            <button className={cls} onClick={openConnectModal}>
              {label}
            </button>
          );
        }

        if (chain.unsupported) {
          return (
            <button className={`${cls} btn--danger`} onClick={openChainModal}>
              Wrong network
            </button>
          );
        }

        return (
          <button className={cls} onClick={openAccountModal}>
            {account.displayName}
          </button>
        );
      }}
    </ConnectButton.Custom>
  );
}
