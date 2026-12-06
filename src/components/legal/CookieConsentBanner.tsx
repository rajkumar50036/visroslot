"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cookie } from "lucide-react";

export const COOKIE_CONSENT_STORAGE_KEY = "visroslot_cookie_consent_v1";
export const COOKIE_CONSENT_COOKIE_NAME = "visroslot_cookie_consent";

export interface CookieConsentState {
  essential: true;
  analytics: boolean;
  version: string;
  updatedAt: string;
  choice: "ACCEPT_ALL" | "REJECT_OPTIONAL";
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
      choice: parsed.choice === "ACCEPT_ALL" || analytics ? "ACCEPT_ALL" : "REJECT_OPTIONAL",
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
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;

    const checkConsentState = () => {
      const isLoginPage =
        pathname === "/login" || pathname === "/signup" || pathname === "/register";
      if (!isLoginPage) {
        setBannerOpen(false);
        return;
      }

      const existing = readStoredCookieConsent();
      if (existing) {
        setBannerOpen(false);
        return;
      }

      const isKnownOldUser =
        typeof document !== "undefined" &&
        (window.localStorage.getItem("visroslot_known_user_v1") === "1" ||
          window.localStorage.getItem("visroslot_has_account") === "1" ||
          window.localStorage.getItem("visroslot_privacy_accepted_v1") === "1" ||
          document.cookie.includes("visroslot_known_user=1") ||
          document.cookie.includes("visroslot_privacy_accepted=1") ||
          document.cookie.includes("visroslot_session=") ||
          document.cookie.includes("slotora_session="));

      if (isKnownOldUser) {
        setBannerOpen(false);
        return;
      }

      const visitorId = window.localStorage.getItem("visroslot_vid") || "";
      if (visitorId) {
        fetch(`/api/cookies/preferences?visitorId=${encodeURIComponent(visitorId)}`, {
          cache: "no-store",
        })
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
                  pref.choice === "ACCEPT_ALL" || pref.analytics === true
                    ? "ACCEPT_ALL"
                    : "REJECT_OPTIONAL",
              };
              writeConsentBothLocal(hydrated);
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
    };

    checkConsentState();

    const onOpenSettings = () => {
      setBannerOpen(true);
    };
    const onAuthChanged = () => {
      checkConsentState();
    };

    window.addEventListener("visroslot-open-cookie-settings", onOpenSettings);
    window.addEventListener("visroslot-auth-changed", onAuthChanged);
    return () => {
      active = false;
      window.removeEventListener("visroslot-open-cookie-settings", onOpenSettings);
      window.removeEventListener("visroslot-auth-changed", onAuthChanged);
    };
  }, [pathname]);

  // Keep super-admin / admin routes clean unless explicitly opened via footer
  const hideBannerForAdmin = Boolean(
    pathname?.startsWith("/super-admin") || pathname?.startsWith("/admin/")
  );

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
      try {
        window.localStorage.setItem("visroslot_known_user_v1", "1");
        document.cookie = "visroslot_known_user=1; path=/; max-age=31536000; SameSite=Lax";
      } catch {}
      if (!analytics) {
        window.localStorage.removeItem("visroslot_vid");
      }
      setBannerOpen(false);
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
          page: pathname || "/",
        }),
      }).catch(() => {});
    } finally {
      setSaving(false);
      setBannerOpen(false);
    }
  };

  if (hideBannerForAdmin || !bannerOpen) {
    return null;
  }

  return (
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
          VISROSLOT uses strictly essential cookies for login sessions &amp; security. Optional first-party analytics remains off until you consent. Read our{" "}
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
          onClick={() => persistChoice(true, "ACCEPT_ALL")}
          className="px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white text-xs font-bold cursor-pointer"
        >
          Accept All
        </button>
      </div>
    </div>
  );
}
