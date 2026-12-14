"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { syncServerSessionCookie } from "@/lib/auth/clientAuthFetch";
import { resolveFlowDestination } from "@/lib/auth/resolveFlowDestination";
import FlowEntryGate from "@/components/auth/FlowEntryGate";

function RegisterGateWrapper() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const planParam = searchParams.get("plan") || "professional";
  const cycleParam = searchParams.get("cycle") || "monthly";
  const rawNext = searchParams.get("next");
  const typeParam = searchParams.get("type") === "customer" ? "customer" : "owner";

  useEffect(() => {
    const autoParam = searchParams.get("auto");
    const stepParam = searchParams.get("step");
    if (autoParam === "true" || stepParam === "plan") {
      router.replace(
        `/login?next=${encodeURIComponent(`/pricing?plan=${planParam}&cycle=${cycleParam}`)}`
      );
      return;
    }

    const { auth, db, isConfigured } = getFirebaseClient();
    if (!isConfigured || !auth || !db) return;

    let isMounted = true;
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!isMounted || !user) return;
      try {
        await syncServerSessionCookie(user);
        const res = await resolveFlowDestination(
          db,
          user.uid,
          user.email || "",
          typeParam,
          rawNext
        );
        if (isMounted && (res.hasPlan || (typeParam === "customer" && res.destination))) {
          router.replace(res.destination);
        }
      } catch {}
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [searchParams, planParam, cycleParam, rawNext, typeParam, router]);

  return <FlowEntryGate initialMode="signup" />;
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] flex items-center justify-center">
          <span className="font-mono text-xs text-[#404944] dark:text-[#D8DED8]">
            <LoadingText label="Loading" />
          </span>
        </div>
      }
    >
      <RegisterGateWrapper />
    </Suspense>
  );
}
