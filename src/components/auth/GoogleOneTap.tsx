"use client";

import { useEffect } from "react";
import { GoogleAuthProvider, signInWithCredential } from "firebase/auth";

const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
  "895677315501-qnr27ssilesms5263aiu5ht4fhkbh93p.apps.googleusercontent.com";

interface GoogleOneTapProps {
  onSuccess: (user: any) => Promise<void> | void;
  disabled?: boolean;
}

export function GoogleOneTap({ onSuccess, disabled = false }: GoogleOneTapProps) {
  useEffect(() => {
    if (disabled || typeof window === "undefined") return;

    const isNativeShell = Boolean(
      (window as any).VisroAndroidNative ||
        (window as any).visroDesktop ||
        /\bapp=(android|pc)\b/i.test(window.location.search)
    );
    if (isNativeShell) return;

    const hasSession =
      document.cookie.includes("visroslot_session=") ||
      document.cookie.includes("slotora_session=");
    if (hasSession) return;

    try {
      if (window.sessionStorage.getItem("visro_onetap_dismissed") === "1") return;
    } catch {}

    let cancelled = false;

    const initOneTap = () => {
      if (cancelled) return;
      const g = (window as any).google?.accounts?.id;
      if (!g) return;

      try {
        g.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: async (response: { credential?: string }) => {
            if (cancelled || !response?.credential) return;
            try {
              const { getFirebaseClient } = await import("@/lib/firebase/client");
              const { auth } = getFirebaseClient();
              if (!auth) return;
              const cred = GoogleAuthProvider.credential(response.credential);
              const userCredential = await signInWithCredential(auth, cred);
              await onSuccess(userCredential.user);
            } catch {
              // Fall back gracefully to regular Continue with Google button
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        });

        g.prompt((notification: any) => {
          if (
            notification?.isDismissedMoment?.() ||
            notification?.isNotDisplayed?.()
          ) {
            try {
              window.sessionStorage.setItem("visro_onetap_dismissed", "1");
            } catch {}
          }
        });
      } catch {
        // Unsupported browser or blocked third-party prompt: ignore gracefully
      }
    };

    if ((window as any).google?.accounts?.id) {
      initOneTap();
      return () => {
        cancelled = true;
      };
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initOneTap;
    document.head.appendChild(script);

    return () => {
      cancelled = true;
      try {
        (window as any).google?.accounts?.id?.cancel?.();
      } catch {}
    };
  }, [disabled, onSuccess]);

  return null;
}
