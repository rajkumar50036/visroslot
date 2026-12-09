"use client";

import { useEffect, useState } from "react";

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
      installAppUpdate?: (url: string) => Promise<boolean>;
      focusWindow?: () => Promise<boolean>;
    };
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
    VisroAndroidNative?: {
      isInstalledApp?: () => boolean;
      openExternalUrl?: (url: string) => boolean;
      installAppUpdate?: (url: string) => boolean;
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
export const NATIVE_EXE_NUM_KEY = "visroslot_native_exe_num";
export const AUTO_NOTIFY_UPDATES_KEY = "visroslot_auto_notify_updates";
export const DOWNLOADED_PC_KEY = "visroslot_downloaded_pc";
export const DOWNLOADED_MAC_KEY = "visroslot_downloaded_mac";
export const DOWNLOADED_IOS_KEY = "visroslot_downloaded_ios";
export const DOWNLOADED_ANDROID_KEY = "visroslot_downloaded_android";

export function readDownloadedPlatforms(): {
  pc: boolean;
  mac: boolean;
  ios: boolean;
  android: boolean;
} {
  if (typeof window === "undefined") return { pc: false, mac: false, ios: false, android: false };
  try {
    return {
      pc: window.localStorage.getItem(DOWNLOADED_PC_KEY) === "1",
      mac: window.localStorage.getItem(DOWNLOADED_MAC_KEY) === "1",
      ios: window.localStorage.getItem(DOWNLOADED_IOS_KEY) === "1",
      android: window.localStorage.getItem(DOWNLOADED_ANDROID_KEY) === "1",
    };
  } catch {
    return { pc: false, mac: false, ios: false, android: false };
  }
}

export function markPlatformDownloaded(platform: "pc" | "mac" | "ios" | "android") {
  if (typeof window === "undefined") return;
  try {
    const key =
      platform === "pc"
        ? DOWNLOADED_PC_KEY
        : platform === "mac"
        ? DOWNLOADED_MAC_KEY
        : platform === "ios"
        ? DOWNLOADED_IOS_KEY
        : DOWNLOADED_ANDROID_KEY;
    window.localStorage.setItem(key, "1");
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

export function detectNativeExeVersionNum(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const exeParam = params.get("exe");
    if (exeParam && /^\d{3,6}$/.test(exeParam)) {
      const parsed = Number.parseInt(exeParam, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        window.sessionStorage.setItem(NATIVE_EXE_NUM_KEY, String(parsed));
        return parsed;
      }
    }
    const stored = window.sessionStorage.getItem(NATIVE_EXE_NUM_KEY);
    if (stored && /^\d{3,6}$/.test(stored)) {
      return Number.parseInt(stored, 10);
    }
  } catch {
    // Ignore storage read restrictions
  }
  return null;
}

export async function applyInPlaceAppUpdate(
  targetVersion?: string,
  targetReleaseId?: string
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    window.VisroAndroidNative?.clearWebCache?.();
  } catch {
    // Ignore bridge errors cleanly
  }

  try {
    if ("caches" in window) {
      const keys = await window.caches.keys().catch(() => []);
      await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
    }
  } catch {
    // Proceed even if CacheStorage is restricted
  }

  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
      await Promise.all(
        regs.map(async (r) => {
          try {
            await r.update();
            r.waiting?.postMessage?.({ type: "SKIP_WAITING" });
          } catch {
            // Ignore single SW update failure
          }
        })
      );
    }
  } catch {
    // Proceed cleanly
  }

  const ver = String(targetVersion || "").trim();
  const rel = String(targetReleaseId || ver).trim();
  try {
    if (ver) {
      window.localStorage.setItem(STORED_WEB_VERSION_KEY, ver);
      window.sessionStorage.setItem(RELOADED_WEB_VERSION_KEY, ver);
    }
    if (rel) {
      window.localStorage.setItem(STORED_RELEASE_ID_KEY, rel);
      window.localStorage.setItem(DISMISSED_MAJOR_UPDATE_KEY, rel);
    }
    window.dispatchEvent(
      new CustomEvent("visroslot-update-synced", {
        detail: { webVersion: ver, releaseId: rel, inPlace: true },
      })
    );
  } catch {
    // Proceed cleanly
  }

  return true;
}

export async function installNativeAppUpdateInPlace(
  _rawUrl: string,
  platform: "pc" | "android",
  options?: { webVersion?: string; releaseId?: string; requiresNativeBinary?: boolean }
): Promise<"in-app" | "reloaded"> {
  if (typeof window === "undefined") return "reloaded";

  // Only invoke native APK/EXE package installer when an explicit breaking native binary update is required
  if (options?.requiresNativeBinary) {
    let absUrl = _rawUrl;
    try {
      absUrl = new URL(_rawUrl, window.location.origin).toString();
    } catch {
      absUrl = `${window.location.origin}/api/download?platform=${platform}`;
    }

    if (platform === "android" && window.VisroAndroidNative?.installAppUpdate) {
      const ok = window.VisroAndroidNative.installAppUpdate(absUrl);
      if (ok) return "in-app";
    }

    if (platform === "pc" && window.visroDesktop?.installAppUpdate) {
      try {
        const ok = await window.visroDesktop.installAppUpdate(absUrl);
        if (ok) return "in-app";
      } catch {
        // Fall through to in-place live web update without redirecting browser
      }
    }
  }

  await applyInPlaceAppUpdate(options?.webVersion, options?.releaseId);
  return "reloaded";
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

  if (appParam === "web") {
    clearAccidentalShellMarkers();
    return "web";
  }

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
    if (sess === "android") {
      if (/Android/i.test(ua)) return "android";
      clearAccidentalShellMarkers();
    }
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
    if (persisted === "android") {
      if (/Android/i.test(ua) && !isStandalonePwa) {
        persistDetectedShell("android");
        return "android";
      }
      // Clear stale ?app=android marker on non-Android desktop browsers so download buttons stay visible
      clearAccidentalShellMarkers();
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

interface NativeUpdatePromptData {
  webVersion: string;
  releaseId: string;
  shellType: "pc" | "android";
  downloadUrl: string;
}

export function PwaRegistrar() {
  const [updatePrompt, setUpdatePrompt] = useState<NativeUpdatePromptData | null>(null);
  const [updatingNative, setUpdatingNative] = useState(false);
  const [nativeStatusText, setNativeStatusText] = useState<string | null>(null);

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
        const nativeExeNum = detectNativeExeVersionNum();
        const serverExeNum = Number(data?.exeVersionNum || 0);
        const needsNativeUpgrade = detectNeedsNativeShellUpgrade();
        const nativeBinaryCurrent = Boolean(
          (nativeBinVer && compareSemver(nativeBinVer, serverVer) >= 0) ||
            (shellType === "pc" && nativeExeNum && serverExeNum > 0 && nativeExeNum >= serverExeNum)
        );

        if (!serverVer || !serverReleaseId) return;

        // Website browsers & website-installed Chrome/Edge PWAs always stay on latest live code automatically (never show popups)
        if (shellType === "web") {
          setUpdatePrompt(null);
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

        // Inside installed APK or EXE: show compact Update popup button when native binary is behind serverVer (so user updates in-place without visiting website)
        const dismissedRelease = window.localStorage.getItem(DISMISSED_MAJOR_UPDATE_KEY);
        if ((!nativeBinaryCurrent || needsNativeUpgrade) && dismissedRelease !== serverReleaseId) {
          const downloadUrl =
            shellType === "android"
              ? String(data?.androidDownloadUrl || data?.androidDownloadPath || "/api/download?platform=android")
              : String(data?.pcDownloadUrl || data?.pcDownloadPath || "/api/download?platform=pc");
          setUpdatePrompt({
            webVersion: serverVer,
            releaseId: serverReleaseId,
            shellType,
            downloadUrl,
          });
        } else {
          setUpdatePrompt(null);
        }

        // Keep web assets synced inside the native shell as well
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

        window.localStorage.setItem(STORED_WEB_VERSION_KEY, serverVer);
        window.localStorage.setItem(STORED_RELEASE_ID_KEY, serverReleaseId);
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

    const handleNativeUpdateStatus = (ev: Event) => {
      const status = (ev as CustomEvent<{ status?: string }>)?.detail?.status;
      if (status === "downloading") {
        setUpdatingNative(true);
        setNativeStatusText("Downloading...");
      } else if (status === "installing") {
        setUpdatingNative(false);
        setNativeStatusText("Tap Install");
      } else if (status === "permission_required") {
        setUpdatingNative(false);
        setNativeStatusText("Allow Install");
      } else if (status === "fallback") {
        setUpdatingNative(false);
        setNativeStatusText(null);
      }
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("visroslot-native-update-status", handleNativeUpdateStatus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("visroslot-native-update-status", handleNativeUpdateStatus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  if (!updatePrompt) return null;
  if (typeof window !== "undefined" && /^\/book(\/|$)/.test(window.location.pathname)) {
    return null;
  }

  const handlePopupUpdateClick = async () => {
    if (!updatePrompt) return;
    setUpdatingNative(true);
    setNativeStatusText("Updating...");
    try {
      await applyInPlaceAppUpdate(updatePrompt.webVersion, updatePrompt.releaseId);
      try {
        window.localStorage.setItem(DISMISSED_MAJOR_UPDATE_KEY, updatePrompt.releaseId);
      } catch {
        // Ignore storage failures
      }
      setNativeStatusText("Updated!");
      window.setTimeout(() => {
        setUpdatePrompt(null);
        setNativeStatusText(null);
        setUpdatingNative(false);
        window.location.reload();
      }, 350);
    } catch {
      setUpdatingNative(false);
      setNativeStatusText(null);
    }
  };

  const handleDismissPopup = () => {
    try {
      window.localStorage.setItem(DISMISSED_MAJOR_UPDATE_KEY, updatePrompt.releaseId);
    } catch {
      // Ignore storage failures
    }
    setUpdatePrompt(null);
  };

  return (
    <div
      role="dialog"
      aria-label="App Update Available"
      className="fixed bottom-4 right-4 z-[95] flex items-center gap-2 rounded-full bg-[#043D2E] text-white pl-1.5 pr-2 py-1.5 shadow-xl border border-[#C6A15B]/50 max-w-[92vw] print:hidden"
    >
      <img
        src="/assets/visroslot-circle-logo.png"
        alt="VISROSLOT"
        className="w-7 h-7 rounded-full shrink-0 border border-[#C6A15B]/50 bg-[#043D2E]"
      />
      <span className="text-xs font-semibold whitespace-nowrap pl-0.5">
        v{updatePrompt.webVersion}
      </span>
      <button
        type="button"
        onClick={handlePopupUpdateClick}
        disabled={updatingNative}
        className="px-3 py-1 rounded-full bg-[#C6A15B] hover:bg-[#b59049] text-[#043D2E] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
      >
        {nativeStatusText || (updatingNative ? "Updating..." : "Update")}
      </button>
      <button
        type="button"
        onClick={handleDismissPopup}
        aria-label="Dismiss update"
        className="w-5 h-5 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/15 text-[11px] cursor-pointer"
      >
        ×
      </button>
    </div>
  );
}
