"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { readStoredCookieConsent } from "@/components/legal/CookieConsentBanner";

export function VisroSlotTracker() {
  const pathname = usePathname();
  const lastPathRef = useRef<string | null>(null);
  const [analyticsAllowed, setAnalyticsAllowed] = useState(false);

  useEffect(() => {
    const syncConsent = () => {
      const consent = readStoredCookieConsent();
      setAnalyticsAllowed(Boolean(consent?.analytics === true));
    };
    syncConsent();
    window.addEventListener("visroslot-cookie-consent-updated", syncConsent);
    return () => {
      window.removeEventListener("visroslot-cookie-consent-updated", syncConsent);
    };
  }, []);

  useEffect(() => {
    if (!pathname || !analyticsAllowed) return;

    // Exclude internal business dashboard, Super Admin, and Admin pages
    if (
      pathname.startsWith("/app") ||
      pathname.startsWith("/super-admin") ||
      pathname.startsWith("/admin") ||
      pathname.startsWith("/_")
    ) {
      return;
    }

    if (lastPathRef.current === `${pathname}:consented`) return;
    lastPathRef.current = `${pathname}:consented`;

    try {
      let vid = "";
      if (typeof window !== "undefined") {
        vid = localStorage.getItem("visroslot_vid") || "";
        if (!vid) {
          vid = "v_" + Math.random().toString(36).substring(2, 12) + Date.now().toString(36);
          localStorage.setItem("visroslot_vid", vid);
        }

        const device = /Mobi|Android/i.test(navigator.userAgent)
          ? "mobile"
          : /Tablet|iPad/i.test(navigator.userAgent)
          ? "tablet"
          : "desktop";

        let eventName = "page_view";
        if (pathname.includes("/pricing")) eventName = "pricing_view";
        else if (pathname.includes("/register")) eventName = "register_start";
        else if (pathname.startsWith("/book/")) eventName = "booking_portal_view";

        const payload = {
          visitorId: vid,
          eventName,
          path: pathname,
          referrer: document.referrer || "direct",
          device,
        };

        if (navigator.sendBeacon) {
          navigator.sendBeacon("/api/analytics/collect", JSON.stringify(payload));
        } else {
          fetch("/api/analytics/collect", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            keepalive: true,
          }).catch(() => {});
        }
      }
    } catch {
      // Non-blocking
    }
  }, [pathname, analyticsAllowed]);

  return null;
}
