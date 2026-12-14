"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BackNavButton } from "@/components/navigation/BackNavButton";

const NAVBAR_ROUTES = new Set([
  "/about",
  "/cancellation-policy",
  "/contact",
  "/faq",
  "/features",
  "/for-businesses",
  "/help",
  "/how-it-works",
  "/pricing",
  "/profile",
  "/solutions",
]);

export function NativeAppBridge() {
  const router = useRouter();
  const pathname = usePathname() || "/";

  useEffect(() => {
    if (typeof window === "undefined") return;

    const onOnline = () => {
      document.documentElement.removeAttribute("data-visroslot-offline");
      window.dispatchEvent(new CustomEvent("visroslot-network-restored"));
      router.refresh();
    };

    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
    };
  }, [router]);

  const showFloatingBack =
    pathname !== "/" &&
    !pathname.startsWith("/app") &&
    !pathname.startsWith("/book/") &&
    !pathname.startsWith("/discover") &&
    !NAVBAR_ROUTES.has(pathname);

  if (!showFloatingBack) return null;

  return (
    <div className="fixed top-3 left-3 z-[85] print:hidden">
      <BackNavButton variant="floating" label="Back" />
    </div>
  );
}
