"use client";

import React, { useEffect, useState } from "react";
import { Download, Monitor, X, Copy, Check, ExternalLink } from "lucide-react";
import {
  detectInstalledAppContext,
  markPlatformDownloaded,
  type BeforeInstallPromptEvent,
} from "./PwaRegistrar";
import { VISRO_APP_VERSION } from "@/lib/appVersion";

type TargetPlatform = "pc" | "mac" | "android";

interface AppDownloadButtonsProps {
  tone?: "light" | "emerald";
  subtitle?: string;
  listenForShortcutKey?: boolean;
  className?: string;
}

function AppleIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

function AndroidIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85a.637.637 0 0 0-.83.22l-1.88 3.24a11.43 11.43 0 0 0-8.94 0L5.65 5.67a.643.643 0 0 0-.87-.2c-.28.18-.37.54-.22.83L6.4 9.48A10.78 10.78 0 0 0 1 18h22a10.78 10.78 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" />
    </svg>
  );
}

export function AppDownloadButtons({
  tone = "light",
  subtitle,
  listenForShortcutKey = false,
  className = "",
}: AppDownloadButtonsProps) {
  const [ready, setReady] = useState(false);
  const [insideApp, setInsideApp] = useState(true);
  const [canPromptInstall, setCanPromptInstall] = useState(false);
  const [guidePlatform, setGuidePlatform] = useState<TargetPlatform | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleInstallClick = async (platform: TargetPlatform) => {
    const promptEvent =
      typeof window !== "undefined" ? (window.__visroslotInstallPrompt as BeforeInstallPromptEvent | null) : null;

    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice.outcome === "accepted") {
          window.__visroslotInstallPrompt = null;
          setCanPromptInstall(false);
          setInsideApp(true);
          return;
        }
      } catch {
        // Fall through smoothly to non-blocking shortcut guide
      }
    }

    setGuidePlatform(platform);
  };

  useEffect(() => {
    const refreshDetection = () => {
      const detected = detectInstalledAppContext();
      setInsideApp(detected);
      return detected;
    };

    refreshDetection();
    setReady(true);
    setCanPromptInstall(Boolean(window.__visroslotInstallPrompt));

    const t1 = window.setTimeout(refreshDetection, 200);
    const t2 = window.setTimeout(refreshDetection, 800);

    const syncShell = () => refreshDetection();
    const onReady = () => setCanPromptInstall(Boolean(window.__visroslotInstallPrompt));
    const onInstalled = () => {
      setInsideApp(true);
      setCanPromptInstall(false);
      setGuidePlatform(null);
    };
    const onShortcutKey = () => {
      if (!listenForShortcutKey) return;
      if (!detectInstalledAppContext()) {
        const isMobile = typeof navigator !== "undefined" && /Android|Mobi/i.test(navigator.userAgent);
        handleInstallClick(isMobile ? "android" : "pc");
      }
    };

    window.addEventListener("visroslot-app-shell-detected", syncShell);
    document.addEventListener("deviceready", syncShell);
    window.addEventListener("visroslot-install-ready", onReady);
    window.addEventListener("visroslot-app-installed", onInstalled);
    if (listenForShortcutKey) {
      window.addEventListener("visroslot-open-shortcut", onShortcutKey);
    }

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("visroslot-app-shell-detected", syncShell);
      document.removeEventListener("deviceready", syncShell);
      window.removeEventListener("visroslot-install-ready", onReady);
      window.removeEventListener("visroslot-app-installed", onInstalled);
      if (listenForShortcutKey) {
        window.removeEventListener("visroslot-open-shortcut", onShortcutKey);
      }
    };
  }, [listenForShortcutKey]);

  if (!ready || insideApp) {
    return null;
  }

  const handleCopyUrl = async () => {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard failures cleanly
    }
  };

  const buttonClass =
    tone === "emerald"
      ? "w-full sm:w-auto px-5 py-2.5 rounded-[10px] text-sm font-medium text-[#FFFFFF] bg-[#FFFFFF]/10 hover:bg-[#FFFFFF]/20 border border-[#FFFFFF]/25 transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer"
      : "w-full sm:w-auto px-5 py-2.5 rounded-[10px] text-sm font-medium text-[#202923] dark:text-[#F2F4F2] bg-[#FFFFFF] dark:bg-[#141F1C] hover:bg-[#F3F6F4] dark:hover:bg-[#1B2A26] border border-[#DCE4DD] dark:border-[#243630] transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs";

  const iconAccent = tone === "emerald" ? "text-[#C6A15B]" : "text-[#046A38] dark:text-[#C6A15B]";

  return (
    <div className={`space-y-2.5 ${className}`}>
      <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5">
        <a
          href="/api/download?platform=pc"
          download="visroslot.exe"
          onClick={() => markPlatformDownloaded("pc")}
          className={buttonClass}
          data-testid="download-pc-btn"
          title="Download VISROSLOT for PC (.exe)"
        >
          <Monitor className={`w-4 h-4 shrink-0 ${iconAccent}`} />
          <span>Download for PC</span>
          <Download className="w-3.5 h-3.5 opacity-70" />
        </a>

        {VISRO_APP_VERSION.macDmgAvailable ? (
          <a
            href="/api/download?platform=mac"
            download="VISRO.dmg"
            onClick={() => markPlatformDownloaded("mac")}
            className={buttonClass}
            data-testid="download-mac-btn"
            title="Download VISROSLOT for Mac (.dmg)"
          >
            <AppleIcon className={`w-4 h-4 shrink-0 ${iconAccent}`} />
            <span>Download for Mac</span>
            <Download className="w-3.5 h-3.5 opacity-70" />
          </a>
        ) : (
          <button
            type="button"
            onClick={() => {
              markPlatformDownloaded("mac");
              void handleInstallClick("mac");
            }}
            className={buttonClass}
            data-testid="download-mac-btn"
            title="Install VISROSLOT on Mac (macOS)"
          >
            <AppleIcon className={`w-4 h-4 shrink-0 ${iconAccent}`} />
            <span>Download for Mac</span>
            <Download className="w-3.5 h-3.5 opacity-70" />
          </button>
        )}

        <a
          href="/api/download?platform=android"
          download="visroslot.apk"
          onClick={() => markPlatformDownloaded("android")}
          className={buttonClass}
          data-testid="download-android-btn"
          title="Download VISROSLOT for Android (.apk)"
        >
          <AndroidIcon className={`w-4 h-4 shrink-0 ${iconAccent}`} />
          <span>Download for Android</span>
          <Download className="w-3.5 h-3.5 opacity-70" />
        </a>
      </div>

      <div className="flex items-center justify-center text-xs text-[#66736A] dark:text-[#A6B5AD]">
        <span className="opacity-85">
          {subtitle ? `${subtitle} · ` : ""}v{VISRO_APP_VERSION.webVersion} · Publisher: VISRO SLOT
        </span>
      </div>

      {guidePlatform && (
        <div
          className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Install VISROSLOT on ${guidePlatform === "pc" ? "PC" : guidePlatform === "mac" ? "Mac" : "Android"}`}
          onClick={() => setGuidePlatform(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] p-6 text-left shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-[#046A38]/10 text-[#046A38] dark:bg-[#046A38]/25 dark:text-[#C6A15B]">
                  {guidePlatform === "pc" ? (
                    <Monitor className="w-5 h-5" />
                  ) : guidePlatform === "mac" ? (
                    <AppleIcon className="w-5 h-5" />
                  ) : (
                    <AndroidIcon className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161B18] dark:text-white">
                    {guidePlatform === "pc"
                      ? "Add VISROSLOT to PC Home & Desktop"
                      : guidePlatform === "mac"
                      ? "Install VISROSLOT on Mac (macOS)"
                      : "Add VISROSLOT to Android Home Screen"}
                  </h3>
                  <p className="text-xs text-[#66736A] dark:text-[#A6B5AD]">
                    Zero Gatekeeper or security blocks · Sign in once, opens your workspace automatically
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuidePlatform(null)}
                className="p-1.5 rounded-lg text-[#66736A] hover:text-[#161B18] dark:text-[#A6B5AD] dark:hover:text-white cursor-pointer"
                aria-label="Close install dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {guidePlatform === "pc" ? (
              <ol className="space-y-2.5 text-sm text-[#202923]/85 dark:text-[#FAF9F6]/85 list-decimal pl-5">
                <li>
                  In <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong>, click the{" "}
                  <strong>Install app</strong> icon in the address bar — or open{" "}
                  <strong>⋮ Menu → Cast, save, and share → Create shortcut…</strong> (tick{" "}
                  <strong>Open as window</strong>).
                </li>
                <li>
                  Pin the shortcut to your Desktop / Taskbar (quick open key: <strong>Alt + H</strong> here anytime).
                </li>
                <li>
                  Enter your login once — launching from the Home shortcut automatically signs you into your profile.
                </li>
              </ol>
            ) : guidePlatform === "mac" ? (
              <ol className="space-y-2.5 text-sm text-[#202923]/85 dark:text-[#FAF9F6]/85 list-decimal pl-5">
                <li>
                  In <strong>Safari</strong> on macOS, open <strong>File → Add to Dock…</strong> to install VISRO SLOT directly to your Mac Dock and Applications.
                </li>
                <li>
                  Or in <strong>Google Chrome</strong> on Mac, click the <strong>Install app</strong> icon in the address bar.
                </li>
                <li>
                  Sign in once with Google or email — opening the Mac Dock icon takes you straight into your workspace.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-[#202923]/85 dark:text-[#FAF9F6]/85 list-decimal pl-5">
                <li>
                  In <strong>Google Chrome</strong> on Android, tap the <strong>⋮ Menu</strong> in the top-right corner.
                </li>
                <li>
                  Tap <strong>Add to Home screen</strong> → <strong>Install</strong>.
                </li>
                <li>
                  Sign in once — opening the VISROSLOT Home screen icon takes you straight into your profile automatically.
                </li>
              </ol>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-end gap-2 border-t border-[#E6EBE5] dark:border-[#243630]">
              {canPromptInstall && (
                <button
                  type="button"
                  onClick={() => handleInstallClick(guidePlatform)}
                  className="px-4 py-2 rounded-lg bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Add Shortcut Now</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyUrl}
                className="px-3.5 py-2 rounded-lg border border-[#E6EBE5] dark:border-[#243630] text-xs font-medium text-[#202923] dark:text-[#FAF9F6] hover:bg-[#F8FAF8] dark:hover:bg-[#1A2A24] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#046A38]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUrl ? "Link Copied" : "Copy Link"}</span>
              </button>
              <button
                type="button"
                onClick={() => setGuidePlatform(null)}
                className="px-4 py-2 rounded-lg bg-[#123C30] text-white text-xs font-semibold hover:bg-[#0D2E25] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Continue in Browser</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
