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

function parseSemverTuple(ver: string): [number, number, number] {
  const parts = String(ver || "")
    .trim()
    .split(".")
    .map((p) => Number.parseInt(p.replace(/[^\d]/g, ""), 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemverTuple(a);
  const pb = parseSemverTuple(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function detectNativeShellVersion(): string | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent || "";
  const androidMatch = ua.match(/VisroSlotAndroid\/(\d+\.\d+\.\d+)/i);
  if (androidMatch) return androidMatch[1];
  const desktopMatch = ua.match(/VisroSlotDesktop\/(\d+\.\d+\.\d+)/i);
  if (desktopMatch) return desktopMatch[1];
  return null;
}

function hasGenuineAndroidApkMarkers(ua: string, appParam: string): boolean {
  if (appParam === "android") return true;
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
    return true;
  }
  return false;
}

function hasGenuinePcExeMarkers(ua: string, appParam: string): boolean {
  if (appParam === "pc") return true;
  if (window.visroDesktop || /VisroSlotDesktop/i.test(ua)) return true;
  return false;
}

function clearAccidentalShellMarkers() {
  try {
    window.sessionStorage.removeItem(APP_SHELL_SESSION_KEY);
    window.localStorage.removeItem(APP_SHELL_LOCAL_KEY);
    document.cookie = `${APP_SHELL_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
  } catch {
    // Ignore storage cleanup failures
  }
}

export function detectInstalledShellType(): "web" | "pc" | "android" {
  if (typeof window === "undefined") return "web";

  const params = new URLSearchParams(window.location.search);
  const appParam = (params.get("app") || "").toLowerCase();
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";

  if (hasGenuinePcExeMarkers(ua, appParam)) {
    persistDetectedShell("pc");
    return "pc";
  }

  if (hasGenuineAndroidApkMarkers(ua, appParam)) {
    persistDetectedShell("android");
    return "android";
  }

  // Only honor persisted shell markers if NOT a standard browser/Chrome PWA session
  const isAndroidChromeBrowser = /Android/i.test(ua) && /Chrome\//i.test(ua) && !/;\s*wv\)|\bwv\b|Version\/\d+\.\d+/i.test(ua);
  const isStandalonePwa =
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)")?.matches ||
    window.matchMedia?.("(display-mode: minimal-ui)")?.matches ||
    window.matchMedia?.("(display-mode: fullscreen)")?.matches ||
    (window.navigator as { standalone?: boolean }).standalone === true;

  if (isAndroidChromeBrowser) {
    // Chrome Android or website-installed Chrome Android PWA must NEVER be misclassified as an APK
    clearAccidentalShellMarkers();
    return "web";
  }

  try {
    const sess = window.sessionStorage.getItem(APP_SHELL_SESSION_KEY);
    if (sess === "pc") return "pc";
    if (sess === "android") return "android";
    const pers = window.localStorage.getItem(APP_SHELL_LOCAL_KEY);
    const cookieShell = readShellCookie();
    const persisted = pers || cookieShell;
    if (persisted === "pc") {
      // visroslot.exe launches isolated AppProfile with ?app=pc; website desktop Chrome PWA does not
      if (isStandalonePwa || !/Mobile|Android/i.test(ua)) {
        persistDetectedShell("pc");
        return "pc";
      }
    }
    if (persisted === "android" && !isStandalonePwa) {
      persistDetectedShell("android");
      return "android";
    }
  } catch {
    // Ignore storage access restrictions cleanly
  }

  return "web";
}

export function detectNeedsNativeShellUpgrade(): boolean {
  if (typeof window === "undefined") return false;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const params = new URLSearchParams(window.location.search);
  const appParam = (params.get("app") || "").toLowerCase();

  // Only flag Android APK shells that genuinely lack the external browser/download bridge (< v2.3.7)
  if (hasGenuineAndroidApkMarkers(ua, appParam)) {
    return !window.VisroAndroidNative?.openExternalUrl;
  }
  if (window.visroDesktop && !window.visroDesktop.openExternal) {
    return true;
  }
  return false;
}

export function detectInstalledAppContext(): boolean {
  if (typeof window === "undefined") return false;
  if (detectInstalledShellType() !== "web") return true;

  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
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

  return Boolean(standalone);
}

export function triggerNativeAppDownload(
  rawUrl: string,
  platform: "pc" | "android"
): "native-bridge" | "direct-download" {
  if (typeof window === "undefined") return "direct-download";
  let absUrl = rawUrl;
  try {
    absUrl = new URL(rawUrl, window.location.origin).toString();
  } catch {
    absUrl = `${window.location.origin}/api/download?platform=${platform}`;
  }

  if (window.VisroAndroidNative?.openExternalUrl) {
    const ok = window.VisroAndroidNative.openExternalUrl(absUrl);
    if (ok) return "native-bridge";
  }

  if (window.visroDesktop?.openExternal) {
    void window.visroDesktop.openExternal(absUrl);
    return "native-bridge";
  }

  try {
    const link = document.createElement("a");
    link.href = absUrl;
    link.download = platform === "android" ? "visroslot.apk" : "visroslot.exe";
    link.rel = "noopener noreferrer";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => link.remove(), 1500);
  } catch {
    // Fallback below
  }

  if (platform === "android" && !window.VisroAndroidNative?.openExternalUrl) {
    // Fallback for older Android WebView without VisroAndroidNative bridge: hand off via intent:// to external browser
    try {
      const parsed = new URL(absUrl);
      const intentUrl = `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=${parsed.protocol.replace(":", "")};action=android.intent.action.VIEW;end`;
      window.setTimeout(() => {
        try {
          window.location.assign(intentUrl);
        } catch {
          window.location.assign(absUrl);
        }
      }, 150);
    } catch {
      window.setTimeout(() => {
        window.location.assign(absUrl);
      }, 150);
    }
  }

  return "direct-download";
}

export function PwaRegistrar() {
  const [updateAvailable, setUpdateAvailable] = useState<{
    webVersion: string;
    releaseId: string;
    title: string;
    notes?: string;
    needsNativeUpgrade?: boolean;
    nativeDownloadUrl?: string;
    shellPlatform?: "pc" | "android";
  } | null>(null);
  const [updatingNow, setUpdatingNow] = useState(false);
  const [updateStatusNote, setUpdateStatusNote] = useState<string | null>(null);

  const applyLiveUpdate = async (
    newVer: string,
    newReleaseId: string,
    nativeDownloadUrl?: string,
    shellPlatform: "pc" | "android" = "android"
  ) => {
    setUpdatingNow(true);
    setUpdateStatusNote(null);

    let triggeredDownload = false;
    if (nativeDownloadUrl) {
      // Trigger download synchronously on click before any async await so user activation is never lost
      triggerNativeAppDownload(nativeDownloadUrl, shellPlatform);
      triggeredDownload = true;
      setUpdateStatusNote(
        shellPlatform === "android"
          ? "Download started — tap Install when Android prompts to update in-place."
          : "Download started — run the downloaded update if prompted."
      );
    }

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
    } catch {
      // Continue cleanly
    }

    if (triggeredDownload) {
      // Keep page alive so APK/EXE download or external browser handoff is not aborted by location.reload()
      window.setTimeout(() => {
        setUpdatingNow(false);
      }, 2200);
      return;
    }

    window.location.reload();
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
        const nativeBinVer = detectNativeShellVersion();
        const needsNativeUpgrade = detectNeedsNativeShellUpgrade();
        const nativeBinaryCurrent = Boolean(nativeBinVer && compareSemver(nativeBinVer, serverVer) >= 0);
        // Small updates apply directly in-app inside APK/EXE without reinstalling; only download binary when native bridge/binary upgrade is required
        const requiresBinaryDownload = Boolean(needsNativeUpgrade || data?.requiresNativeUpdate);

        const nativeDownloadUrl =
          requiresBinaryDownload && shellType === "android"
            ? String(data?.androidDownloadUrl || `${window.location.origin}/api/download?platform=android`)
            : requiresBinaryDownload && shellType === "pc" && (needsNativeUpgrade || window.visroDesktop)
            ? String(data?.pcDownloadUrl || `${window.location.origin}/api/download?platform=pc`)
            : undefined;
        if (!serverVer || !serverReleaseId) return;

        // If user directly installed the latest APK/EXE from website, sync storage silently with zero popup
        if (nativeBinaryCurrent && !needsNativeUpgrade && !forcePopup) {
          window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
          window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
          window.localStorage.removeItem(DISMISSED_MAJOR_UPDATE_KEY);
          setUpdateAvailable(null);
          return;
        }

        // Website browsers & website-installed Chrome/Edge PWAs always receive live web assets directly — never auto-show update popups
        if (shellType === "web" && !forcePopup) {
          const prevWebVer = window.localStorage.getItem(STORED_WEB_VERSION_KEY);
          if (prevWebVer !== serverVer) {
            window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
            window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
            swReg?.update().catch(() => {});
            if ("caches" in window) {
              await window.caches
                .keys()
                .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k).catch(() => {}))))
                .catch(() => {});
            }
            window.dispatchEvent(new CustomEvent("visroslot-update-synced", { detail: data }));
          } else {
            window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
            window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
          }
          setUpdateAvailable(null);
          return;
        }

        const prevVer = window.localStorage.getItem(STORED_WEB_VERSION_KEY);
        const prevRel = window.localStorage.getItem(STORED_RELEASE_ID_KEY);
        if (!prevVer || !prevRel) {
          window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
          window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
          if (!needsNativeUpgrade && !forcePopup) return;
        }

        const hasVersionDiff = Boolean(prevVer && prevRel && (prevVer !== serverVer || prevRel !== serverReleaseId));
        // Inside APK & EXE shells, show the premium Update Now popup whenever an update is available (updates in-place without reinstall for small updates)
        const shouldPromptPopup = forcePopup || needsNativeUpgrade || hasVersionDiff;

        if (!shouldPromptPopup) return;

        // App Update or Manual Check: notify & display premium Update Now popup box
        swReg?.update().catch(() => {});
        window.dispatchEvent(new CustomEvent("visroslot-update-available", { detail: data }));

        const dismissedRelease = window.localStorage.getItem(DISMISSED_MAJOR_UPDATE_KEY);
        if (!forcePopup && dismissedRelease === serverReleaseId) {
          return;
        }

        const notifyPref = window.localStorage.getItem(AUTO_NOTIFY_UPDATES_KEY) !== "false";
        if (forcePopup || notifyPref) {
          const title = requiresBinaryDownload
            ? `VISROSLOT App Update v${serverVer}`
            : String(data?.releaseTitle || `VISROSLOT Update v${serverVer}`);
          const notes = requiresBinaryDownload
            ? "Tap 🚀 Update Now to upgrade your app cleanly without uninstalling."
            : "Small in-app update ready — no reinstall required. Tap 🚀 Update Now!";
          setUpdateStatusNote(null);
          setUpdateAvailable({
            webVersion: serverVer,
            releaseId: serverReleaseId,
            title,
            notes,
            needsNativeUpgrade: requiresBinaryDownload,
            nativeDownloadUrl,
            shellPlatform: shellType === "pc" ? "pc" : "android",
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
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[150] max-w-lg w-[94%] rounded-2xl bg-gradient-to-br from-[#06261E] via-[#0B392C] to-[#123C30] text-white border border-[#C6A15B]/75 shadow-[0_20px_50px_rgba(4,61,46,0.48)] overflow-hidden"
      role="status"
      aria-live="polite"
    >
      <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#E6C782] to-transparent" />
      <div className="px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#C6A15B]/15 border border-[#C6A15B]/45 flex items-center justify-center shrink-0 text-lg leading-none select-none shadow-inner">
            <span aria-hidden="true">{updateAvailable.needsNativeUpgrade ? "💎" : "🚀"}</span>
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#C6A15B]/20 border border-[#C6A15B]/40 text-[10px] font-bold tracking-wider uppercase text-[#E6C782]">
              <span aria-hidden="true">💎</span>
              <span>
                {updateAvailable.needsNativeUpgrade
                  ? "App Upgrade Ready"
                  : "Instant Update · No Reinstall"}
              </span>
            </div>
            <div className="text-xs sm:text-sm font-bold text-white truncate">
              {updateAvailable.title}
            </div>
            <div className="text-[11px] text-[#D7E5DE] leading-snug line-clamp-2">
              {updateStatusNote ||
                updateAvailable.notes ||
                "Small update ready — apply instantly without reinstalling."}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              applyLiveUpdate(
                updateAvailable.webVersion,
                updateAvailable.releaseId,
                updateAvailable.nativeDownloadUrl,
                updateAvailable.shellPlatform || "android"
              )
            }
            disabled={updatingNow}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#E6C782] via-[#C6A15B] to-[#B68F48] hover:brightness-105 active:scale-95 text-[#06261E] font-extrabold text-xs inline-flex items-center gap-1.5 shadow-md transition-all cursor-pointer disabled:opacity-60"
          >
            {updatingNow ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <span aria-hidden="true">🚀</span>
            )}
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
            className="p-1.5 rounded-xl hover:bg-white/10 text-white/75 transition-colors cursor-pointer"
            aria-label="Dismiss update notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
