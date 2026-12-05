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

export const APP_SHELL_SESSION_KEY = "visroslot_installed_app";

export function detectInstalledAppContext(): boolean {
  if (typeof window === "undefined") return false;

  const params = new URLSearchParams(window.location.search);
  const appParam = (params.get("app") || "").toLowerCase();
  if (appParam === "pc" || appParam === "android") {
    try {
      window.sessionStorage.setItem(APP_SHELL_SESSION_KEY, appParam);
    } catch {
      // Ignore storage access restrictions cleanly
    }
    return true;
  }

  try {
    if (window.sessionStorage.getItem(APP_SHELL_SESSION_KEY)) {
      return true;
    }
  } catch {
    // Ignore storage access restrictions cleanly
  }

  const standalone =
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    (window.navigator as { standalone?: boolean }).standalone === true;

  return Boolean(standalone);
}

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (detectInstalledAppContext()) {
      window.dispatchEvent(new CustomEvent("visroslot-app-shell-detected"));
    }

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

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "h") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("visroslot-open-shortcut"));
      }
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return null;
}
