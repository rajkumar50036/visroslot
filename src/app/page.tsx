"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { resolveFlowDestination } from "@/lib/auth/resolveFlowDestination";
import FlowEntryGate from "@/components/auth/FlowEntryGate";
import PostLoginFlowPage from "@/components/landing/PostLoginFlowPage";

type ViewState = "checking" | "entry" | "post_login" | "redirecting";

function HomeFlowController() {
  const router = useRouter();
  const [view, setView] = useState<ViewState>(() => {
    if (typeof document !== "undefined") {
      const hasCookie =
        document.cookie.includes("visroslot_session=") ||
        document.cookie.includes("slotora_session=");
      return hasCookie ? "checking" : "entry";
    }
    return "entry";
  });

  useEffect(() => {
    let isMounted = true;
    const { auth, db, isConfigured } = getFirebaseClient();

    if (!isConfigured || !auth) {
      setView("entry");
      return;
    }

    const unsubscribe = auth.onAuthStateChanged(async (user) => {
      if (!isMounted) return;

      if (!user) {
        setView("entry");
        return;
      }

      if (typeof document !== "undefined") {
        document.cookie = `visroslot_session=${user.uid}; path=/; max-age=604800; SameSite=Lax`;
        document.cookie = `slotora_session=${user.uid}; path=/; max-age=604800; SameSite=Lax`;
      }

      if (!db) {
        setView("post_login");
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
          setView("post_login");
        } else {
          setView("redirecting");
          router.replace(res.destination);
        }
      } catch (e) {
        if (isMounted) setView("post_login");
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [router]);

  if (view === "checking" || view === "redirecting") {
    return (
      <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] flex flex-col items-center justify-center gap-3 text-[#10251D] dark:text-[#FFFFFF]">
        <Loader2 className="w-8 h-8 animate-spin text-[#046A38]" />
        <span className="font-mono text-xs text-[#404944] dark:text-[#D8DED8]">
          {view === "redirecting" ? "Opening your workspace..." : "Loading VISROSLOT..."}
        </span>
      </div>
    );
  }

  if (view === "post_login") {
    return <PostLoginFlowPage />;
  }

  return (
    <FlowEntryGate
      initialMode="signin"
      onAuthenticatedUnpaid={() => setView("post_login")}
    />
  );
}

export default function VisroSlotLandingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#046A38]" />
        </div>
      }
    >
      <HomeFlowController />
    </Suspense>
  );
}
