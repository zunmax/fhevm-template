"use client";

/**
 * @file Spinner.tsx
 * @description 14x14 rotating ring driven by CSS keyframes; drop inside `.btn--busy` for loading state.
 */

export function Spinner() {
  return <span className="btn-spin" aria-hidden />;
}
