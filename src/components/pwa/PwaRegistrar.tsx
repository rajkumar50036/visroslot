"use client";

import { useEffect } from "react";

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
      retryConnection?: () => void;
      clearWebCache?: () => void;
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
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (detectInstalledAppContext()) {
      window.dispatchEvent(new CustomEvent("visroslot-app-shell-detected"));
    }

    let swReg: ServiceWorkerRegistration | null = null;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((reg) => {
          swReg = reg;
          reg.update().catch(() => {});
        })
        .catch(() => {
          // Non-blocking fallback for unsupported browsers/webviews
        });
    }

    const purgeClientCaches = async () => {
      try {
        window.VisroAndroidNative?.clearWebCache?.();
      } catch {
        // Ignore bridge errors
      }
      swReg?.update().catch(() => {});
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.update().catch(() => {}))))
          .catch(() => {});
      }
      if ("caches" in window) {
        await window.caches
          .keys()
          .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k).catch(() => {}))))
          .catch(() => {});
      }
    };

    const safeOneTimeVersionReload = (serverVer: string) => {
      const alreadyReloadedVer = window.sessionStorage.getItem(RELOADED_WEB_VERSION_KEY);
      if (alreadyReloadedVer === serverVer) return;
      const p = window.location.pathname || "";
      if (/^\/(login|auth|checkout|book\/)/.test(p) || document.querySelector('[role="dialog"]')) {
        return;
      }
      window.sessionStorage.setItem(RELOADED_WEB_VERSION_KEY, serverVer);
      window.location.reload();
    };

    const checkAppVersion = async () => {
      try {
        const res = await fetch(`/api/app-version?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const serverVer = String(data?.webVersion || "").trim();
        const serverReleaseId = String(data?.releaseId || serverVer).trim();
        const shellType = detectInstalledShellType();
        const nativeBinVer = detectNativeShellVersion();
        const needsNativeUpgrade = detectNeedsNativeShellUpgrade();
        const nativeBinaryCurrent = Boolean(nativeBinVer && compareSemver(nativeBinVer, serverVer) >= 0);

        if (!serverVer || !serverReleaseId) return;

        // If user directly installed the latest APK/EXE from website, flush stale HTTP cache if needed and sync silently
        if (nativeBinaryCurrent && !needsNativeUpgrade) {
          const prevKnownVer = window.localStorage.getItem(STORED_WEB_VERSION_KEY);
          window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
          window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
          window.localStorage.removeItem(DISMISSED_MAJOR_UPDATE_KEY);
          if (prevKnownVer && prevKnownVer !== serverVer) {
            await purgeClientCaches();
            safeOneTimeVersionReload(serverVer);
          }
          return;
        }

        // Website browsers & website-installed Chrome/Edge PWAs always stay on latest live code automatically
        if (shellType === "web") {
          const prevWebVer = window.localStorage.getItem(STORED_WEB_VERSION_KEY);
          window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
          window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
          if (prevWebVer && prevWebVer !== serverVer) {
            await purgeClientCaches();
            window.dispatchEvent(new CustomEvent("visroslot-update-synced", { detail: data }));
            safeOneTimeVersionReload(serverVer);
          }
          return;
        }

        const prevVer = window.localStorage.getItem(STORED_WEB_VERSION_KEY);
        const prevRel = window.localStorage.getItem(STORED_RELEASE_ID_KEY);
        if (!prevVer || !prevRel) {
          window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
          window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
          return;
        }

        const hasVersionDiff = Boolean(prevVer !== serverVer || prevRel !== serverReleaseId);
        if (!hasVersionDiff) {
          return;
        }

        // Apply live updates silently across APK and EXE without popups or reinstalling
        window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
        window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
        window.localStorage.removeItem(DISMISSED_MAJOR_UPDATE_KEY);
        await purgeClientCaches();
        window.dispatchEvent(new CustomEvent("visroslot-update-synced", { detail: data }));

        if (prevVer !== serverVer) {
          safeOneTimeVersionReload(serverVer);
        }
      } catch {
        // Non-blocking background update check
      }
    };

    checkAppVersion();
    const intervalId = window.setInterval(() => checkAppVersion(), 30000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        checkAppVersion();
      }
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
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // Floating update popup box intentionally removed — updates apply silently in background
  return null;
}
