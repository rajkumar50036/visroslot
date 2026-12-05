"use client";

import React, { useEffect, useState } from "react";
import { Download, CheckCircle2, Monitor, X, ExternalLink } from "lucide-react";
import type { BeforeInstallPromptEvent } from "./PwaRegistrar";

type TargetPlatform = "pc" | "android";

interface AppDownloadButtonsProps {
  tone?: "light" | "emerald";
  className?: string;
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
  const [downloadedPlatform, setDownloadedPlatform] = useState<TargetPlatform | null>(null);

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
    };

    window.addEventListener("visroslot-install-ready", onReady);
    window.addEventListener("visroslot-app-installed", onInstalled);

    return () => {
      window.removeEventListener("visroslot-install-ready", onReady);
      window.removeEventListener("visroslot-app-installed", onInstalled);
    };
  }, []);

  const handleNativeInstall = async () => {
    const promptEvent =
      typeof window !== "undefined" ? (window.__visroslotInstallPrompt as BeforeInstallPromptEvent | null) : null;
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        window.__visroslotInstallPrompt = null;
        setCanPromptInstall(false);
        setIsInstalled(true);
      }
    } catch {
      // Non-blocking fallback
    }
  };

  const buttonClass =
    tone === "emerald"
      ? "w-full sm:w-auto px-5 py-2.5 rounded-[10px] text-sm font-medium text-[#FFFFFF] bg-[#FFFFFF]/10 hover:bg-[#FFFFFF]/20 border border-[#FFFFFF]/25 transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer"
      : "w-full sm:w-auto px-5 py-2.5 rounded-[10px] text-sm font-medium text-[#202923] dark:text-[#F2F4F2] bg-[#FFFFFF] dark:bg-[#141F1C] hover:bg-[#F3F6F4] dark:hover:bg-[#1B2A26] border border-[#DCE4DD] dark:border-[#243630] transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs";

  const iconAccent = tone === "emerald" ? "text-[#C6A15B]" : "text-[#046A38] dark:text-[#C6A15B]";

  return (
    <div className={`space-y-2.5 ${className}`}>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
        <a
          href="/api/download?platform=pc"
          download="VISROSLOT-PC-App.html"
          onClick={() => setDownloadedPlatform("pc")}
          className={buttonClass}
          data-testid="download-pc-btn"
        >
          <Monitor className={`w-4 h-4 shrink-0 ${iconAccent}`} />
          <span>{isInstalled ? "Download PC App" : "Download for PC"}</span>
          <Download className="w-3.5 h-3.5 opacity-70" />
        </a>

        <a
          href="/api/download?platform=android"
          download="VISROSLOT-Android-App.html"
          onClick={() => setDownloadedPlatform("android")}
          className={buttonClass}
          data-testid="download-android-btn"
        >
          <AndroidIcon className={`w-4 h-4 shrink-0 ${iconAccent}`} />
          <span>{isInstalled ? "Download Android App" : "Download for Android"}</span>
          <Download className="w-3.5 h-3.5 opacity-70" />
        </a>
      </div>

      {downloadedPlatform && (
        <div
          role="status"
          className={`max-w-xl mx-auto px-4 py-2.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 ${
            tone === "emerald"
              ? "bg-[#FFFFFF]/15 border border-[#FFFFFF]/25 text-white"
              : "bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
          }`}
        >
          <div className="flex items-center gap-2 text-left">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Downloading{" "}
              <strong>
                {downloadedPlatform === "pc" ? "VISROSLOT-PC-App.html" : "VISROSLOT-Android-App.html"}
              </strong>{" "}
              to your Downloads folder.
            </span>
          </div>
          <div className="flex items-center gap-2">
            {canPromptInstall && (
              <button
                type="button"
                onClick={handleNativeInstall}
                className="px-2.5 py-1 rounded-md bg-[#046A38] text-white font-semibold hover:bg-[#034D2B] inline-flex items-center gap-1 cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Install Shortcut</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDownloadedPlatform(null)}
              aria-label="Dismiss download notice"
              className="p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
