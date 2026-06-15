/**
 * @file main.tsx
 * @description React entry. Wires wagmi, RainbowKit, and React Query providers around the app.
 */

import React from "react";
import ReactDOM from "react-dom/client";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RainbowKitProvider, lightTheme } from "@rainbow-me/rainbowkit";
import "@rainbow-me/rainbowkit/styles.css";
import { config } from "./wagmi";
import { App } from "./App";
import "./styles.css";

const queryClient = new QueryClient();

const rkTheme = lightTheme({
  accentColor: "#111113",
  accentColorForeground: "#f5f3ee",
  borderRadius: "large",
  fontStack: "system",
  overlayBlur: "small",
});

rkTheme.colors.modalBackground = "#f5f3ee";
rkTheme.colors.modalBorder = "#e1ddd3";
rkTheme.colors.modalText = "#111113";
rkTheme.colors.modalTextSecondary = "#58564f";
rkTheme.colors.modalTextDim = "#89857b";
rkTheme.colors.closeButton = "#58564f";
rkTheme.colors.closeButtonBackground = "#eeebe3";
rkTheme.colors.generalBorder = "#e1ddd3";
rkTheme.colors.generalBorderDim = "#eeebe3";
rkTheme.colors.profileAction = "#ffffff";
rkTheme.colors.profileActionHover = "#eeebe3";
rkTheme.colors.profileForeground = "#f5f3ee";
rkTheme.colors.selectedOptionBorder = "#111113";
rkTheme.colors.standby = "#58564f";
rkTheme.colors.actionButtonBorder = "#e1ddd3";
rkTheme.colors.actionButtonBorderMobile = "#e1ddd3";
rkTheme.colors.actionButtonSecondaryBackground = "#ffffff";
rkTheme.colors.menuItemBackground = "#ffffff";
rkTheme.fonts.body =
  '"Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={rkTheme}>
          <App />
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </React.StrictMode>
);
