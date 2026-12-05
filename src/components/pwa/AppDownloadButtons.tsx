"use client";

import React from "react";
import { Download, Monitor } from "lucide-react";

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
  const buttonClass =
    tone === "emerald"
      ? "w-full sm:w-auto px-5 py-2.5 rounded-[10px] text-sm font-medium text-[#FFFFFF] bg-[#FFFFFF]/10 hover:bg-[#FFFFFF]/20 border border-[#FFFFFF]/25 transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer"
      : "w-full sm:w-auto px-5 py-2.5 rounded-[10px] text-sm font-medium text-[#202923] dark:text-[#F2F4F2] bg-[#FFFFFF] dark:bg-[#141F1C] hover:bg-[#F3F6F4] dark:hover:bg-[#1B2A26] border border-[#DCE4DD] dark:border-[#243630] transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs";

  const iconAccent = tone === "emerald" ? "text-[#C6A15B]" : "text-[#046A38] dark:text-[#C6A15B]";

  return (
    <div className={`flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 ${className}`}>
      <a
        href="/downloads/VISROSLOT-PC.exe"
        download="VISROSLOT-PC.exe"
        className={buttonClass}
        data-testid="download-pc-btn"
      >
        <Monitor className={`w-4 h-4 shrink-0 ${iconAccent}`} />
        <span>Download for PC</span>
        <Download className="w-3.5 h-3.5 opacity-70" />
      </a>

      <a
        href="/downloads/VISROSLOT-Android.apk"
        download="VISROSLOT-Android.apk"
        className={buttonClass}
        data-testid="download-android-btn"
      >
        <AndroidIcon className={`w-4 h-4 shrink-0 ${iconAccent}`} />
        <span>Download for Android</span>
        <Download className="w-3.5 h-3.5 opacity-70" />
      </a>
    </div>
  );
}
