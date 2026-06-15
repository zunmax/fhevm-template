/**
 * @file App.tsx
 * @description Root shell; switches between the landing hero and the dashboard based on wallet connection.
 */

import { useAccount } from "wagmi";
import { WebGLBackground } from "./components/WebGLBackground";
import { Dashboard } from "./components/Dashboard";
import { Landing } from "./components/Landing";

export function App() {
  const { isConnected } = useAccount();

  return (
    <div className="app">
      <WebGLBackground />

      <main className="app-main">
        {isConnected ? <Dashboard /> : <Landing />}
      </main>
    </div>
  );
}
