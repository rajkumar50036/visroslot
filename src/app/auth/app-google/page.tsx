"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { GoogleAuthProvider, getRedirectResult, signInWithPopup, signInWithRedirect } from "firebase/auth";
import { CheckCircle2, AlertCircle, Loader2, ArrowRight } from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { VisroSlotLogo } from "@/components/brand/VisroSlotLogo";

function AppGoogleHandoffContent() {
  const searchParams = useSearchParams();
  const handoffId = (searchParams.get("handoff") || "").trim();
  const shell = (searchParams.get("shell") || "android").toLowerCase();
  const autoStart = searchParams.get("auto") === "1";

  const [status, setStatus] = useState<"ready" | "signing_in" | "success" | "error">("ready");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  const deepLinkUrl = handoffId
    ? `visroslot://auth?handoff=${encodeURIComponent(handoffId)}`
    : "visroslot://auth";

  const completeNativeHandoff = async (result: any) => {
    const oauthCred = GoogleAuthProvider.credentialFromResult(result);
    const firebaseIdToken = await result.user.getIdToken();

    const res = await fetch("/api/auth/native-handoff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        handoffId,
        firebaseIdToken,
        googleIdToken: oauthCred?.idToken || null,
        googleAccessToken: oauthCred?.accessToken || null,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      throw new Error(data?.message || "Could not complete app sign-in handoff.");
    }

    setSignedInEmail(result.user.email || null);
    setStatus("success");

    if (shell === "android" && typeof window !== "undefined") {
      window.setTimeout(() => {
        window.location.href = deepLinkUrl;
      }, 250);
    } else if (shell === "pc" && typeof window !== "undefined") {
      window.setTimeout(() => {
        window.close();
      }, 900);
    }
  };

  const startGoogleSignIn = async () => {
    if (!handoffId || !/^[a-zA-Z0-9_-]{24,96}$/.test(handoffId)) {
      setStatus("error");
      setErrorMessage("Invalid app sign-in link. Return to the VISROSLOT app and try again.");
      return;
    }

    setStatus("signing_in");
    setErrorMessage(null);

    try {
      const { auth, isConfigured } = getFirebaseClient();
      if (!isConfigured || !auth) {
        throw new Error("Authentication service is unavailable right now.");
      }

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const result = await signInWithPopup(auth, provider);
      await completeNativeHandoff(result);
    } catch (err: any) {
      setStatus("error");
      if (err?.code === "auth/popup-blocked") {
        setErrorMessage("Popup was blocked by your browser. Tap the button again and allow popups.");
      } else if (
        err?.code === "auth/popup-closed-by-user" ||
        err?.code === "auth/cancelled-popup-request"
      ) {
        setStatus("ready");
        setErrorMessage("Google sign-in was cancelled. Tap Continue with Google to try again.");
      } else {
        setErrorMessage(err?.message || "Google sign-in failed. Please try again.");
      }
    }
  };

  useEffect(() => {
    if (!handoffId || !/^[a-zA-Z0-9_-]{24,96}$/.test(handoffId)) {
      setStatus("error");
      setErrorMessage("Missing or expired app sign-in session. Please return to VISROSLOT.");
      return;
    }

    const { auth, isConfigured } = getFirebaseClient();
    if (!isConfigured || !auth) return;

    let cancelled = false;
    (async () => {
      try {
        setStatus("signing_in");
        const redirResult = await getRedirectResult(auth);
        if (cancelled) return;
        if (redirResult?.user) {
          await completeNativeHandoff(redirResult);
          return;
        }
        const autoKey = `visro_auto_google_${handoffId}`;
        if (autoStart && typeof window !== "undefined" && !window.sessionStorage.getItem(autoKey)) {
          window.sessionStorage.setItem(autoKey, "1");
          const provider = new GoogleAuthProvider();
          provider.setCustomParameters({ prompt: "select_account" });
          await signInWithRedirect(auth, provider);
          return;
        }
        setStatus("ready");
      } catch (err: any) {
        if (cancelled) return;
        setStatus("ready");
        setErrorMessage(err?.message || "Tap Continue with Google below to sign in.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [handoffId, autoStart]);

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#243630] shadow-lg p-7 space-y-6 text-center">
        <div className="flex justify-center">
          <VisroSlotLogo variant="full" size="xs" href="/" priority />
        </div>

        {status === "success" ? (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-bold">Google Sign-In Complete</h1>
              <p className="text-xs text-[#66736A] dark:text-[#A6B5AD]">
                {signedInEmail ? `Signed in as ${signedInEmail}. ` : ""}
                {shell === "android"
                  ? "Returning you to the VISROSLOT Android app..."
                  : "Returning you to the VISROSLOT Desktop app. You may close this browser tab."}
              </p>
            </div>
            {shell === "android" && (
              <a
                href={deepLinkUrl}
                className="w-full py-3 px-4 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Open VISROSLOT App</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-bold">
                Sign in with Google for VISROSLOT
              </h1>
              <p className="text-xs text-[#66736A] dark:text-[#A6B5AD]">
                Google requires sign-in through your device browser before returning cleanly to the app.
              </p>
            </div>

            {errorMessage && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2 text-left">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="button"
              onClick={startGoogleSignIn}
              disabled={status === "signing_in"}
              className="w-full py-3 px-4 rounded-xl bg-[#123C30] hover:bg-[#0D2E25] text-white font-semibold text-sm flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
            >
              {status === "signing_in" ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Connecting to Google...</span>
                </>
              ) : (
                <span>Continue with Google</span>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AppGoogleHandoffPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513]" />}>
      <AppGoogleHandoffContent />
    </Suspense>
  );
}
