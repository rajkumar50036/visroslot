"use client";

import React, { useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import FlowEntryGate from "@/components/auth/FlowEntryGate";

function RegisterGateWrapper() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const planParam = searchParams.get("plan") || "professional";
  const cycleParam = searchParams.get("cycle") || "monthly";

  useEffect(() => {
    const autoParam = searchParams.get("auto");
    const stepParam = searchParams.get("step");
    if (autoParam === "true" || stepParam === "plan") {
      router.replace(
        `/login?next=${encodeURIComponent(`/checkout?plan=${planParam}&cycle=${cycleParam}`)}`
      );
    }
  }, [searchParams, planParam, cycleParam, router]);

  return <FlowEntryGate initialMode="signup" />;
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#046A38]" />
        </div>
      }
    >
      <RegisterGateWrapper />
    </Suspense>
  );
}
