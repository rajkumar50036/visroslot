"use client";

import React, { useEffect, useState } from "react";
import { PLATFORM_LOGO_ASSETS } from "./PlatformLogo";
import { detectInstalledShellType } from "@/components/pwa/PwaRegistrar";

const INTRO_SESSION_KEY = "visroslot_circle_intro_shown_v2";
let introHandledInRuntime = false;

/**
 * Displays a smooth circular brand emblem entrance animation once per app open
 * inside installed Windows PC (.exe) and Android (.apk) shells, while letting
 * website visitors on visroslot.com render immediately with zero splash delay.
 */
export function BrandLaunchSplash() {
  const [phase, setPhase] = useState<"idle" | "showing" | "fading" | "done">("idle");

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (introHandledInRuntime) {
      setPhase("done");
      return;
    }

    const pathname = window.location?.pathname || "/";
    const skipRoute =
      pathname.startsWith("/super-admin") || pathname.startsWith("/auth/app-google");
    const shellType = detectInstalledShellType();

    try {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const shownInSession = window.sessionStorage.getItem(INTRO_SESSION_KEY) === "1";

      // Skip blocking splash on normal web visits so LCP and page paint happen immediately
      if (shellType === "web" || reduced || skipRoute || shownInSession) {
        introHandledInRuntime = true;
        setPhase("done");
        return;
      }

      introHandledInRuntime = true;
      window.sessionStorage.setItem(INTRO_SESSION_KEY, "1");
    } catch {
      introHandledInRuntime = true;
    }

    setPhase("showing");
    const fadeTimer = window.setTimeout(() => setPhase("fading"), 320);
    const doneTimer = window.setTimeout(() => setPhase("done"), 560);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === "idle" || phase === "done") return null;

  return (
    <div
      aria-hidden="true"
      onClick={() => setPhase("done")}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#FAF9F6]/98 dark:bg-[#0E1513]/98 backdrop-blur-md transition-all duration-400 cursor-pointer select-none ${
        phase === "fading"
          ? "opacity-0 scale-[1.03] pointer-events-none"
          : "opacity-100 scale-100"
      }`}
    >
      <div className="relative flex flex-col items-center gap-4">
        {/* Expanding ambient gold orbital halo */}
        <div className="relative flex items-center justify-center w-36 h-36 sm:w-44 sm:h-44">
          <span className="absolute inset-0 rounded-full border-2 border-[#C6A15B]/45 animate-visro-halo" />
          <span className="absolute -inset-3 rounded-full border border-[#123C30]/20 dark:border-[#C6A15B]/25 animate-visro-halo-slow" />

          {/* Circular Emblem Entrance */}
          <div className="relative w-32 h-32 sm:w-40 sm:h-40 rounded-full overflow-hidden shadow-[0_20px_50px_-12px_rgba(18,60,48,0.45)] animate-visro-logo-splash">
            <img
              src={PLATFORM_LOGO_ASSETS.full}
              alt="VISROSLOT"
              className="w-full h-full object-contain rounded-full"
            />
            <span className="pointer-events-none absolute inset-0 rounded-full animate-visro-shimmer" />
          </div>
        </div>

        <div className="flex flex-col items-center text-center animate-visro-wordmark">
          <span className="font-display text-xl sm:text-2xl font-bold tracking-[0.22em] text-[#123C30] dark:text-[#C6A15B]">
            VISROSLOT
          </span>
          <span className="text-[11px] font-medium tracking-[0.18em] uppercase text-[#4B5751] dark:text-[#A6B5AD] mt-1">
            Every Slot. Simplified.
          </span>
        </div>
      </div>
    </div>
  );
}
