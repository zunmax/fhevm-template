"use client";

/**
 * @file app/page.tsx
 * @description Landing/Dashboard switch. Dashboard is `ssr:false` because it
 *   touches `window` and the WASM SDK at module-load.
 */

import dynamic from "next/dynamic";
import { useAccount } from "wagmi";
import { WebGLBackground } from "../components/WebGLBackground";
import { Landing } from "../components/Landing";

const Dashboard = dynamic(
  () => import("../components/Dashboard").then((m) => m.Dashboard),
  { ssr: false },
);

export default function Page() {
  const { isConnected } = useAccount();
  return (
    <div className="app">
      <WebGLBackground />
      <main className="app-main">{isConnected ? <Dashboard /> : <Landing />}</main>
    </div>
  );
}
