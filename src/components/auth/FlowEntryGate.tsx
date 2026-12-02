"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
  CheckCircle2,
  Sparkles,
  CalendarCheck2,
  Link2,
  Volume2,
} from "lucide-react";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  GoogleAuthProvider,
  signInWithPopup,
} from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { getFirebaseClient } from "@/lib/firebase/client";
import { getUserPersonalBusiness, OWNER_EMAIL } from "@/lib/auth/userBusiness";
import { resolveFlowDestination } from "@/lib/auth/resolveFlowDestination";
import { VisroSlotLogo, VISRO_PHONE, VISRO_PHONE_TEL } from "@/components/brand/VisroSlotLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

interface FlowEntryGateProps {
  initialMode?: "signin" | "signup";
  onAuthenticatedUnpaid?: () => void;
}

const ANIMATED_HIGHLIGHTS = [
  {
    step: "01",
    title: "Quick Login & Account Setup",
    desc: "Sign in with Google or email in seconds to start.",
    icon: User,
  },
  {
    step: "02",
    title: "Choose Your Plan & Verify",
    desc: "Pick Starter or Premium and verify cleanly via Razorpay.",
    icon: CheckCircle2,
  },
  {
    step: "03",
    title: "Create Business & Booking Link",
    desc: "Launch your custom booking link and manage clients daily.",
    icon: Link2,
  },
];

export default function FlowEntryGate({
  initialMode = "signin",
  onAuthenticatedUnpaid,
}: FlowEntryGateProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const typeParam = searchParams.get("type");

  const emailInputRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const [authMode, setAuthMode] = useState<"signin" | "signup">(initialMode);
  const [accountType, setAccountType] = useState<"owner" | "customer">(
    typeParam === "customer" ? "customer" : "owner"
  );

  // Form Fields
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [dpdpConsent, setDpdpConsent] = useState(false);

  // UI & Animation State
  const [activeSlide, setActiveSlide] = useState(0);
  const [cardHighlight, setCardHighlight] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Subtle cycle animation on the left showcase panel
  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % ANIMATED_HIGHLIGHTS.length);
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  // Clear cookies if explicitly logging out
  useEffect(() => {
    if (searchParams.get("logout") === "true") {
      if (typeof document !== "undefined") {
        document.cookie =
          "visroslot_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
        document.cookie =
          "slotora_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      }
      try {
        const { auth } = getFirebaseClient();
        if (auth) {
          import("firebase/auth").then(({ signOut }) => signOut(auth));
        }
      } catch (e) {}
    }
  }, [searchParams]);

  const handleGetStartedFocus = () => {
    setCardHighlight(true);
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => {
      emailInputRef.current?.focus();
    }, 220);
    setTimeout(() => setCardHighlight(false), 1800);
  };

  const setSessionCookies = (uid: string) => {
    if (typeof document !== "undefined") {
      document.cookie = `visroslot_session=${uid}; path=/; max-age=604800; SameSite=Lax`;
      document.cookie = `slotora_session=${uid}; path=/; max-age=604800; SameSite=Lax`;
    }
  };

  const navigateAfterAuth = async (db: any, uid: string, userEmail: string) => {
    const res = await resolveFlowDestination(
      db,
      uid,
      userEmail,
      accountType,
      rawNext
    );

    if (!res.hasPlan && res.role === "OWNER" && !rawNext?.startsWith("/checkout")) {
      if (onAuthenticatedUnpaid) {
        onAuthenticatedUnpaid();
        return;
      }
      router.push("/?welcome=1");
      router.refresh();
      return;
    }

    router.push(res.destination);
    router.refresh();
  };

  const handleGoogleAuth = async () => {
    setErrorMessage(null);

    if (typeof navigator !== "undefined" && typeof window !== "undefined") {
      const ua = navigator.userAgent || "";
      const inApp = /Instagram|FBAN|FBAV|Twitter|Line|BytedanceWebview/i.test(ua);
      const isAndroid = /Android/i.test(ua);
      if (inApp) {
        if (isAndroid) {
          const cleanUrl = window.location.href.replace(/^https?:\/\//, "");
          window.location.href = `intent://${cleanUrl}#Intent;scheme=https;package=com.android.chrome;end;`;
          return;
        }
        setErrorMessage(
          "Google sign-in is blocked inside in-app browsers. Please open in Chrome or Safari, or use Email & Password."
        );
        return;
      }
    }

    setGoogleLoading(true);
    try {
      const { auth, db, isConfigured } = getFirebaseClient();
      if (!isConfigured || !auth) {
        setErrorMessage("Authentication is unavailable right now. Please try again.");
        setGoogleLoading(false);
        return;
      }

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const userCredential = await signInWithPopup(auth, provider);
      const user = userCredential.user;
      const cleanEmail = (user.email || "").toLowerCase();

      setSessionCookies(user.uid);

      if (db) {
        const userRef = doc(db, "users", user.uid);
        const userSnap = await getDoc(userRef);
        const isOwnerEmail = cleanEmail === OWNER_EMAIL;

        if (!userSnap.exists()) {
          await setDoc(userRef, {
            id: user.uid,
            email: user.email,
            fullName:
              user.displayName ||
              (accountType === "owner" ? "Business Owner" : "Customer"),
            photoURL: user.photoURL || "",
            role: accountType === "owner" ? "OWNER" : "CUSTOMER",
            is_owner: accountType === "owner" || isOwnerEmail,
            lifetime_free: isOwnerEmail,
            authProvider: "google",
            dpdp_consent: true,
            consent_timestamp: new Date().toISOString(),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        } else {
          await setDoc(
            userRef,
            {
              email: user.email,
              fullName:
                user.displayName || userSnap.data()?.fullName || "Business Owner",
              photoURL: user.photoURL || userSnap.data()?.photoURL || "",
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        }

        const userCtx = await getUserPersonalBusiness(db, user.uid, user.email);
        if (
          userCtx.business &&
          userCtx.business.owner_id !== user.uid &&
          isOwnerEmail
        ) {
          await updateDoc(doc(db, "businesses", userCtx.business.id), {
            owner_id: user.uid,
            updated_at: new Date().toISOString(),
          });
        }

        await navigateAfterAuth(db, user.uid, cleanEmail);
      } else {
        router.push(accountType === "owner" ? "/?welcome=1" : "/profile");
      }
    } catch (err: any) {
      if (err.code === "auth/popup-blocked") {
        setErrorMessage(
          "Popup was blocked by your browser. Please allow popups or sign in with Email & Password."
        );
      } else if (
        err.code !== "auth/popup-closed-by-user" &&
        err.code !== "auth/cancelled-popup-request"
      ) {
        setErrorMessage(
          err.message || "Google sign-in failed. Please try Email & Password."
        );
      }
    } finally {
      setGoogleLoading(false);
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
      if (password.length < 6) {
        setErrorMessage("Password must be at least 6 characters.");
        return;
      }
      if (!dpdpConsent) {
        setErrorMessage(
          "Please review and accept the Privacy Notice and Terms to create your account."
        );
        return;
      }
    }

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
        setSessionCookies(cred.user.uid);
        if (db) {
          await setDoc(
            doc(db, "users", cred.user.uid),
            { id: cred.user.uid, email: cleanEmail, updatedAt: new Date().toISOString() },
            { merge: true }
          ).catch(() => {});
          await navigateAfterAuth(db, cred.user.uid, cleanEmail);
        } else {
          router.push(accountType === "owner" ? "/?welcome=1" : "/profile");
        }
      } else {
        const cleanDigits = phone.replace(/\D/g, "").slice(-10);
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: fullName.trim() }).catch(() => {});
        await sendEmailVerification(cred.user).catch(() => {});
        setSessionCookies(cred.user.uid);

        const isOwnerEmail = cleanEmail === OWNER_EMAIL;
        if (db) {
          await setDoc(
            doc(db, "users", cred.user.uid),
            {
              id: cred.user.uid,
              email: cleanEmail,
              fullName: fullName.trim(),
              phone: cleanDigits,
              role: accountType === "owner" ? "OWNER" : "CUSTOMER",
              is_owner: accountType === "owner" || isOwnerEmail,
              lifetime_free: isOwnerEmail,
              authProvider: "email",
              dpdp_consent: true,
              consent_timestamp: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
          await navigateAfterAuth(db, cred.user.uid, cleanEmail);
        } else {
          router.push(accountType === "owner" ? "/?welcome=1" : "/profile");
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
        msg = "An account with this email already exists. Please Sign In instead.";
        setAuthMode("signin");
      } else if (err.code === "auth/too-many-requests") {
        msg = "Too many attempts. Please wait a moment or reset your password.";
      } else if (err.message) {
        msg = err.message;
      }
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] text-[#10251D] dark:text-[#FFFFFF] flex flex-col justify-between transition-colors duration-200 selection:bg-[#046A38] selection:text-white overflow-x-hidden">
      {/* Top Bar: Logo Top-Left + Theme Toggle Right */}
      <header className="w-full border-b border-[#D8DED8] dark:border-[#D8DED8]/15 bg-[#F7F6F0]/90 dark:bg-[#10251D]/90 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <VisroSlotLogo size="md" href="/" />
          <div className="flex items-center gap-3">
            <a
              href={VISRO_PHONE_TEL}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#404944] hover:text-[#046A38] dark:text-[#A7B9AA] dark:hover:text-[#FFFFFF] transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6]" />
              <span className="font-mono">{VISRO_PHONE}</span>
            </a>
            <ThemeToggle variant="compact" size="sm" />
          </div>
        </div>
      </header>

      {/* Main Split Entry Layout Matching Flowchart Page 1 Top Box */}
      <main className="flex-1 flex items-center py-8 sm:py-12 px-4 sm:px-6 lg:px-8 relative">
        {/* Ambient Accent Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-10 left-1/4 -z-10 w-[520px] h-[360px] rounded-full bg-[#046A38]/10 dark:bg-[#046A38]/25 blur-[110px]"
        />

        <div className="max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* LEFT PANEL: Animated "Get Started" */}
          <div className="lg:col-span-6 space-y-6 animate-visro-fade-up">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#046A38]/10 dark:bg-[#046A38]/40 border border-[#046A38]/25 dark:border-[#9EF6B6]/35 text-[#046A38] dark:text-[#9EF6B6] text-[11px] font-mono font-bold uppercase tracking-widest">
              <Sparkles className="w-3.5 h-3.5" />
              <span>VISROSLOT • Simple Appointment Booking</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-4xl sm:text-5xl font-black text-[#10251D] dark:text-[#FFFFFF] tracking-tight leading-[1.08]">
                Get Started with{" "}
                <span className="text-[#046A38] dark:text-[#9EF6B6]">
                  VISROSLOT
                </span>
              </h1>
              <p className="text-sm sm:text-base text-[#404944] dark:text-[#D8DED8] max-w-lg leading-relaxed">
                Sign in or create your account in seconds to explore how VISROSLOT helps your business, pick your plan, and launch your booking link.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleGetStartedFocus}
                className="px-7 py-3.5 rounded-md bg-[#046A38] hover:bg-[#03522b] text-[#FFFFFF] text-sm font-bold shadow-md transition-all duration-200 active:scale-95 flex items-center gap-2 cursor-pointer ring-2 ring-[#9EF6B6]/30 group"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setAuthMode("signup");
                  handleGetStartedFocus();
                }}
                className="px-5 py-3.5 rounded-md border border-[#D8DED8] dark:border-[#D8DED8]/25 bg-[#FFFFFF] dark:bg-[#043D2E] hover:border-[#046A38] text-[#10251D] dark:text-[#FFFFFF] text-sm font-semibold transition-all cursor-pointer"
              >
                Create Account
              </button>
            </div>

            {/* Animated Interactive Journey Showcase */}
            <div className="pt-3 space-y-2.5 animate-visro-fade-up-delay-1">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#707974] dark:text-[#A7B9AA] flex items-center gap-1.5">
                <CalendarCheck2 className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6]" />
                <span>3 Simple Steps After You Sign In</span>
              </div>

              <div className="space-y-2">
                {ANIMATED_HIGHLIGHTS.map((item, idx) => {
                  const Icon = item.icon;
                  const isActive = idx === activeSlide;
                  return (
                    <div
                      key={item.step}
                      onClick={() => setActiveSlide(idx)}
                      className={`p-3.5 rounded-xl border transition-all duration-300 cursor-pointer flex items-center gap-3.5 ${
                        isActive
                          ? "bg-[#FFFFFF] dark:bg-[#043D2E] border-[#046A38] dark:border-[#9EF6B6]/60 shadow-md translate-x-1"
                          : "bg-[#F7F6F0]/80 dark:bg-[#043D2E]/40 border-[#D8DED8] dark:border-[#D8DED8]/15 opacity-80 hover:opacity-100"
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 transition-colors ${
                          isActive
                            ? "bg-[#046A38] text-[#FFFFFF]"
                            : "bg-[#D8DED8]/40 dark:bg-[#10251D] text-[#404944] dark:text-[#A7B9AA]"
                        }`}
                      >
                        {item.step}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-[#10251D] dark:text-[#FFFFFF] flex items-center gap-2">
                          <span>{item.title}</span>
                          {isActive && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#046A38] dark:bg-[#9EF6B6] animate-ping" />
                          )}
                        </div>
                        <p className="text-[11px] sm:text-xs text-[#404944] dark:text-[#D8DED8] truncate">
                          {item.desc}
                        </p>
                      </div>
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive
                            ? "text-[#046A38] dark:text-[#9EF6B6]"
                            : "text-[#707974] dark:text-[#A7B9AA]"
                        }`}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pt-1 text-[11px] text-[#707974] dark:text-[#A7B9AA] font-mono">
                <Volume2 className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6]" />
                <span>Includes instant owner audio booking alerts &amp; live calendar</span>
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: Google + Email + Password + Create Account */}
          <div
            ref={cardRef}
            className={`lg:col-span-6 animate-visro-fade-up-delay-2 transition-all duration-300 ${
              cardHighlight ? "scale-[1.01]" : ""
            }`}
          >
            <div
              className={`bg-[#FFFFFF] dark:bg-[#043D2E] p-6 sm:p-8 rounded-2xl border shadow-lg transition-all duration-300 ${
                cardHighlight
                  ? "border-[#046A38] ring-4 ring-[#046A38]/20 dark:ring-[#9EF6B6]/20"
                  : "border-[#D8DED8] dark:border-[#D8DED8]/25"
              }`}
            >
              {/* Sign In / Create Account Tabs */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F7F6F0] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 rounded-lg mb-4">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("signin");
                    setErrorMessage(null);
                  }}
                  className={`py-2 text-xs font-bold font-mono rounded-md transition-all cursor-pointer ${
                    authMode === "signin"
                      ? "bg-[#046A38] text-[#FFFFFF] shadow-xs"
                      : "text-[#404944] dark:text-[#A7B9AA] hover:text-[#10251D] dark:hover:text-[#FFFFFF]"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("signup");
                    setErrorMessage(null);
                  }}
                  className={`py-2 text-xs font-bold font-mono rounded-md transition-all cursor-pointer ${
                    authMode === "signup"
                      ? "bg-[#046A38] text-[#FFFFFF] shadow-xs"
                      : "text-[#404944] dark:text-[#A7B9AA] hover:text-[#10251D] dark:hover:text-[#FFFFFF]"
                  }`}
                >
                  Create Account
                </button>
              </div>

              {/* Account Type Toggle */}
              <div className="flex items-center justify-between gap-2 mb-5 text-[11px] font-mono">
                <span className="text-[#707974] dark:text-[#A7B9AA] uppercase font-bold">
                  I am a:
                </span>
                <div className="inline-flex rounded-md border border-[#D8DED8] dark:border-[#D8DED8]/20 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setAccountType("owner")}
                    className={`px-3 py-1 flex items-center gap-1 cursor-pointer transition-colors ${
                      accountType === "owner"
                        ? "bg-[#10251D] dark:bg-[#046A38] text-white font-bold"
                        : "bg-[#FAF9F3] dark:bg-[#10251D]/50 text-[#404944] dark:text-[#A7B9AA]"
                    }`}
                  >
                    <Building2 className="w-3 h-3" />
                    <span>Business</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccountType("customer")}
                    className={`px-3 py-1 flex items-center gap-1 cursor-pointer transition-colors ${
                      accountType === "customer"
                        ? "bg-[#10251D] dark:bg-[#046A38] text-white font-bold"
                        : "bg-[#FAF9F3] dark:bg-[#10251D]/50 text-[#404944] dark:text-[#A7B9AA]"
                    }`}
                  >
                    <User className="w-3 h-3" />
                    <span>Customer</span>
                  </button>
                </div>
              </div>

              {errorMessage && (
                <div className="mb-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* 1-Click Google Button */}
              <button
                type="button"
                onClick={handleGoogleAuth}
                disabled={googleLoading || loading}
                className="w-full py-3 px-4 rounded-lg border border-[#D8DED8] dark:border-[#D8DED8]/30 bg-[#FFFFFF] dark:bg-[#10251D] text-xs sm:text-sm font-semibold text-[#10251D] dark:text-[#FFFFFF] hover:bg-[#F7F6F0] dark:hover:bg-[#10251D]/80 transition-all flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer shadow-xs"
              >
                {googleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#046A38]" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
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
                  {googleLoading
                    ? "Connecting Google..."
                    : authMode === "signup"
                    ? "Continue with Google"
                    : "Sign in with Google"}
                </span>
              </button>

              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#D8DED8] dark:border-[#D8DED8]/20" />
                </div>
                <div className="relative flex justify-center text-[10px] font-mono uppercase">
                  <span className="bg-[#FFFFFF] dark:bg-[#043D2E] px-3 text-[#707974] dark:text-[#A7B9AA] font-bold tracking-wider">
                    Or with Email
                  </span>
                </div>
              </div>

              {/* Email & Password Form */}
              <form onSubmit={handleEmailAuth} className="space-y-3.5">
                {authMode === "signup" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-mono uppercase font-bold text-[#10251D] dark:text-[#FFFFFF] mb-1">
                        Full Name *
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#707974]" />
                        <input
                          type="text"
                          required
                          placeholder="Your name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className="w-full pl-9 pr-3 py-2.5 text-xs bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/30 rounded-lg text-[#10251D] dark:text-[#FFFFFF] focus:outline-none focus:border-[#046A38]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-mono uppercase font-bold text-[#10251D] dark:text-[#FFFFFF] mb-1">
                        Mobile Number *
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#707974]" />
                        <input
                          type="tel"
                          required
                          maxLength={10}
                          placeholder="10-digit mobile"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                          className="w-full pl-9 pr-3 py-2.5 text-xs bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/30 rounded-lg text-[#10251D] dark:text-[#FFFFFF] font-mono focus:outline-none focus:border-[#046A38]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-mono uppercase font-bold text-[#10251D] dark:text-[#FFFFFF] mb-1">
                    Email *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#707974]" />
                    <input
                      ref={emailInputRef}
                      type="email"
                      required
                      placeholder={
                        accountType === "owner" ? "owner@yourbusiness.com" : "you@example.com"
                      }
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-xs bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/30 rounded-lg text-[#10251D] dark:text-[#FFFFFF] focus:outline-none focus:border-[#046A38]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-mono uppercase font-bold text-[#10251D] dark:text-[#FFFFFF]">
                      Password *
                    </label>
                    {authMode === "signin" && (
                      <Link
                        href="/forgot-password"
                        className="text-[11px] font-mono text-[#046A38] dark:text-[#9EF6B6] hover:underline"
                      >
                        Forgot password?
                      </Link>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#707974]" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      placeholder={
                        authMode === "signup"
                          ? "Create password (min 6 characters)"
                          : "Enter your password"
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-9 pr-10 py-2.5 text-xs bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/30 rounded-lg text-[#10251D] dark:text-[#FFFFFF] focus:outline-none focus:border-[#046A38]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#707974] hover:text-[#10251D] dark:hover:text-[#FFFFFF] cursor-pointer"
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
                </div>

                {authMode === "signup" && (
                  <label className="flex items-start gap-2.5 text-[11px] text-[#404944] dark:text-[#D8DED8] pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={dpdpConsent}
                      onChange={(e) => setDpdpConsent(e.target.checked)}
                      className="mt-0.5 rounded border-[#D8DED8] text-[#046A38] focus:ring-[#046A38]"
                    />
                    <span>
                      I agree to the{" "}
                      <Link href="/privacy" className="text-[#046A38] dark:text-[#9EF6B6] underline">
                        Privacy Notice
                      </Link>{" "}
                      and{" "}
                      <Link href="/terms" className="text-[#046A38] dark:text-[#9EF6B6] underline">
                        Terms of Service
                      </Link>{" "}
                      for account creation under DPDP Act 2023.
                    </span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="w-full py-3 px-4 rounded-lg text-xs sm:text-sm font-bold text-[#FFFFFF] bg-[#046A38] hover:bg-[#03522b] active:scale-95 shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {authMode === "signup" ? "Creating Account..." : "Signing In..."}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        {authMode === "signup" ? "Create Account & Continue" : "Sign In & Continue"}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              <div className="mt-5 pt-4 border-t border-[#D8DED8] dark:border-[#D8DED8]/20 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode(authMode === "signin" ? "signup" : "signin");
                    setErrorMessage(null);
                  }}
                  className="text-xs font-mono font-bold text-[#046A38] dark:text-[#9EF6B6] hover:underline cursor-pointer"
                >
                  {authMode === "signin"
                    ? "New to VISROSLOT? Create Account →"
                    : "Already have an account? Sign In →"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full border-t border-[#D8DED8]/60 dark:border-[#D8DED8]/15 py-4 px-4 text-center text-[11px] font-mono text-[#707974] dark:text-[#A7B9AA] flex flex-wrap items-center justify-center gap-4">
        <span>© {new Date().getFullYear()} VISROSLOT • EVERY SLOT. SIMPLIFIED.</span>
        <Link href="/privacy" className="hover:underline">
          Privacy Notice
        </Link>
        <Link href="/terms" className="hover:underline">
          Terms
        </Link>
        <Link href="/contact" className="hover:underline">
          Support
        </Link>
      </footer>
    </div>
  );
}
