"use client";

import { useEffect } from "react";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

declare global {
  interface Window {
    __visroslotInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Non-blocking fallback for unsupported browsers/webviews
      });
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__visroslotInstallPrompt = e as BeforeInstallPromptEvent;
      window.dispatchEvent(new CustomEvent("visroslot-install-ready"));
    };

    const handleAppInstalled = () => {
      window.__visroslotInstallPrompt = null;
      window.dispatchEvent(new CustomEvent("visroslot-app-installed"));
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  return null;
}
