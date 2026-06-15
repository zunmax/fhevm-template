"use client";

/**
 * @file Landing.tsx
 * @description Single-viewport hero; centered headline and CTAs, no scroll.
 */

import { ConnectPill } from "./ConnectPill";

export function Landing() {
  return (
    <section className="hero">
      <h1 className="hero-title">
        Count privately.<br />
        Verify <em>publicly</em>.
      </h1>

      <p className="hero-sub">
        A full-stack template for confidential Ethereum apps. Encrypted inputs,
        ACL-gated reads, and first-class decryption, without ever touching
        plaintext on-chain.
      </p>

      <div className="hero-cta">
        <ConnectPill size="lg" />
        <a
          className="btn btn--outline btn--lg"
          href="https://zama-skill.vercel.app"
          target="_blank"
          rel="noreferrer"
        >
          Install Zama Skill ↗
        </a>
      </div>
    </section>
  );
}
