"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";
import { ShieldCheck } from "lucide-react";

type TurnstileWidgetId = string;

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      theme?: "light" | "dark" | "auto";
      size?: "normal" | "flexible" | "compact";
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    }
  ) => TurnstileWidgetId;
  reset: (widgetId?: TurnstileWidgetId) => void;
  remove?: (widgetId?: TurnstileWidgetId) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

interface TurnstileWidgetProps {
  action?: string;
  resetNonce?: number;
  onTokenChange: (token: string) => void;
}

const DEFAULT_TURNSTILE_SITEKEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "0x4AAAAAAGjwhuZKDxHstnY-";

export function TurnstileWidget({
  action = "login",
  resetNonce = 0,
  onTokenChange,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<TurnstileWidgetId | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const [verified, setVerified] = useState(false);
  const [widgetError, setWidgetError] = useState(false);

  onTokenChangeRef.current = onTokenChange;

  const renderWidget = useCallback(() => {
    if (
      typeof window === "undefined" ||
      !window.turnstile ||
      !containerRef.current ||
      widgetIdRef.current !== null
    ) {
      return;
    }

    try {
      const isDark = document.documentElement.classList.contains("dark");
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: DEFAULT_TURNSTILE_SITEKEY,
        action,
        theme: isDark ? "dark" : "light",
        size: "flexible",
        callback: (token: string) => {
          setWidgetError(false);
          setVerified(Boolean(token));
          onTokenChangeRef.current(token);
        },
        "expired-callback": () => {
          setVerified(false);
          onTokenChangeRef.current("");
        },
        "error-callback": () => {
          setVerified(false);
          setWidgetError(true);
          onTokenChangeRef.current("");
        },
      });
    } catch {
      setWidgetError(true);
    }
  }, [action]);

  useEffect(() => {
    renderWidget();
    return () => {
      if (typeof window !== "undefined" && widgetIdRef.current !== null) {
        try {
          window.turnstile?.remove?.(widgetIdRef.current);
        } catch {
          // Ignore widget cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [renderWidget]);

  useEffect(() => {
    if (resetNonce === 0) return;
    setVerified(false);
    setWidgetError(false);
    onTokenChangeRef.current("");
    if (typeof window !== "undefined" && widgetIdRef.current !== null) {
      try {
        window.turnstile?.reset(widgetIdRef.current);
      } catch {
        // Ignore widget reset errors
      }
    }
  }, [resetNonce]);

  return (
    <div className="space-y-1.5">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={renderWidget}
      />
      <div className="rounded-[10px] bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] p-2.5 flex flex-col items-center justify-center min-h-[78px]">
        <div ref={containerRef} className="w-full flex justify-center" />
        <div className="w-full flex items-center justify-between pt-1.5 px-0.5 text-[11px] text-[#4B5751] dark:text-[#A6B5AD]">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck
              className={`w-3.5 h-3.5 ${
                verified
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-[#123C30] dark:text-[#C6A15B]"
              }`}
            />
            {widgetError
              ? "Security check failed — tap Retry"
              : verified
              ? "Cloudflare verified"
              : "Protected by Cloudflare Turnstile"}
          </span>
          {widgetError && (
            <button
              type="button"
              onClick={() => {
                setWidgetError(false);
                if (typeof window !== "undefined" && widgetIdRef.current !== null) {
                  window.turnstile?.reset(widgetIdRef.current);
                } else {
                  renderWidget();
                }
              }}
              className="text-[#123C30] dark:text-[#C6A15B] font-semibold hover:underline cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
