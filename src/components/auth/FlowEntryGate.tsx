"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { GoogleOneTap } from "@/components/auth/GoogleOneTap";
import {
  ArrowRight,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Mail,
  Lock,
  User,
  Phone,
  Building2,
  Calendar,
} from "lucide-react";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithCredential,
  type User as FirebaseUser,
} from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { getFirebaseClient } from "@/lib/firebase/client";
import { detectInstalledShellType } from "@/components/pwa/PwaRegistrar";
import { syncServerSessionCookie, clearServerSessionCookie } from "@/lib/auth/clientAuthFetch";
import { getUserPersonalBusiness, OWNER_EMAIL } from "@/lib/auth/userBusiness";
import { resolveFlowDestination } from "@/lib/auth/resolveFlowDestination";
import { VisroSlotLogo } from "@/components/brand/VisroSlotLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useRandomExample } from "@/lib/examplePlaceholders";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";

interface FlowEntryGateProps {
  initialMode?: "signin" | "signup";
  onAuthenticatedUnpaid?: () => void;
}

export default function FlowEntryGate({
  initialMode = "signin",
  onAuthenticatedUnpaid,
}: FlowEntryGateProps) {
  const router = useRouter();
  const randomExample = useRandomExample();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const typeParam = searchParams.get("type");
  const reasonParam = searchParams.get("reason");
  const isDiscoverGate =
    reasonParam === "discover" ||
    Boolean(rawNext && rawNext.startsWith("/discover") && !rawNext.startsWith("//"));
  const safeDirectNext =
    rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : null;

  const emailInputRef = useRef<HTMLInputElement>(null);

  const [authMode, setAuthMode] = useState<"signin" | "signup">(initialMode);
  const [emailFormOpen, setEmailFormOpen] = useState(initialMode === "signup");
  const [accountType, setAccountType] = useState<"owner" | "customer">(
    typeParam === "customer" ? "customer" : "owner"
  );

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [privacyAlreadyAccepted, setPrivacyAlreadyAccepted] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetNonce, setTurnstileResetNonce] = useState(0);
  const turnstileTokenRef = useRef("");
  const activeHandoffIdRef = useRef("");
  const turnstileWrapperRef = useRef<HTMLDivElement>(null);
  const manualAuthInFlightRef = useRef(false);
  const externalPollAbortRef = useRef<(() => void) | null>(null);

  const handleTurnstileTokenChange = (token: string) => {
    turnstileTokenRef.current = token;
    setTurnstileToken(token);
  };

  useEffect(() => {
    try {
      const storedAccepted =
        typeof window !== "undefined" &&
        window.localStorage.getItem("visroslot_privacy_accepted_v1") === "1";
      const cookieAccepted =
        typeof document !== "undefined" &&
        document.cookie.includes("visroslot_privacy_accepted=1");
      if (storedAccepted || cookieAccepted) {
        setPrivacyAlreadyAccepted(true);
        setDpdpConsent(true);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (searchParams.get("logout") === "true") {
      if (typeof document !== "undefined") {
        document.cookie =
          "visroslot_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
        document.cookie =
          "slotora_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      }
      try {
        window.localStorage.removeItem("visroslot_has_account");
      } catch {}
      clearServerSessionCookie();
      try {
        const { auth } = getFirebaseClient();
        if (auth) {
          import("firebase/auth").then(({ signOut }) => signOut(auth));
        }
      } catch (e) {}
      return;
    }

    let isMounted = true;
    let unsubscribe = () => {};
    try {
      const { auth, db, isConfigured } = getFirebaseClient();
      if (isConfigured && auth) {
        unsubscribe = auth.onAuthStateChanged(async (user) => {
          if (!isMounted || !user || manualAuthInFlightRef.current) return;
          setSessionCookies(user.uid);
          await syncServerSessionCookie(user);
          if (!isMounted || manualAuthInFlightRef.current) return;
          if (db) {
            await navigateAfterAuth(db, user.uid, (user.email || "").toLowerCase());
          } else {
            router.replace("/app/overview");
          }
        });
      }
    } catch {}

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [searchParams]);

  const markPrivacyAcceptedOnce = () => {
    if (typeof document !== "undefined") {
      document.cookie = "visroslot_privacy_accepted=1; path=/; max-age=31536000; SameSite=Lax";
      document.cookie = "visroslot_known_user=1; path=/; max-age=31536000; SameSite=Lax";
    }
    try {
      window.localStorage.setItem("visroslot_privacy_accepted_v1", "1");
      window.localStorage.setItem("visroslot_known_user_v1", "1");
    } catch {}
    setPrivacyAlreadyAccepted(true);
    setDpdpConsent(true);
  };

  const setSessionCookies = (uid: string) => {
    if (typeof document !== "undefined") {
      document.cookie = `visroslot_session=${uid}; path=/; max-age=31536000; SameSite=Lax`;
      document.cookie = `slotora_session=${uid}; path=/; max-age=31536000; SameSite=Lax`;
      document.cookie = "visroslot_known_user=1; path=/; max-age=31536000; SameSite=Lax";
    }
    try {
      window.localStorage.setItem("visroslot_has_account", "1");
      window.localStorage.setItem("visroslot_known_user_v1", "1");
      window.dispatchEvent(new Event("visroslot-auth-changed"));
    } catch {}
  };

  const navigateAfterAuth = async (db: any, uid: string, userEmail: string) => {
    const res = await resolveFlowDestination(
      db,
      uid,
      userEmail,
      accountType,
      rawNext
    );

    if (!res.hasPlan && res.role === "OWNER" && !rawNext?.startsWith("/pricing")) {
      if (onAuthenticatedUnpaid) {
        onAuthenticatedUnpaid();
        return;
      }
      router.push("/for-businesses?welcome=1#pricing");
      router.refresh();
      return;
    }

    router.push(res.destination);
    router.refresh();
  };

  const handleOpenEmailMode = (targetMode: "signin" | "signup") => {
    setAuthMode(targetMode);
    setEmailFormOpen(true);
    setErrorMessage(null);
    setTimeout(() => {
      emailInputRef.current?.focus();
    }, 150);
  };

  const generateHandoffId = (): string => {
    const bytes = new Uint8Array(24);
    if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  };

  const finalizeGoogleUserSignIn = async (db: any, user: FirebaseUser) => {
    const cleanEmail = (user.email || "").toLowerCase();
    const isOwnerEmail = cleanEmail === OWNER_EMAIL;
    markPrivacyAcceptedOnce();
    setSessionCookies(user.uid);
    const synced = await syncServerSessionCookie(
      user,
      true,
      {
        fullName:
          user.displayName || (accountType === "owner" ? "Business Owner" : "Customer"),
        photoURL: user.photoURL || "",
        accountType,
        authProvider: "google",
        dpdpConsent: true,
      },
      turnstileTokenRef.current || undefined,
      activeHandoffIdRef.current || undefined
    );
    if (!synced) {
      setTurnstileResetNonce((n) => n + 1);
      throw new Error("Security verification expired or failed. Please complete the Cloudflare check and try again.");
    }

    if (!privacyAlreadyAccepted) {
      fetch("/api/legal/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documents: ["terms", "privacy-policy"],
          essentialConsent: true,
          marketingConsent: false,
          method: "EXPLICIT_CHECKBOX",
          source: "GOOGLE_AUTH",
        }),
      }).catch(() => {});
    }

    if (db) {
      try {
        const userRef = doc(db, "users", user.uid);
        await setDoc(
          userRef,
          {
            id: user.uid,
            email: user.email,
            fullName:
              user.displayName ||
              (accountType === "owner" ? "Business Owner" : "Customer"),
            photoURL: user.photoURL || "",
            authProvider: "google",
            dpdp_consent: true,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      } catch {
        // Server /api/auth/session already provisioned users/{uid} safely
      }

      if (isOwnerEmail) {
        try {
          const userCtx = await getUserPersonalBusiness(db, user.uid, user.email);
          if (userCtx.business && userCtx.business.owner_id !== user.uid) {
            await updateDoc(doc(db, "businesses", userCtx.business.id), {
              owner_id: user.uid,
              updated_at: new Date().toISOString(),
            });
          }
        } catch {
          // Non-blocking ownership sync
        }
      }

      await navigateAfterAuth(db, user.uid, cleanEmail);
    } else {
      router.push(safeDirectNext || (accountType === "owner" ? "/#pricing" : "/profile"));
    }
  };

  const startExternalGooglePolling = (handoffId: string, auth: any, db: any) => {
    externalPollAbortRef.current?.();
    let cancelled = false;
    let pollTimer: number | null = null;
    let visCancelTimer: number | null = null;
    let attemptCount = 0;

    const cleanup = () => {
      cancelled = true;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      if (visCancelTimer !== null) window.clearTimeout(visCancelTimer);
      window.removeEventListener("focus", checkNow);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("visroslot-native-auth", onNativeEvent as EventListener);
    };
    externalPollAbortRef.current = cleanup;

    const checkNow = async () => {
      if (cancelled) return;
      attemptCount++;
      try {
        const res = await fetch(
          `/api/auth/native-handoff?handoffId=${encodeURIComponent(handoffId)}`,
          { cache: "no-store" }
        );
        if (res.status === 410) {
          cleanup();
          manualAuthInFlightRef.current = false;
          setGoogleLoading(false);
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (data?.fallback) {
            cleanup();
            manualAuthInFlightRef.current = false;
            setGoogleLoading(false);
            setEmailFormOpen(true);
            setErrorMessage(
              "Google redirect was blocked by browser cookie settings on this device. Please sign in with your Email below."
            );
            return;
          }
          if (data?.ready && (data.googleIdToken || data.googleAccessToken)) {
            cleanup();
            window.visroDesktop?.focusWindow?.().catch(() => {});
            const cred = GoogleAuthProvider.credential(
              data.googleIdToken || null,
              data.googleAccessToken || undefined
            );
            const userCredential = await signInWithCredential(auth, cred);
            await finalizeGoogleUserSignIn(db, userCredential.user);
            manualAuthInFlightRef.current = false;
            setGoogleLoading(false);
            return;
          }
        }
      } catch (pollErr: any) {
        cleanup();
        manualAuthInFlightRef.current = false;
        setGoogleLoading(false);
        setErrorMessage(
          pollErr?.message || "Could not complete Google sign-in. Please try again."
        );
        return;
      }

      if (!cancelled && attemptCount < 150) {
        pollTimer = window.setTimeout(checkNow, 1200);
      } else if (!cancelled) {
        cleanup();
        manualAuthInFlightRef.current = false;
        setGoogleLoading(false);
        setErrorMessage("Google sign-in timed out. Please try again.");
      }
    };

    const onVis = () => {
      if (document.visibilityState === "visible") {
        checkNow();
        if (visCancelTimer !== null) window.clearTimeout(visCancelTimer);
        visCancelTimer = window.setTimeout(() => {
          if (!cancelled) {
            cleanup();
            manualAuthInFlightRef.current = false;
            setGoogleLoading(false);
          }
        }, 3000);
      } else if (visCancelTimer !== null) {
        window.clearTimeout(visCancelTimer);
        visCancelTimer = null;
      }
    };
    const onNativeEvent = (ev: CustomEvent<{ handoff?: string }>) => {
      if (!ev?.detail?.handoff || ev.detail.handoff === handoffId) {
        checkNow();
      }
    };

    window.addEventListener("focus", checkNow);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("visroslot-native-auth", onNativeEvent as EventListener);
    pollTimer = window.setTimeout(checkNow, 1200);
  };

  useEffect(() => {
    const { auth, db, isConfigured } = getFirebaseClient();
    if (!isConfigured || !auth) return;

    // Handle deep-linked native handoff return (`?handoff=...`) or Firebase redirect return
    const urlHandoff = (searchParams.get("handoff") || "").trim();
    if (/^[a-zA-Z0-9_-]{24,96}$/.test(urlHandoff)) {
      manualAuthInFlightRef.current = true;
      setGoogleLoading(true);
      startExternalGooglePolling(urlHandoff, auth, db);
      return;
    }

    getRedirectResult(auth)
      .then(async (result) => {
        if (result?.user) {
          manualAuthInFlightRef.current = true;
          setGoogleLoading(true);
          await finalizeGoogleUserSignIn(db, result.user);
          manualAuthInFlightRef.current = false;
          setGoogleLoading(false);
        }
      })
      .catch(() => {});

    return () => {
      externalPollAbortRef.current?.();
    };
  }, []);

  const handleGoogleAuth = async () => {
    setErrorMessage(null);

    if (!privacyAlreadyAccepted && !dpdpConsent) {
      setErrorMessage(
        "Please accept the Terms & Conditions and Privacy Policy before continuing with Google."
      );
      return;
    }

    if (!turnstileTokenRef.current) {
      setErrorMessage(
        "Please complete the 'Verify you are human' security check below before continuing with Google."
      );
      turnstileWrapperRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
    if (/Instagram|FBAN|FBAV|Twitter|Line|BytedanceWebview/i.test(ua)) {
      setErrorMessage(
        "Google sign-in is restricted inside in-app browsers. Tap 'Open in Chrome / Safari' at the top, or sign in with email below."
      );
      return;
    }

    manualAuthInFlightRef.current = true;
    setGoogleLoading(true);
    try {
      const { auth, db, isConfigured } = getFirebaseClient();
      if (!isConfigured || !auth) {
        setErrorMessage("Authentication is unavailable right now. Please try again.");
        manualAuthInFlightRef.current = false;
        setGoogleLoading(false);
        return;
      }

      const shellType = detectInstalledShellType();

      // 1. Android APK: verify Turnstile handoff first and launch direct Google redirect
      if (shellType === "android" && window.VisroAndroidNative?.openExternalUrl) {
        const handoffId = generateHandoffId();
        activeHandoffIdRef.current = handoffId;
        await fetch("/api/auth/native-handoff", {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            handoffId,
            turnstileToken: turnstileTokenRef.current,
          }),
        }).catch(() => {});
        const appOrigin =
          window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
            ? window.location.origin
            : "https://visroslot.com";
        const handoffUrl = `${appOrigin}/auth/app-google?handoff=${encodeURIComponent(
          handoffId
        )}&shell=android&auto=1`;
        startExternalGooglePolling(handoffId, auth, db);
        const launched = window.VisroAndroidNative.openExternalUrl(handoffUrl);
        if (!launched) {
          window.open(handoffUrl, "_blank", "noopener,noreferrer");
        }
        return;
      }

      // 2. Website, PWA & PC Desktop: direct 1-step Google Sign-In popup without redirecting away from login page
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const userCredential = await signInWithPopup(auth, provider);
      await finalizeGoogleUserSignIn(db, userCredential.user);
      manualAuthInFlightRef.current = false;
      setGoogleLoading(false);
    } catch (err: any) {
      manualAuthInFlightRef.current = false;
      setGoogleLoading(false);
      const code = String(err?.code || "");
      const msg = String(err?.message || "");

      if (code === "auth/popup-blocked") {
        setErrorMessage(
          "Please allow sign-in popups in your browser and tap Continue with Google again."
        );
      } else if (
        code !== "auth/popup-closed-by-user" &&
        code !== "auth/cancelled-popup-request"
      ) {
        setErrorMessage(
          msg.toLowerCase().includes("failed to fetch")
            ? "Network connection interrupted. Please tap Continue with Google again."
            : msg || "Google sign-in failed. Please try Continue with email."
        );
      }
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      setErrorMessage("Please enter both your email and password.");
      return;
    }

    if (authMode === "signup") {
      if (!fullName.trim()) {
        setErrorMessage("Please enter your full name.");
        return;
      }
      const isStrongPassword =
        password.length >= 8 &&
        /[A-Z]/.test(password) &&
        /[a-z]/.test(password) &&
        /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password);
      if (!isStrongPassword) {
        setErrorMessage(
          "Password must be at least 8 characters and include uppercase, lowercase, and a number or symbol."
        );
        return;
      }
      if (!dpdpConsent) {
        setErrorMessage(
          "Please accept the Privacy Policy and Terms of Service to create your account."
        );
        return;
      }
    }

    if (!turnstileTokenRef.current) {
      setErrorMessage(
        "Please complete the 'Verify you are human' security check below before signing in."
      );
      turnstileWrapperRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    manualAuthInFlightRef.current = true;
    setLoading(true);
    try {
      const { auth, db, isConfigured } = getFirebaseClient();
      if (!isConfigured || !auth) {
        setErrorMessage("Authentication is unavailable right now.");
        setLoading(false);
        return;
      }

      if (authMode === "signin") {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        markPrivacyAcceptedOnce();
        setSessionCookies(cred.user.uid);
        const synced = await syncServerSessionCookie(
          cred.user,
          true,
          undefined,
          turnstileTokenRef.current || undefined
        );
        if (!synced) {
          throw new Error("Security verification expired or failed. Please complete the Cloudflare check and try again.");
        }
        if (!privacyAlreadyAccepted) {
          fetch("/api/legal/accept", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              documents: ["terms", "privacy-policy"],
              essentialConsent: true,
              marketingConsent: false,
              method: dpdpConsent ? "EXPLICIT_CHECKBOX" : "EXISTING_ACCOUNT_SIGNIN",
              source: "EMAIL_SIGNIN",
            }),
          }).catch(() => {});
        }
        if (db) {
          await setDoc(
            doc(db, "users", cred.user.uid),
            { id: cred.user.uid, email: cleanEmail, updatedAt: new Date().toISOString() },
            { merge: true }
          ).catch(() => {});
          await navigateAfterAuth(db, cred.user.uid, cleanEmail);
        } else {
          router.push(safeDirectNext || (accountType === "owner" ? "/#pricing" : "/profile"));
        }
      } else {
        const cleanDigits = phone.replace(/\D/g, "").slice(-10);
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: fullName.trim() }).catch(() => {});
        await sendEmailVerification(cred.user).catch(() => {});
        markPrivacyAcceptedOnce();
        setSessionCookies(cred.user.uid);
        const synced = await syncServerSessionCookie(
          cred.user,
          true,
          {
            fullName: fullName.trim(),
            phone: cleanDigits,
            accountType,
            authProvider: "email",
            dpdpConsent: true,
          },
          turnstileTokenRef.current || undefined
        );
        if (!synced) {
          throw new Error("Security verification expired or failed. Please complete the Cloudflare check and try again.");
        }

        fetch("/api/legal/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            documents: ["terms", "privacy-policy"],
            essentialConsent: true,
            marketingConsent: false,
            method: "EXPLICIT_CHECKBOX",
            source: "EMAIL_SIGNUP",
          }),
        }).catch(() => {});

        if (db) {
          try {
            await setDoc(
              doc(db, "users", cred.user.uid),
              {
                id: cred.user.uid,
                email: cleanEmail,
                fullName: fullName.trim(),
                phone: cleanDigits,
                authProvider: "email",
                dpdp_consent: true,
                consent_timestamp: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
              { merge: true }
            );
          } catch {
            // Server /api/auth/session already provisioned users/{uid} safely
          }
          await navigateAfterAuth(db, cred.user.uid, cleanEmail);
        } else {
          router.push(safeDirectNext || (accountType === "owner" ? "/#pricing" : "/profile"));
        }
      }
    } catch (err: any) {
      let msg = "Authentication failed. Please check your details and try again.";
      if (
        err.code === "auth/user-not-found" ||
        err.code === "auth/wrong-password" ||
        err.code === "auth/invalid-credential"
      ) {
        msg = "Incorrect email or password. Please check and try again.";
      } else if (err.code === "auth/email-already-in-use") {
        msg = "An account with this email already exists. Please sign in instead.";
        setAuthMode("signin");
      } else if (err.code === "auth/too-many-requests") {
        msg = "Too many attempts. Please wait a moment or reset your password.";
      } else if (err.message) {
        msg = err.message;
      }
      setErrorMessage(msg);
      setTurnstileResetNonce((n) => n + 1);
    } finally {
      manualAuthInFlightRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#FAF9F6] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] grid grid-cols-1 md:grid-cols-2 overflow-x-hidden transition-colors duration-200 selection:bg-[#123C30] selection:text-white">
      {/* LEFT PANEL: Deep Forest Editorial Brand Side */}
      <div className="relative flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-[#123C30] text-[#FFFFFF] border-b md:border-b-0 md:border-r border-[#E6EBE5]/20">
        <div className="flex items-center justify-between">
          <VisroSlotLogo variant="dark" size="sm" href="/" showTagline={false} />
          <div className="md:hidden">
            <ThemeToggle variant="compact" size="sm" />
          </div>
        </div>

        <div className="my-10 md:my-auto space-y-6 max-w-md animate-visro-fade-up">
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-[-0.02em] leading-[1.12] text-[#FFFFFF]">
            Less scheduling. More business.
          </h1>
          <p className="text-[15px] sm:text-[16px] text-[#E6EBE5] leading-[1.6]">
            Manage appointments, organize your team and let customers book anytime — all from one workspace.
          </p>
        </div>

        <div className="text-xs text-[#A6B5AD]">
          Built for salons, clinics, studios, and service teams.
        </div>
      </div>

      {/* RIGHT PANEL: Auth Stack on Warm Ivory (Light) / Charcoal Forest (Dark) */}
      <div className="relative flex flex-col justify-center items-center px-6 py-10 sm:px-10 lg:px-14 bg-[#FAF9F6] dark:bg-[#0E1513]">
        <GoogleOneTap
          disabled={googleLoading || loading}
          onSuccess={async (user) => {
            const { getFirebaseClient } = await import("@/lib/firebase/client");
            const { db } = getFirebaseClient();
            await finalizeGoogleUserSignIn(db, user);
          }}
        />
        <div className="hidden md:block absolute top-6 right-6">
          <ThemeToggle variant="compact" size="sm" />
        </div>

        <div className="w-full max-w-[380px] space-y-6 animate-visro-fade-up-delay-1">
          {/* Heading */}
          <div className="space-y-3 text-center">
            <div className="flex justify-center">
              <VisroSlotLogo size="md" href={null} showTagline={false} />
            </div>

            <div className="space-y-1">
              <h2 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#161B18] dark:text-[#F2F4F2]">
                {authMode === "signup"
                  ? "Create your account"
                  : "Sign in to your account"}
              </h2>
              <p className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                Your booking workspace, all in one place.
              </p>
            </div>
          </div>

          {isDiscoverGate && (
            <div className="p-3.5 rounded-[10px] bg-white dark:bg-[#141F1C] border border-blue-200 dark:border-blue-900/60 border-l-4 border-l-[#1D4ED8] text-xs font-medium text-[#161B18] dark:text-[#F2F4F2] shadow-xs">
              Sign in to discover more businesses offering this service near you.
            </div>
          )}

          {/* Sign-In Destination Selector: Business Owner OR Customer Directory (supports Business Owner login to directory too) */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#EEF2EF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D]">
            <button
              type="button"
              onClick={() => setAccountType("owner")}
              className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                accountType === "owner"
                  ? "bg-white dark:bg-[#1E2E29] text-[#046A38] dark:text-white shadow-2xs"
                  : "text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18]"
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Business Owner</span>
            </button>
            <button
              type="button"
              onClick={() => setAccountType("customer")}
              className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                accountType === "customer"
                  ? "bg-[#1D4ED8] text-white shadow-2xs"
                  : "text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18]"
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Customer Directory</span>
            </button>
          </div>

          {errorMessage && (
            <div className="p-3.5 rounded-[10px] bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Auth Actions */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={googleLoading || loading}
              className="w-full py-3 px-4 rounded-[10px] bg-[#FFFFFF] dark:bg-[#141F1C] hover:bg-[#FAF9F6] dark:hover:bg-[#1B2A26] border border-[#E6EBE5] dark:border-[#22322D] text-[#161B18] dark:text-[#F2F4F2] text-sm font-medium transition-colors duration-150 flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer"
            >
              {googleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#123C30] dark:text-[#C6A15B]" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
              )}
              <span>
                {googleLoading ? "Connecting Google..." : "Continue with Google"}
              </span>
            </button>

            <p className="text-[11px] text-center text-[#616C65] dark:text-[#96A29B] leading-relaxed px-1">
              By continuing with Google, you agree to VISROSLOT&apos;s{" "}
              <Link href="/terms" className="underline hover:text-[#123C30] dark:hover:text-white">
                Terms &amp; Conditions
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline hover:text-[#123C30] dark:hover:text-white">
                Privacy Policy
              </Link>
              , and Google&apos;s Terms of Service.
            </p>

            {!emailFormOpen ? (
              <button
                type="button"
                onClick={() => handleOpenEmailMode("signin")}
                className="w-full py-3 px-4 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] dark:bg-[#FFFFFF] dark:hover:bg-[#FAF9F6] text-[#FFFFFF] dark:text-[#161B18] text-sm font-medium transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Mail className="w-4 h-4" />
                <span>Continue with email</span>
              </button>
            ) : (
              <form
                onSubmit={handleEmailAuth}
                className="p-4 sm:p-5 rounded-[12px] bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] space-y-3.5 animate-visro-pop"
              >
                {authMode === "signup" && (
                  <div className="space-y-3">
                    <div className="relative">
                      <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4B5751]" />
                      <input
                        type="text"
                        name="name"
                        autoComplete="name"
                        required
                        placeholder={`Full name (e.g. ${randomExample.name})`}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg text-[#161B18] dark:text-[#F2F4F2] placeholder-[#4B5751]/70 focus:outline-none focus:border-[#123C30]"
                      />
                    </div>
                    <div className="relative">
                      <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4B5751]" />
                      <input
                        type="tel"
                        name="tel"
                        autoComplete="tel"
                        required
                        maxLength={11}
                        placeholder={`e.g. ${randomExample.phone}`}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg text-[#161B18] dark:text-[#F2F4F2] placeholder-[#4B5751]/70 tabular-nums focus:outline-none focus:border-[#123C30]"
                      />
                    </div>
                  </div>
                )}

                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4B5751]" />
                  <input
                    ref={emailInputRef}
                    type="email"
                    name="email"
                    autoComplete="email"
                    required
                    placeholder={
                      accountType === "owner"
                        ? "owner@yourbusiness.com"
                        : "you@example.com"
                    }
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg text-[#161B18] dark:text-[#F2F4F2] placeholder-[#4B5751]/70 focus:outline-none focus:border-[#123C30]"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4B5751]" />
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                    required
                    placeholder={
                      authMode === "signup"
                        ? "Min 8 chars, upper, lower & number/symbol"
                        : "Enter your password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-10 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg text-[#161B18] dark:text-[#F2F4F2] placeholder-[#4B5751]/70 focus:outline-none focus:border-[#123C30]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4B5751] hover:text-[#161B18] dark:hover:text-[#F2F4F2] cursor-pointer"
                    tabIndex={-1}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {authMode === "signin" && (
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => setEmailFormOpen(false)}
                      className="text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18] dark:hover:text-[#F2F4F2] cursor-pointer"
                    >
                      ← Back
                    </button>
                    <Link
                      href="/forgot-password"
                      className="text-[#123C30] dark:text-[#C6A15B] font-medium hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="w-full py-2.5 rounded-lg bg-[#123C30] hover:bg-[#0D2E25] dark:bg-[#FFFFFF] dark:hover:bg-[#FAF9F6] text-[#FFFFFF] dark:text-[#161B18] text-sm font-medium transition-colors duration-150 flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {authMode === "signup" ? "Creating account..." : "Signing in..."}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        {authMode === "signup" ? "Create account" : "Sign in"}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            )}
          </div>

          {/* Switch Mode CTA */}
          <div className="pt-1 space-y-2.5 text-center">
            <div className="text-xs text-[#4B5751] dark:text-[#A6B5AD]">
              {authMode === "signup"
                ? "Already have an account?"
                : "New to VISROSLOT?"}
            </div>

            {authMode === "signup" ? (
              <button
                type="button"
                onClick={() => handleOpenEmailMode("signin")}
                className="relative w-full py-2.5 px-4 rounded-[10px] border border-[#E6EBE5] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C] hover:border-[#123C30]/50 text-[#161B18] dark:text-[#F2F4F2] text-sm font-medium transition-colors duration-150 flex items-center justify-center cursor-pointer"
              >
                <span>Sign in instead</span>
                <ArrowRight className="w-4 h-4 absolute right-4 text-[#4B5751]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleOpenEmailMode("signup")}
                className="relative w-full py-2.5 px-4 rounded-[10px] border border-[#E6EBE5] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C] hover:border-[#123C30]/50 text-[#161B18] dark:text-[#F2F4F2] text-sm font-medium transition-colors duration-150 flex items-center justify-center cursor-pointer"
              >
                <span>
                  {accountType === "customer"
                    ? "Create customer account"
                    : "Create your business"}
                </span>
                <ArrowRight className="w-4 h-4 absolute right-4 text-[#4B5751]" />
              </button>
            )}
          </div>

          {/* Cloudflare Turnstile CAPTCHA (positioned below Create Account) */}
          <div ref={turnstileWrapperRef}>
            <TurnstileWidget
              action="login"
              resetNonce={turnstileResetNonce}
              onTokenChange={handleTurnstileTokenChange}
            />
          </div>

          {!privacyAlreadyAccepted && (
            <label
              htmlFor="auth-terms-consent"
              className="flex items-start gap-2.5 p-3 rounded-[10px] bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] text-xs text-[#4B5751] dark:text-[#A6B5AD] cursor-pointer select-none"
            >
              <input
                id="auth-terms-consent"
                type="checkbox"
                checked={dpdpConsent}
                onChange={(e) => {
                  setDpdpConsent(e.target.checked);
                  if (e.target.checked) setErrorMessage(null);
                }}
                className="mt-0.5 rounded border-[#E6EBE5] text-[#123C30] accent-[#123C30] shrink-0"
              />
              <span>
                I accept the{" "}
                <Link
                  href="/terms"
                  className="text-[#123C30] dark:text-[#C6A15B] font-medium underline"
                >
                  Terms &amp; Conditions
                </Link>{" "}
                and acknowledge the{" "}
                <Link
                  href="/privacy-policy"
                  className="text-[#123C30] dark:text-[#C6A15B] font-medium underline"
                >
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link
                  href="/data-deletion"
                  className="text-[#123C30] dark:text-[#C6A15B] font-medium underline"
                >
                  Data Deletion Notice
                </Link>
                .
              </span>
            </label>
          )}

          {/* Legal Footer Links */}
          <div className="pt-2 text-center">
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[#4B5751] dark:text-[#A6B5AD]">
              <Link href="/privacy-policy" className="hover:text-[#161B18] dark:hover:text-[#F2F4F2]">
                Privacy Policy
              </Link>
              <Link href="/terms" className="hover:text-[#161B18] dark:hover:text-[#F2F4F2]">
                Terms &amp; Conditions
              </Link>
              <Link href="/cookie-policy" className="hover:text-[#161B18] dark:hover:text-[#F2F4F2]">
                Cookie Policy
              </Link>
              <Link href="/data-deletion" className="hover:text-[#161B18] dark:hover:text-[#F2F4F2]">
                Data Deletion
              </Link>
              <Link href="/grievance-redressal" className="hover:text-[#161B18] dark:hover:text-[#F2F4F2]">
                Grievance
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
