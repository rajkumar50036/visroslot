"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { resolveFlowDestination } from "@/lib/auth/resolveFlowDestination";
import { VisroSlotLogo } from "@/components/brand/VisroSlotLogo";

function OnboardingRedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const step = searchParams.get("step");
  const plan = searchParams.get("plan") || "professional";
  const cycle = searchParams.get("cycle") || "monthly";

  useEffect(() => {
    if (step === "plan") {
      router.replace(`/pricing?plan=${plan}&cycle=${cycle}`);
      return;
    }
    if (step === "profile") {
      router.replace("/create-business-profile");
      return;
    }
    if (step === "services") {
      router.replace("/app/services");
      return;
    }
    if (step === "staff") {
      router.replace("/app/staff");
      return;
    }
    if (step === "hours") {
      router.replace("/app/availability");
      return;
    }

    const { auth, db } = getFirebaseClient();
    if (!auth || !db) {
      router.replace("/");
      return;
    }

    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }
      try {
        const res = await resolveFlowDestination(db, user.uid, user.email || "", "owner", null);
        router.replace(res.destination);
      } catch {
        router.replace("/create-business-profile");
      }
    });

    return () => unsub();
  }, [router, step, plan, cycle]);

  return (
    <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] flex flex-col items-center justify-center gap-4">
      <VisroSlotLogo variant="full" size="xs" href={null} priority />
      <span className="font-mono text-xs text-[#404944] dark:text-[#D8DED8]">
        Opening your next step...
      </span>
    </div>
  );
}

export default function OnboardingPage() {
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
      <OnboardingRedirectContent />
    </Suspense>
  );
}
