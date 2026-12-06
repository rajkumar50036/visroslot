"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { RefreshCw, WifiOff } from "lucide-react";
import { BackNavButton } from "@/components/navigation/BackNavButton";

const NAVBAR_ROUTES = new Set([
  "/about",
  "/cancellation-policy",
  "/contact",
  "/faq",
  "/features",
  "/help",
  "/how-it-works",
  "/pricing",
  "/profile",
  "/solutions",
]);

export function NativeAppBridge() {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const [isOffline, setIsOffline] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncStatus = () => {
      const offlineNow = typeof navigator !== "undefined" && navigator.onLine === false;
      setIsOffline(offlineNow);
      if (offlineNow) {
        document.documentElement.setAttribute("data-visroslot-offline", "true");
      } else {
        document.documentElement.removeAttribute("data-visroslot-offline");
      }
    };

    const onOnline = () => {
      syncStatus();
      window.dispatchEvent(new CustomEvent("visroslot-network-restored"));
      router.refresh();
    };

    const onOffline = () => {
      syncStatus();
    };

    syncStatus();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [router]);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      const desktop = (window as any).visroDesktop;
      if (desktop?.retryConnection) {
        await desktop.retryConnection();
        return;
      }
      const res = await fetch("/api/app-version", { cache: "no-store" });
      if (res.ok) {
        setIsOffline(false);
        document.documentElement.removeAttribute("data-visroslot-offline");
        router.refresh();
      }
    } catch {
      setIsOffline(true);
    } finally {
      setRetrying(false);
    }
  };

  const showFloatingBack =
    pathname !== "/" &&
    !pathname.startsWith("/app") &&
    !pathname.startsWith("/book/") &&
    !NAVBAR_ROUTES.has(pathname);

  if (!isOffline && !showFloatingBack) return null;

  return (
    <>
      {showFloatingBack && (
        <div className="fixed top-3 left-3 z-[85] print:hidden">
          <BackNavButton variant="floating" label="Back" />
        </div>
      )}
      {isOffline && (
        <div
          role="alert"
          className="sticky top-0 z-[95] bg-rose-700 text-white px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shadow-md"
        >
          <div className="flex items-center gap-2 font-medium">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              You are offline. Live appointment availability and bookings are disabled until internet connection returns.
            </span>
          </div>
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white text-rose-800 font-bold text-[11px] hover:bg-rose-50 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${retrying ? "animate-spin" : ""}`} />
            <span>{retrying ? "Checking..." : "Retry"}</span>
          </button>
        </div>
      )}
    </>
  );
}
