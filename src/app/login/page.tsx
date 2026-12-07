"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { syncServerSessionCookie } from "@/lib/auth/clientAuthFetch";
import { resolveFlowDestination } from "@/lib/auth/resolveFlowDestination";
import FlowEntryGate from "@/components/auth/FlowEntryGate";
import { LoadingText } from "@/components/ui/LoadingText";

function LoginGateWrapper() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const typeParam = searchParams.get("type") === "customer" ? "customer" : "owner";
  const isLogout = searchParams.get("logout") === "true";
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (isLogout) return;
    const { auth, db, isConfigured } = getFirebaseClient();
    if (!isConfigured || !auth) return;

    let isMounted = true;
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!isMounted || !user) return;
      setChecking(true);
      await syncServerSessionCookie(user);
      if (typeof document !== "undefined") {
        document.cookie = `visroslot_session=${user.uid}; path=/; max-age=31536000; SameSite=Lax`;
        document.cookie = `slotora_session=${user.uid}; path=/; max-age=31536000; SameSite=Lax`;
      }
      try {
        window.localStorage.setItem("visroslot_has_account", "1");
      } catch {}
      if (db) {
        try {
          const res = await resolveFlowDestination(
            db,
            user.uid,
            user.email || "",
            typeParam,
            rawNext
          );
          if (isMounted) router.replace(res.destination);
        } catch {
          if (isMounted) router.replace(rawNext || "/");
        }
      } else {
        if (isMounted) router.replace(rawNext || "/");
      }
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [router, rawNext, typeParam, isLogout]);

  if (checking) {
    return (
      <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] flex flex-col items-center justify-center gap-3">
        <LoadingText label="Loading" className="text-[#404944] dark:text-[#D8DED8]" />
      </div>
    );
  }

  return <FlowEntryGate initialMode="signin" />;
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] flex flex-col items-center justify-center p-6 text-center space-y-4">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-[#10251D] dark:text-white">
              Sign in to VISROSLOT
            </h1>
            <p className="text-xs text-[#66736A] dark:text-[#A6B5AD]">
              Sign in with Google, email, or mobile OTP to manage bookings or appointments.
            </p>
          </div>
        </div>
      }
    >
      <LoginGateWrapper />
    </Suspense>
  );
}
