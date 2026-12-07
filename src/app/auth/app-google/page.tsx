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
        const autoKey = `visro_auto_google_${handoffId}`;
        const alreadyRedirected =
          typeof window !== "undefined" && Boolean(window.sessionStorage.getItem(autoKey));

        // On first entry with auto=1, try signInWithPopup first (avoids third-party cookie blocking on mobile Chrome)
        if (autoStart && !alreadyRedirected && typeof window !== "undefined") {
          window.sessionStorage.setItem(autoKey, "1");
          const provider = new GoogleAuthProvider();
          provider.setCustomParameters({ prompt: "select_account" });
          try {
            const popupRes = await signInWithPopup(auth, provider);
            if (!cancelled && popupRes?.user) {
              await completeNativeHandoff(popupRes);
              return;
            }
          } catch (popupErr: any) {
            const pCode = String(popupErr?.code || "");
            if (pCode === "auth/popup-blocked") {
              await signInWithRedirect(auth, provider);
              return;
            }
            throw popupErr;
          }
        }

        const redirResult = await getRedirectResult(auth);
        if (cancelled) return;
        if (redirResult?.user) {
          await completeNativeHandoff(redirResult);
          return;
        }

        // Do not strand users on an intermediate "Continue with Google" page when browser storage blocks redirect results
        await fetch("/api/auth/native-handoff", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ handoffId }),
        }).catch(() => {});

        if (shell === "android" && typeof window !== "undefined") {
          window.location.href = deepLinkUrl;
          return;
        }
        if (shell === "pc" && typeof window !== "undefined") {
          window.close();
          return;
        }
        setStatus("error");
        setErrorMessage("Returning you to VISROSLOT to sign in with email.");
      } catch (err: any) {
        if (cancelled) return;
        await fetch("/api/auth/native-handoff", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ handoffId }),
        }).catch(() => {});
        if (shell === "android" && typeof window !== "undefined") {
          window.location.href = deepLinkUrl;
          return;
        }
        setStatus("error");
        setErrorMessage(err?.message || "Please return to VISROSLOT and sign in with email.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [handoffId, autoStart, deepLinkUrl, shell]);

  if (status === "success") {
    return (
      <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-7 h-7" />
        </div>
        <h1 className="font-display text-lg font-bold">Signed in</h1>
        <p className="text-xs text-[#66736A] dark:text-[#A6B5AD]">
          {signedInEmail ? `${signedInEmail} — ` : ""}Returning to VISROSLOT...
        </p>
        {shell === "android" && (
          <a
            href={deepLinkUrl}
            className="px-5 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <span>Open VISROSLOT</span>
            <ArrowRight className="w-4 h-4" />
          </a>
        )}
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <VisroSlotLogo variant="full" size="xs" href="/login" priority />
        <p className="text-xs text-[#66736A] dark:text-[#A6B5AD] max-w-xs">{errorMessage}</p>
        <a
          href={shell === "android" ? deepLinkUrl : "/login"}
          className="px-5 py-2.5 rounded-xl bg-[#123C30] text-white text-sm font-semibold inline-flex items-center gap-2"
        >
          <span>Return to VISROSLOT</span>
          <ArrowRight className="w-4 h-4" />
        </a>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] flex items-center justify-center p-6">
      <Loader2 className="w-7 h-7 animate-spin text-[#123C30] dark:text-[#C6A15B]" aria-label="Redirecting to Google" />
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
