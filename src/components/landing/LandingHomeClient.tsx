"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import Navbar from "@/components/landing/Navbar";
import Hero from "@/components/landing/Hero";

// Code-split below-the-fold sections for fast initial load and mobile performance
const Features = dynamic(() => import("@/components/landing/Features"), {
  ssr: true,
});
const Pricing = dynamic(() => import("@/components/landing/Pricing"), {
  ssr: true,
});
const FAQ = dynamic(() => import("@/components/landing/FAQ"), {
  ssr: true,
});
const FounderHighlight = dynamic(
  () => import("@/components/landing/FounderHighlight"),
  {
    ssr: true,
  }
);
const FinalCTA = dynamic(() => import("@/components/landing/FinalCTA"), {
  ssr: true,
});
const Footer = dynamic(() => import("@/components/landing/Footer"), {
  ssr: true,
});

export default function LandingHomeClient() {
  const router = useRouter();
  const [isSignedInUnpaid, setIsSignedInUnpaid] = useState(false);
  const [checkingRedirect, setCheckingRedirect] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("logout") === "true") {
      try {
        window.localStorage.removeItem("visroslot_has_account");
      } catch {}
      document.cookie = "visroslot_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      document.cookie = "slotora_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      return;
    }

    const hasCookie =
      typeof document !== "undefined" &&
      (document.cookie.includes("visroslot_session=") ||
        document.cookie.includes("slotora_session=") ||
        document.cookie.includes("visroslot_user_sig="));
    const hasFirebaseLocal = (() => {
      try {
        return Object.keys(window.localStorage).some((k) => k.startsWith("firebase:authUser:"));
      } catch {
        return false;
      }
    })();
    const isNativeShell = Boolean(
      /\bapp=(android|pc)\b/i.test(window.location.search) ||
        (window as any).VisroAndroidNative ||
        (window as any).visroDesktop
    );
    const hasRememberedAuth =
      window.localStorage.getItem("visroslot_has_account") === "1" ||
      hasFirebaseLocal ||
      isNativeShell ||
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;

    if (!hasCookie && !hasRememberedAuth) return;
    setCheckingRedirect(true);

    let isMounted = true;
    let unsubscribe = () => {};

    Promise.all([
      import("@/lib/firebase/client"),
      import("@/lib/auth/resolveFlowDestination"),
    ])
      .then(([{ getFirebaseClient }, { resolveFlowDestination }]) => {
        if (!isMounted) return;
        const { auth, db, isConfigured } = getFirebaseClient();
        if (!isConfigured || !auth) return;

        unsubscribe = auth.onAuthStateChanged(async (user) => {
          if (!isMounted) return;
          if (!user) {
            setIsSignedInUnpaid(false);
            setCheckingRedirect(false);
            return;
          }

          if (typeof document !== "undefined") {
            document.cookie = `visroslot_session=${user.uid}; path=/; max-age=31536000; SameSite=Lax`;
            document.cookie = `slotora_session=${user.uid}; path=/; max-age=31536000; SameSite=Lax`;
          }
          try {
            window.localStorage.setItem("visroslot_has_account", "1");
          } catch {}
          await import("@/lib/auth/clientAuthFetch")
            .then(({ syncServerSessionCookie }) => syncServerSessionCookie(user))
            .catch(() => {});

          if (!db) {
            setIsSignedInUnpaid(true);
            return;
          }

          try {
            const res = await resolveFlowDestination(
              db,
              user.uid,
              user.email || "",
              "owner",
              null
            );
            if (!isMounted) return;

            if (!res.hasPlan && res.role === "OWNER") {
              setIsSignedInUnpaid(true);
              setCheckingRedirect(false);
            } else {
              router.replace(res.destination);
            }
          } catch {
            if (isMounted) {
              setIsSignedInUnpaid(true);
              setCheckingRedirect(false);
            }
          }
        });
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [router]);

  if (checkingRedirect) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] flex items-center justify-center px-6">
        <div className="text-center space-y-2">
          <div className="w-7 h-7 mx-auto rounded-full border-2 border-[#046A38] border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-[#202923] dark:text-[#F2F4F2]">
            Opening your VISROSLOT workspace...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#161B18] dark:bg-[#0E1513] dark:text-[#F2F4F2] font-sans transition-colors duration-200 selection:bg-[#123C30] selection:text-white">
      <Navbar />

      <main>
        <Hero isSignedIn={isSignedInUnpaid} />
        <Features />
        <Pricing />
        <FAQ />
        <FounderHighlight />
        <FinalCTA isSignedIn={isSignedInUnpaid} />
      </main>

      <Footer />
    </div>
  );
}
