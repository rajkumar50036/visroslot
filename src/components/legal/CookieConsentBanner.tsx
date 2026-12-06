"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cookie, ShieldCheck, SlidersHorizontal, X } from "lucide-react";

export const COOKIE_CONSENT_STORAGE_KEY = "visroslot_cookie_consent_v1";
export const COOKIE_CONSENT_COOKIE_NAME = "visroslot_cookie_consent";

export interface CookieConsentState {
  essential: true;
  analytics: boolean;
  version: string;
  updatedAt: string;
  choice: "ACCEPT_ALL" | "REJECT_OPTIONAL" | "CUSTOM";
}

function parseConsentPayload(raw: string | null | undefined): CookieConsentState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.analytics !== "boolean" && !parsed?.choice) return null;
    const analytics = parsed.analytics === true;
    return {
      essential: true,
      analytics,
      version: String(parsed.version || "v2.0"),
      updatedAt: String(parsed.updatedAt || parsed.updated_at || ""),
      choice: parsed.choice || (analytics ? "ACCEPT_ALL" : "REJECT_OPTIONAL"),
    };
  } catch {
    return null;
  }
}

function readConsentFromDocumentCookie(): CookieConsentState | null {
  if (typeof document === "undefined") return null;
  try {
    const escaped = COOKIE_CONSENT_COOKIE_NAME.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
    if (!match) return null;
    return parseConsentPayload(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

function writeConsentBothLocal(state: CookieConsentState) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(state);
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, serialized);
  } catch {}
  try {
    const secureAttr = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${COOKIE_CONSENT_COOKIE_NAME}=${encodeURIComponent(serialized)}; path=/; max-age=31536000; SameSite=Lax${secureAttr}`;
  } catch {}
}

export function readStoredCookieConsent(): CookieConsentState | null {
  if (typeof window === "undefined") return null;
  try {
    const fromStorage = parseConsentPayload(
      window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY)
    );
    if (fromStorage) {
      if (!readConsentFromDocumentCookie()) {
        writeConsentBothLocal(fromStorage);
      }
      return fromStorage;
    }
    const fromCookie = readConsentFromDocumentCookie();
    if (fromCookie) {
      try {
        window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(fromCookie));
      } catch {}
      return fromCookie;
    }
    return null;
  } catch {
    return null;
  }
}

export function CookieConsentBanner() {
  const pathname = usePathname();
  const [bannerOpen, setBannerOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const existing = readStoredCookieConsent();
    if (existing) {
      setAnalyticsEnabled(existing.analytics);
      setBannerOpen(false);
    } else {
      const hasSessionOrVisitor =
        typeof document !== "undefined" &&
        (document.cookie.includes("visroslot_session=") ||
          document.cookie.includes("slotora_session=") ||
          Boolean(window.localStorage.getItem("visroslot_vid")));

      if (hasSessionOrVisitor) {
        const visitorId = window.localStorage.getItem("visroslot_vid") || "";
        fetch(
          `/api/cookies/preferences${visitorId ? `?visitorId=${encodeURIComponent(visitorId)}` : ""}`,
          { cache: "no-store" }
        )
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (!active) return;
            const pref = data?.preference;
            if (pref && (typeof pref.analytics === "boolean" || pref.choice)) {
              const hydrated: CookieConsentState = {
                essential: true,
                analytics: pref.analytics === true,
                version: String(pref.version || "v2.0"),
                updatedAt: String(pref.updated_at || new Date().toISOString()),
                choice:
                  pref.choice || (pref.analytics ? "ACCEPT_ALL" : "REJECT_OPTIONAL"),
              };
              writeConsentBothLocal(hydrated);
              setAnalyticsEnabled(hydrated.analytics);
              setBannerOpen(false);
            } else {
              setBannerOpen(true);
            }
          })
          .catch(() => {
            if (active && !readStoredCookieConsent()) {
              setBannerOpen(true);
            }
          });
      } else {
        setBannerOpen(true);
      }
    }

    const onOpenSettings = () => {
      const current = readStoredCookieConsent();
      setAnalyticsEnabled(Boolean(current?.analytics));
      setCustomizeOpen(true);
    };

    window.addEventListener("visroslot-open-cookie-settings", onOpenSettings);
    return () => {
      active = false;
      window.removeEventListener("visroslot-open-cookie-settings", onOpenSettings);
    };
  }, []);

  // Keep super-admin / admin routes clean unless explicitly opened via footer
  const hideBannerForAdmin =
    Boolean(pathname?.startsWith("/super-admin") || pathname?.startsWith("/admin/")) &&
    !customizeOpen;

  const persistChoice = async (
    analytics: boolean,
    choice: CookieConsentState["choice"]
  ) => {
    setSaving(true);
    const nowIso = new Date().toISOString();
    const state: CookieConsentState = {
      essential: true,
      analytics,
      version: "v2.0",
      updatedAt: nowIso,
      choice,
    };

    try {
      writeConsentBothLocal(state);
      if (!analytics) {
        window.localStorage.removeItem("visroslot_vid");
      }
      setAnalyticsEnabled(analytics);
      setBannerOpen(false);
      setCustomizeOpen(false);
      window.dispatchEvent(
        new CustomEvent("visroslot-cookie-consent-updated", { detail: state })
      );

      let visitorId = "";
      if (analytics) {
        visitorId = window.localStorage.getItem("visroslot_vid") || "";
      }

      await fetch("/api/cookies/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          analytics,
          choice,
          version: "v2.0",
          visitorId,
        }),
      }).catch(() => {});
    } finally {
      setSaving(false);
      setBannerOpen(false);
      setCustomizeOpen(false);
    }
  };

  if (hideBannerForAdmin || (!bannerOpen && !customizeOpen)) {
    return null;
  }

  return (
    <>
      {bannerOpen && !customizeOpen && (
        <div
          role="dialog"
          aria-label="Cookie Preferences"
          className="fixed bottom-4 left-4 right-4 z-[70] max-w-4xl mx-auto p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0E1814] border border-[#D8DED8] dark:border-[#22322D] shadow-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="space-y-1.5 pr-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#10251D] dark:text-white">
              <Cookie className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6] shrink-0" />
              <span>Your Privacy &amp; Cookie Choices</span>
            </div>
            <p className="text-xs text-[#404944] dark:text-[#A6B5AD] leading-relaxed">
              VISRO SLOT uses strictly essential cookies for login sessions &amp; security. Optional first-party analytics remains off until you consent. Read our{" "}
              <Link href="/cookie-policy" className="text-[#046A38] dark:text-[#9EF6B6] underline font-semibold">
                Cookie Policy
              </Link>{" "}
              and{" "}
              <Link href="/privacy-policy" className="text-[#046A38] dark:text-[#9EF6B6] underline font-semibold">
                Privacy Policy
              </Link>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={() => persistChoice(false, "REJECT_OPTIONAL")}
              className="px-3.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] bg-[#FAF9F3] dark:bg-[#14201B] text-[#10251D] dark:text-white text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#1A2A24] cursor-pointer"
            >
              Reject Optional Cookies
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setCustomizeOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] bg-white dark:bg-[#14201B] text-[#10251D] dark:text-white text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Customize Preferences</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => persistChoice(true, "ACCEPT_ALL")}
              className="px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white text-xs font-bold cursor-pointer"
            >
              Accept All
            </button>
          </div>
        </div>
      )}

      {customizeOpen && (
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-label="Customize Cookie Preferences"
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#0E1814] border border-[#D8DED8] dark:border-[#22322D] p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E8EDE9] dark:border-[#22322D]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#046A38] dark:text-[#9EF6B6]" />
                <h2 className="font-display text-lg font-bold text-[#10251D] dark:text-white">
                  Cookie &amp; Storage Preferences
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCustomizeOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white"
                aria-label="Close cookie preferences"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-4 rounded-2xl bg-[#FAF9F3] dark:bg-[#14201B] border border-[#D8DED8] dark:border-[#22322D] flex items-start justify-between gap-3">
                <div>
                  <div className="font-bold text-[#10251D] dark:text-white">
                    Essential Cookies &amp; Session Storage
                  </div>
                  <p className="text-[#404944] dark:text-[#A6B5AD] mt-1 leading-relaxed">
                    Always active for secure sign-in, session protection, theme settings, and saving your cookie consent choice.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                  Always Active
                </span>
              </div>

              <label className="p-4 rounded-2xl bg-white dark:bg-[#14201B] border border-[#D8DED8] dark:border-[#22322D] flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-bold text-[#10251D] dark:text-white">
                    First-Party Analytics Cookies
                  </div>
                  <p className="text-[#404944] dark:text-[#A6B5AD] mt-1 leading-relaxed">
                    Helps VISRO measure anonymous page visits and booking funnel health via first-party telemetry. Disabled by default.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={analyticsEnabled}
                  onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#046A38] shrink-0"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8EDE9] dark:border-[#22322D]">
              <button
                type="button"
                disabled={saving}
                onClick={() => persistChoice(false, "REJECT_OPTIONAL")}
                className="px-3.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] text-xs font-semibold text-[#10251D] dark:text-white cursor-pointer"
              >
                Reject Optional
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistChoice(analyticsEnabled, "CUSTOM")}
                  className="px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white text-xs font-bold cursor-pointer"
                >
                  Save Preferences
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
