"use client";

import React from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

interface BackNavButtonProps {
  fallbackHref?: string;
  label?: string;
  variant?: "icon" | "pill" | "header" | "floating";
  className?: string;
  hideOnHome?: boolean;
}

export function BackNavButton({
  fallbackHref,
  label,
  variant = "icon",
  className = "",
  hideOnHome = true,
}: BackNavButtonProps) {
  const router = useRouter();
  const pathname = usePathname() || "/";

  if (hideOnHome && pathname === "/") {
    return null;
  }

  const resolvedFallback =
    fallbackHref ||
    (pathname.startsWith("/app/") && pathname !== "/app/overview"
      ? "/app/overview"
      : "/");

  const handleBack = async () => {
    if (typeof window === "undefined") return;

    try {
      const desktop = (window as any).visroDesktop;
      if (desktop?.canGoBack && desktop?.goBack) {
        const canGo = await desktop.canGoBack().catch(() => false);
        if (canGo) {
          await desktop.goBack().catch(() => {});
          return;
        }
      }
    } catch {
      // Fallback cleanly to SPA history
    }

    const beforeHref = window.location.href;
    if (window.history.length > 1) {
      router.back();
      window.setTimeout(() => {
        if (window.location.href === beforeHref) {
          router.push(resolvedFallback);
        }
      }, 150);
    } else {
      router.push(resolvedFallback);
    }
  };

  const baseStyles: Record<NonNullable<BackNavButtonProps["variant"]>, string> = {
    icon:
      "inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/90 dark:bg-navy-900/90 border border-slate-200 dark:border-navy-700 text-slate-700 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-navy-800 hover:text-[#046A38] dark:hover:text-[#C49A46] transition-all shadow-xs cursor-pointer shrink-0",
    header:
      "inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] text-[#202923] dark:text-[#F2F4F2] hover:text-[#046A38] dark:hover:text-[#C6A15B] hover:border-[#046A38]/40 transition-colors cursor-pointer shrink-0",
    pill:
      "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-navy-800 hover:text-[#046A38] dark:hover:text-[#C49A46] transition-all shadow-xs cursor-pointer shrink-0",
    floating:
      "inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/95 dark:bg-[#141F1C]/95 backdrop-blur-md border border-[#E8EDE9] dark:border-[#22322D] text-xs font-semibold text-[#202923] dark:text-[#F2F4F2] hover:text-[#046A38] dark:hover:text-[#C6A15B] shadow-md transition-all cursor-pointer shrink-0",
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label="Go back"
      title="Go back"
      data-visro-back-button="true"
      className={`${baseStyles[variant]} ${className}`.trim()}
    >
      <ArrowLeft className="w-4 h-4 shrink-0" />
      {label ? <span>{label}</span> : null}
    </button>
  );
}
