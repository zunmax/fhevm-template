"use client";

/**
 * @file Check.tsx
 * @description 16x16 checkmark SVG that draws in via CSS stroke-dashoffset on mount.
 */

export function Check() {
  return (
    <svg
      className="btn-check"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 12l5 5L20 6" />
    </svg>
  );
}
