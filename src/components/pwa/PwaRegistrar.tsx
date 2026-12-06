"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

declare global {
  interface Window {
    __visroslotInstallPrompt?: BeforeInstallPromptEvent | null;
    visroDesktop?: {
      getAppInfo?: () => Promise<{ platform: string; version: string; appName: string }>;
      checkNetwork?: () => Promise<{ online: boolean }>;
      notify?: (payload: { title: string; body: string }) => Promise<boolean>;
      retryConnection?: () => Promise<void>;
      openExternal?: (url: string) => Promise<boolean>;
      focusWindow?: () => Promise<boolean>;
    };
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
    VisroAndroidNative?: {
      isInstalledApp?: () => boolean;
      openExternalUrl?: (url: string) => boolean;
    };
    androidBridge?: unknown;
    CapacitorCookiesAndroidInterface?: unknown;
    CapacitorHttpAndroidInterface?: unknown;
  }
}

export const APP_SHELL_SESSION_KEY = "visroslot_installed_app";
export const APP_SHELL_LOCAL_KEY = "visroslot_installed_shell";
export const APP_SHELL_COOKIE_NAME = "visroslot_shell";
export const RELOADED_WEB_VERSION_KEY = "visroslot_reloaded_web_version";
export const STORED_WEB_VERSION_KEY = "visroslot_web_version";
export const STORED_RELEASE_ID_KEY = "visroslot_release_id";
export const DISMISSED_MAJOR_UPDATE_KEY = "visroslot_dismissed_major_release";
export const AUTO_NOTIFY_UPDATES_KEY = "visroslot_auto_notify_updates";
export const DOWNLOADED_PC_KEY = "visroslot_downloaded_pc";
export const DOWNLOADED_ANDROID_KEY = "visroslot_downloaded_android";

export function readDownloadedPlatforms(): { pc: boolean; android: boolean } {
  if (typeof window === "undefined") return { pc: false, android: false };
  try {
    return {
      pc: window.localStorage.getItem(DOWNLOADED_PC_KEY) === "1",
      android: window.localStorage.getItem(DOWNLOADED_ANDROID_KEY) === "1",
    };
  } catch {
    return { pc: false, android: false };
  }
}

export function markPlatformDownloaded(platform: "pc" | "android") {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      platform === "pc" ? DOWNLOADED_PC_KEY : DOWNLOADED_ANDROID_KEY,
      "1"
    );
    window.dispatchEvent(new CustomEvent("visroslot-app-downloaded", { detail: { platform } }));
  } catch {
    // Ignore storage access restrictions cleanly
  }
}

function persistDetectedShell(shell: "pc" | "android") {
  try {
    window.sessionStorage.setItem(APP_SHELL_SESSION_KEY, shell);
    window.localStorage.setItem(APP_SHELL_LOCAL_KEY, shell);
    document.cookie = `${APP_SHELL_COOKIE_NAME}=${shell}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignore storage/cookie access restrictions cleanly
  }
}

function readShellCookie(): "pc" | "android" | null {
  if (typeof document === "undefined") return null;
  try {
    const match = document.cookie.match(/(?:^|;\s*)visroslot_shell=(pc|android)(?:;|$)/i);
    if (match) {
      const val = match[1].toLowerCase();
      if (val === "pc" || val === "android") return val;
    }
  } catch {
    // Ignore cookie read restrictions
  }
  return null;
}

export function detectInstalledShellType(): "web" | "pc" | "android" {
  if (typeof window === "undefined") return "web";

  const params = new URLSearchParams(window.location.search);
  const appParam = (params.get("app") || "").toLowerCase();
  if (appParam === "pc" || appParam === "android") {
    persistDetectedShell(appParam);
    return appParam;
  }

  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  if (window.visroDesktop || /VisroSlotDesktop/i.test(ua)) {
    persistDetectedShell("pc");
    return "pc";
  }

  if (
    window.VisroAndroidNative?.isInstalledApp?.() ||
    typeof window.VisroAndroidNative !== "undefined" ||
    typeof window.androidBridge !== "undefined" ||
    typeof window.CapacitorCookiesAndroidInterface !== "undefined" ||
    typeof window.CapacitorHttpAndroidInterface !== "undefined" ||
    Boolean(window.Capacitor) ||
    window.Capacitor?.isNativePlatform?.() ||
    /VisroSlotAndroid/i.test(ua) ||
    (/Android/i.test(ua) && (/;\s*wv\)/i.test(ua) || /\bwv\b/i.test(ua) || /\bVersion\/\d+\.\d+/i.test(ua))) ||
    (typeof document !== "undefined" && document.referrer.toLowerCase().startsWith("android-app://"))
  ) {
    persistDetectedShell("android");
    return "android";
  }

  try {
    const sess = window.sessionStorage.getItem(APP_SHELL_SESSION_KEY);
    if (sess === "pc" || sess === "android") return sess;
    const pers = window.localStorage.getItem(APP_SHELL_LOCAL_KEY);
    if (pers === "pc" || pers === "android") return pers;
  } catch {
    // Ignore storage access restrictions cleanly
  }

  const cookieShell = readShellCookie();
  if (cookieShell) {
    persistDetectedShell(cookieShell);
    return cookieShell;
  }

  const standalone =
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)")?.matches ||
    window.matchMedia?.("(display-mode: minimal-ui)")?.matches ||
    window.matchMedia?.("(display-mode: fullscreen)")?.matches ||
    (window.navigator as { standalone?: boolean }).standalone === true ||
    (!/Android|iPhone|iPad|iPod|Mobi/i.test(ua) &&
      !window.opener &&
      (window as any).menubar?.visible === false &&
      (window as any).toolbar?.visible === false);

  if (standalone) {
    const shell = /Android/i.test(ua) ? "android" : "pc";
    persistDetectedShell(shell);
    return shell;
  }

  return "web";
}

export function detectNeedsNativeShellUpgrade(): boolean {
  if (typeof window === "undefined") return false;
  const shell = detectInstalledShellType();
  if (shell === "android") {
    return !window.VisroAndroidNative?.openExternalUrl;
  }
  if (shell === "pc") {
    return Boolean(window.visroDesktop && !window.visroDesktop.openExternal);
  }
  return false;
}

export function detectInstalledAppContext(): boolean {
  return detectInstalledShellType() !== "web";
}

export function PwaRegistrar() {
  const [updateAvailable, setUpdateAvailable] = useState<{
    webVersion: string;
    releaseId: string;
    title: string;
    notes?: string;
    needsNativeUpgrade?: boolean;
    nativeDownloadUrl?: string;
  } | null>(null);
  const [updatingNow, setUpdatingNow] = useState(false);

  const applyLiveUpdate = async (
    newVer: string,
    newReleaseId: string,
    nativeDownloadUrl?: string
  ) => {
    setUpdatingNow(true);
    try {
      window.localStorage.setItem(STORED_WEB_VERSION_KEY, newVer);
      window.localStorage.setItem(STORED_RELEASE_ID_KEY, newReleaseId);
      window.localStorage.removeItem(DISMISSED_MAJOR_UPDATE_KEY);
      if ("caches" in window) {
        const keys = await window.caches.keys().catch(() => []);
        await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => {})));
      }
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
        await reg?.update().catch(() => {});
      }
      if (nativeDownloadUrl) {
        if (window.VisroAndroidNative?.openExternalUrl) {
          window.VisroAndroidNative.openExternalUrl(nativeDownloadUrl);
        } else if (window.visroDesktop?.openExternal) {
          await window.visroDesktop.openExternal(nativeDownloadUrl);
        } else {
          window.open(nativeDownloadUrl, "_blank", "noopener,noreferrer");
        }
      }
    } finally {
      window.location.reload();
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (detectInstalledAppContext()) {
      window.dispatchEvent(new CustomEvent("visroslot-app-shell-detected"));
    }

    let swReg: ServiceWorkerRegistration | null = null;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          swReg = reg;
          reg.update().catch(() => {});
        })
        .catch(() => {
          // Non-blocking fallback for unsupported browsers/webviews
        });
    }

    let lastNotifiedReleaseId = "";

    const checkAppVersion = async (forcePopup = false) => {
      try {
        const res = await fetch(`/api/app-version?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const serverVer = String(data?.webVersion || "").trim();
        const serverReleaseId = String(data?.releaseId || serverVer).trim();
        const isBigUpdate = Boolean(data?.isMajorUpdate);
        const shellType = detectInstalledShellType();
        const needsNativeUpgrade = detectNeedsNativeShellUpgrade();
        const nativeDownloadUrl = needsNativeUpgrade
          ? shellType === "android"
            ? String(data?.androidDownloadUrl || `${window.location.origin}/api/download?platform=android`)
            : String(data?.pcDownloadUrl || `${window.location.origin}/api/download?platform=pc`)
          : undefined;
        if (!serverVer || !serverReleaseId) return;

        const prevVer = window.localStorage.getItem(STORED_WEB_VERSION_KEY);
        const prevRel = window.localStorage.getItem(STORED_RELEASE_ID_KEY);
        if (!prevVer || !prevRel) {
          window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
          window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
          if (!needsNativeUpgrade && !forcePopup) return;
        }

        const hasVersionDiff = Boolean(prevVer && prevRel && (prevVer !== serverVer || prevRel !== serverReleaseId));
        const shouldPromptPopup = forcePopup || needsNativeUpgrade || (isBigUpdate && hasVersionDiff);

        // Standard feature/bugfix updates insert silently across Web, APK, and EXE without any popup
        if (hasVersionDiff && !isBigUpdate && !needsNativeUpgrade && !forcePopup) {
          window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
          window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
          swReg?.update().catch(() => {});
          if ("caches" in window) {
            await window.caches
              .keys()
              .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k).catch(() => {}))))
              .catch(() => {});
          }
          setUpdateAvailable(null);
          window.dispatchEvent(new CustomEvent("visroslot-update-synced", { detail: data }));

          // Inside APK/EXE shells, silently refresh cached HTML/JS once per webVersion (no popup)
          if (detectInstalledAppContext() && prevVer !== serverVer) {
            const alreadyReloadedVer = window.sessionStorage.getItem(RELOADED_WEB_VERSION_KEY);
            if (alreadyReloadedVer !== serverVer) {
              window.sessionStorage.setItem(RELOADED_WEB_VERSION_KEY, serverVer);
              window.location.reload();
            }
          }
          return;
        }

        if (!shouldPromptPopup) return;

        // Major Update or Native Upgrade or Manual Check: notify & display popup banner
        swReg?.update().catch(() => {});
        window.dispatchEvent(new CustomEvent("visroslot-update-available", { detail: data }));

        const dismissedRelease = window.localStorage.getItem(DISMISSED_MAJOR_UPDATE_KEY);
        if (!forcePopup && dismissedRelease === serverReleaseId) {
          return;
        }

        const notifyPref = window.localStorage.getItem(AUTO_NOTIFY_UPDATES_KEY) !== "false";
        if (forcePopup || notifyPref) {
          const title = needsNativeUpgrade
            ? `VISROSLOT App Update Available (v${serverVer})`
            : String(data?.releaseTitle || `VISROSLOT Major Update v${serverVer}`);
          const notes = needsNativeUpgrade
            ? "Tap Update Now to upgrade your installed app in-place without uninstalling."
            : String(
                data?.releaseNotes ||
                  "A major VISROSLOT update is available. Tap Update Now to apply."
              );
          setUpdateAvailable({
            webVersion: serverVer,
            releaseId: serverReleaseId,
            title,
            notes,
            needsNativeUpgrade,
            nativeDownloadUrl,
          });

          if (!forcePopup && lastNotifiedReleaseId !== serverReleaseId) {
            lastNotifiedReleaseId = serverReleaseId;
            if (window.visroDesktop?.notify) {
              window.visroDesktop.notify({ title, body: notes }).catch(() => {});
            } else if ("Notification" in window && Notification.permission === "granted") {
              try {
                new Notification(title, {
                  body: notes,
                  icon: "/assets/visroslot-logo.png",
                  tag: `visro-update-${serverReleaseId}`,
                });
              } catch {
                // Ignore Notification errors on restricted WebViews
              }
            }
          }
        }
      } catch {
        // Non-blocking background update check
      }
    };

    checkAppVersion(false);
    const intervalId = window.setInterval(() => checkAppVersion(false), 30000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        checkAppVersion(false);
      }
    };
    const handleManualPopupCheck = () => {
      checkAppVersion(true);
    };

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
    window.addEventListener("visroslot-check-update-popup", handleManualPopupCheck);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("visroslot-check-update-popup", handleManualPopupCheck);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  if (!updateAvailable) {
    return null;
  }

  return (
    <div
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[150] max-w-lg w-[94%] rounded-2xl bg-[#123C30] text-white border border-[#C6A15B]/60 shadow-2xl px-4 py-3 flex items-center justify-between gap-3"
      role="status"
      aria-live="polite"
    >
      <div className="min-w-0">
        <div className="text-xs font-bold text-[#C6A15B] truncate">
          {updateAvailable.title}
        </div>
        <div className="text-[11px] text-white/85 truncate">
          {updateAvailable.notes || "Tap Update Now to load the latest changes."}
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() =>
            applyLiveUpdate(
              updateAvailable.webVersion,
              updateAvailable.releaseId,
              updateAvailable.nativeDownloadUrl
            )
          }
          disabled={updatingNow}
          className="px-3 py-1.5 rounded-lg bg-[#C6A15B] text-[#123C30] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${updatingNow ? "animate-spin" : ""}`} />
          <span>{updatingNow ? "Updating..." : "Update Now"}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            try {
              window.localStorage.setItem(DISMISSED_MAJOR_UPDATE_KEY, updateAvailable.releaseId);
            } catch {
              // Ignore storage restrictions
            }
            setUpdateAvailable(null);
          }}
          className="p-1.5 rounded-lg hover:bg-white/10 text-white/75 cursor-pointer"
          aria-label="Dismiss update notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
