"use client";

import React, { useEffect, useState } from "react";
import { Download, CheckCircle2, X, Copy, Check, ExternalLink } from "lucide-react";
import type { BeforeInstallPromptEvent } from "./PwaRegistrar";

type TargetPlatform = "windows" | "android";

interface AppDownloadButtonsProps {
  tone?: "light" | "emerald";
  className?: string;
}

function WindowsIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M3 4.5L11.2 3.3V11.3H3V4.5ZM12.3 3.1L21 1.8V11.3H12.3V3.1ZM3 12.4H11.2V20.5L3 19.3V12.4ZM12.3 12.4H21V22.1L12.3 20.8V12.4Z" />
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

export function AppDownloadButtons({ tone = "light", className = "" }: AppDownloadButtonsProps) {
  const [canPromptInstall, setCanPromptInstall] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [guidePlatform, setGuidePlatform] = useState<TargetPlatform | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    setIsInstalled(Boolean(standalone));
    setCanPromptInstall(Boolean(window.__visroslotInstallPrompt));

    const onReady = () => setCanPromptInstall(Boolean(window.__visroslotInstallPrompt));
    const onInstalled = () => {
      setIsInstalled(true);
      setCanPromptInstall(false);
      setGuidePlatform(null);
    };

    window.addEventListener("visroslot-install-ready", onReady);
    window.addEventListener("visroslot-app-installed", onInstalled);

    return () => {
      window.removeEventListener("visroslot-install-ready", onReady);
      window.removeEventListener("visroslot-app-installed", onInstalled);
    };
  }, []);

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
          setIsInstalled(true);
          return;
        }
      } catch {
        // Fallback smoothly to non-blocking instructions
      }
    }

    setGuidePlatform(platform);
  };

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
    <>
      <div className={`flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 ${className}`}>
        <button
          type="button"
          onClick={() => handleInstallClick("windows")}
          className={buttonClass}
          data-testid="download-windows-btn"
        >
          <WindowsIcon className={`w-4 h-4 shrink-0 ${iconAccent}`} />
          <span>{isInstalled ? "Windows App Ready" : "Download for Windows"}</span>
          {isInstalled ? (
            <CheckCircle2 className="w-3.5 h-3.5 opacity-80" />
          ) : (
            <Download className="w-3.5 h-3.5 opacity-70" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleInstallClick("android")}
          className={buttonClass}
          data-testid="download-android-btn"
        >
          <AndroidIcon className={`w-4 h-4 shrink-0 ${iconAccent}`} />
          <span>{isInstalled ? "Android App Ready" : "Download for Android"}</span>
          {isInstalled ? (
            <CheckCircle2 className="w-3.5 h-3.5 opacity-80" />
          ) : (
            <Download className="w-3.5 h-3.5 opacity-70" />
          )}
        </button>
      </div>

      {guidePlatform && (
        <div
          className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Install VISROSLOT on ${guidePlatform === "windows" ? "Windows" : "Android"}`}
          onClick={() => setGuidePlatform(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] p-6 text-left shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-[#046A38]/10 text-[#046A38] dark:bg-[#046A38]/25 dark:text-[#C6A15B]">
                  {guidePlatform === "windows" ? (
                    <WindowsIcon className="w-5 h-5" />
                  ) : (
                    <AndroidIcon className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161B18] dark:text-white">
                    {guidePlatform === "windows"
                      ? "Install VISROSLOT for Windows"
                      : "Install VISROSLOT for Android"}
                  </h3>
                  <p className="text-xs text-[#66736A] dark:text-[#A6B5AD]">
                    Works seamlessly across desktop, mobile, and tablets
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

            {isInstalled ? (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>VISROSLOT is already installed on this device.</span>
              </div>
            ) : guidePlatform === "windows" ? (
              <ol className="space-y-2.5 text-sm text-[#202923]/85 dark:text-[#FAF9F6]/85 list-decimal pl-5">
                <li>
                  Open this page in <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> on Windows.
                </li>
                <li>
                  Click the <strong>Install app</strong> icon in the address bar (or open{" "}
                  <strong>Menu → Apps / Cast, save, and share → Install VISROSLOT</strong>).
                </li>
                <li>
                  Click <strong>Install</strong> to add VISROSLOT to your Windows Desktop and Start Menu.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-[#202923]/85 dark:text-[#FAF9F6]/85 list-decimal pl-5">
                <li>
                  Open this page in <strong>Google Chrome</strong> on your Android phone or tablet.
                </li>
                <li>
                  Tap the <strong>⋮ Menu</strong> button in the top-right corner.
                </li>
                <li>
                  Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>) to launch VISROSLOT with full-screen &amp; booking alert support.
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
                  <span>Install Now</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyUrl}
                className="px-3.5 py-2 rounded-lg border border-[#E6EBE5] dark:border-[#243630] text-xs font-medium text-[#202923] dark:text-[#FAF9F6] hover:bg-[#F8FAF8] dark:hover:bg-[#1A2A24] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#046A38]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUrl ? "Link Copied" : "Copy Website Link"}</span>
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
    </>
  );
}
