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
  ChevronDown,
  ChevronUp,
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
import {
  VisroSlotLogo,
  VISRO_PHONE,
  VISRO_PHONE_TEL,
} from "@/components/brand/VisroSlotLogo";

interface FlowEntryGateProps {
  initialMode?: "signin" | "signup";
  onAuthenticatedUnpaid?: () => void;
}

export default function FlowEntryGate({
  initialMode = "signin",
  onAuthenticatedUnpaid,
}: FlowEntryGateProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const typeParam = searchParams.get("type");

  const emailInputRef = useRef<HTMLInputElement>(null);

  const [authMode, setAuthMode] = useState<"signin" | "signup">(initialMode);
  const [emailFormOpen, setEmailFormOpen] = useState(initialMode === "signup");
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

  // Accordions (matching reference footer disclosures)
  const [infoOpen, setInfoOpen] = useState(false);
  const [policiesOpen, setPoliciesOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  const handleOpenEmailMode = (targetMode: "signin" | "signup") => {
    setAuthMode(targetMode);
    setEmailFormOpen(true);
    setErrorMessage(null);
    setTimeout(() => {
      emailInputRef.current?.focus();
    }, 150);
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
          "Popup was blocked by your browser. Please allow popups or continue with email below."
        );
      } else if (
        err.code !== "auth/popup-closed-by-user" &&
        err.code !== "auth/cancelled-popup-request"
      ) {
        setErrorMessage(
          err.message || "Google sign-in failed. Please try Continue with email."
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
          "Please accept the Privacy Policy and Terms of Service to create your account."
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
        msg = "An account with this email already exists. Please sign in instead.";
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
    <div className="min-h-screen w-full bg-[#06120D] text-[#FFFFFF] grid grid-cols-1 md:grid-cols-2 overflow-x-hidden selection:bg-[#046A38] selection:text-white">
      {/* ================================================================= */}
      {/* LEFT HALF: Atmospheric Horizon Visual + Editorial Typography       */}
      {/* ================================================================= */}
      <div className="relative min-h-[300px] md:min-h-screen flex flex-col justify-between p-6 sm:p-8 lg:p-14 overflow-hidden bg-gradient-to-b from-[#040B08] via-[#071811] to-[#040C09] border-b md:border-b-0 md:border-r border-white/10">
        {/* Animated Starfield & Horizon Arc Atmosphere */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {/* Subtle stars */}
          <div className="absolute top-[16%] left-[22%] w-1 h-1 rounded-full bg-[#9EF6B6]/50 animate-pulse" />
          <div className="absolute top-[28%] right-[25%] w-1.5 h-1.5 rounded-full bg-white/40 animate-pulse" />
          <div className="absolute top-[42%] left-[55%] w-1 h-1 rounded-full bg-[#9EF6B6]/60 animate-pulse" />

          {/* Sweeping Glowing Curved Horizon Arc */}
          <div
            className="animate-horizon-pulse absolute left-1/2 top-[34%] md:top-[38%] w-[160%] aspect-square rounded-full border-t-[2px] border-[#9EF6B6]/80"
            style={{
              background:
                "radial-gradient(ellipse 65% 32% at 50% 0%, rgba(158, 246, 182, 0.24) 0%, rgba(4, 106, 56, 0.14) 22%, rgba(4, 12, 9, 0.96) 55%)",
              boxShadow:
                "0 -22px 70px -10px rgba(4, 106, 56, 0.55), 0 -4px 24px rgba(158, 246, 182, 0.45)",
            }}
          />

          {/* Bright horizon flare star */}
          <div className="hidden md:block absolute left-[54%] top-[38.2%] w-2 h-2 rounded-full bg-white shadow-[0_0_24px_6px_rgba(158,246,182,0.85)] animate-pulse" />
        </div>

        {/* Top-Left Logo */}
        <div className="relative z-10 flex items-center justify-between">
          <VisroSlotLogo variant="dark" size="sm" href="/" showTagline={false} />
        </div>

        {/* Bottom-Left Editorial Copy (Matching Reference Screenshot Position) */}
        <div className="relative z-10 mt-auto pt-20 md:pt-0 space-y-3 sm:space-y-4 animate-visro-fade-up">
          <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#9EF6B6]/90 font-semibold">
            VISROSLOT BOOKING OS
          </div>

          <h1 className="font-display text-3xl lg:text-[44px] font-bold tracking-tight text-[#FFFFFF] leading-[1.12]">
            Run your business.
            <br />
            See the bigger picture.
          </h1>

          <p className="text-xs sm:text-sm lg:text-base text-[#A7B9AA] max-w-md leading-relaxed">
            Appointments, staff schedules and client bookings, together in one workspace.
          </p>

          <p className="text-xs text-[#707974] pt-1">
            Built for everyday service businesses.
          </p>
        </div>
      </div>

      {/* ================================================================= */}
      {/* RIGHT HALF: Centered Sleek Auth Stack (Pill CTAs + Accordions)     */}
      {/* ================================================================= */}
      <div className="relative flex flex-col justify-center items-center px-6 py-8 md:py-6 sm:px-8 lg:px-14 bg-[#081510]">
        <div className="w-full max-w-[370px] space-y-6 animate-visro-fade-up-delay-1">
          {/* Centered Brand Mark + Heading */}
          <div className="flex flex-col items-center text-center space-y-4">
            <VisroSlotLogo
              variant="dark"
              size="md"
              href={null}
              showTagline={false}
            />

            <div className="space-y-1">
              <h2 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#FFFFFF]">
                {authMode === "signup"
                  ? "Create your account"
                  : "Sign in to your business"}
              </h2>
              <p className="text-xs sm:text-sm text-[#A7B9AA]">
                Your business, all in one place.
              </p>
            </div>

            {/* Subtle Account Switcher (Business vs Customer) */}
            <div className="inline-flex items-center p-0.5 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono">
              <button
                type="button"
                onClick={() => setAccountType("owner")}
                className={`px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 cursor-pointer ${
                  accountType === "owner"
                    ? "bg-[#046A38] text-white font-semibold"
                    : "text-[#A7B9AA] hover:text-white"
                }`}
              >
                <Building2 className="w-3 h-3" />
                <span>Business</span>
              </button>
              <button
                type="button"
                onClick={() => setAccountType("customer")}
                className={`px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 cursor-pointer ${
                  accountType === "customer"
                    ? "bg-[#046A38] text-white font-semibold"
                    : "text-[#A7B9AA] hover:text-white"
                }`}
              >
                <User className="w-3 h-3" />
                <span>Customer</span>
              </button>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Action Buttons Stack (Matches Reference Screenshot Clean Pill Buttons) */}
          <div className="space-y-3">
            {/* Primary White Pill: Continue with Google */}
            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={googleLoading || loading}
              className="w-full py-3.5 px-5 rounded-full bg-[#FFFFFF] hover:bg-[#F3F4F6] text-[#111827] text-sm font-semibold transition-all active:scale-[0.99] flex items-center justify-center gap-2.5 shadow-sm disabled:opacity-60 cursor-pointer"
            >
              {googleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#046A38]" />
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

            {/* Secondary Pill or Expanded Email Form */}
            {!emailFormOpen ? (
              <button
                type="button"
                onClick={() => handleOpenEmailMode("signin")}
                className="w-full py-3.5 px-5 rounded-full bg-[#142920] hover:bg-[#19352A] text-[#FFFFFF] border border-white/10 text-sm font-semibold transition-all active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Mail className="w-4 h-4 text-[#9EF6B6]" />
                <span>Continue with email</span>
              </button>
            ) : (
              <form
                onSubmit={handleEmailAuth}
                className="p-4 rounded-2xl bg-[#0D2119] border border-white/15 space-y-3 animate-visro-pop"
              >
                {authMode === "signup" && (
                  <div className="space-y-2.5">
                    <div className="relative">
                      <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A7B9AA]" />
                      <input
                        type="text"
                        required
                        placeholder="Full name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-[#06120D] border border-white/15 rounded-xl text-white placeholder-[#707974] focus:outline-none focus:border-[#9EF6B6]"
                      />
                    </div>
                    <div className="relative">
                      <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A7B9AA]" />
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        placeholder="10-digit mobile number"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                        className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-[#06120D] border border-white/15 rounded-xl text-white placeholder-[#707974] font-mono focus:outline-none focus:border-[#9EF6B6]"
                      />
                    </div>
                  </div>
                )}

                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A7B9AA]" />
                  <input
                    ref={emailInputRef}
                    type="email"
                    required
                    placeholder={
                      accountType === "owner" ? "owner@yourbusiness.com" : "you@example.com"
                    }
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-[#06120D] border border-white/15 rounded-xl text-white placeholder-[#707974] focus:outline-none focus:border-[#9EF6B6]"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A7B9AA]" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    placeholder={
                      authMode === "signup"
                        ? "Password (min 6 characters)"
                        : "Enter your password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-10 py-2.5 text-xs bg-[#06120D] border border-white/15 rounded-xl text-white placeholder-[#707974] focus:outline-none focus:border-[#9EF6B6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A7B9AA] hover:text-white cursor-pointer"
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
                  <div className="flex items-center justify-between text-[11px]">
                    <button
                      type="button"
                      onClick={() => setEmailFormOpen(false)}
                      className="text-[#A7B9AA] hover:text-white cursor-pointer"
                    >
                      ← Back
                    </button>
                    <Link
                      href="/forgot-password"
                      className="text-[#9EF6B6] hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                )}

                {authMode === "signup" && (
                  <label className="flex items-start gap-2 text-[11px] text-[#A7B9AA] cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      checked={dpdpConsent}
                      onChange={(e) => setDpdpConsent(e.target.checked)}
                      className="mt-0.5 rounded border-white/30 bg-[#06120D] text-[#046A38]"
                    />
                    <span>
                      I accept the{" "}
                      <Link href="/privacy" className="text-[#9EF6B6] underline">
                        Privacy Notice
                      </Link>{" "}
                      and{" "}
                      <Link href="/terms" className="text-[#9EF6B6] underline">
                        Terms of Service
                      </Link>
                      .
                    </span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="w-full py-3 rounded-full bg-[#046A38] hover:bg-[#058246] text-white text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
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

          {/* New to VISROSLOT? Outlined Pill CTA */}
          <div className="pt-2 space-y-2.5 text-center">
            <div className="text-xs text-[#A7B9AA]">
              {authMode === "signup"
                ? "Already have a business account?"
                : "New to VISROSLOT?"}
            </div>

            {authMode === "signup" ? (
              <button
                type="button"
                onClick={() => handleOpenEmailMode("signin")}
                className="relative w-full py-3 px-5 rounded-full border border-white/25 hover:border-[#9EF6B6]/70 text-white text-sm font-semibold transition-all flex items-center justify-center cursor-pointer"
              >
                <span>Sign in instead</span>
                <ArrowRight className="w-4 h-4 absolute right-5 text-[#A7B9AA]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleOpenEmailMode("signup")}
                className="relative w-full py-3 px-5 rounded-full border border-white/25 hover:border-[#9EF6B6]/70 text-white text-sm font-semibold transition-all flex items-center justify-center cursor-pointer group"
              >
                <span>Create your business</span>
                <ArrowRight className="w-4 h-4 absolute right-5 text-[#A7B9AA] group-hover:translate-x-0.5 group-hover:text-white transition-all" />
              </button>
            )}
          </div>

          {/* Legal Note & Expandable Footer Accordions */}
          <div className="pt-3 space-y-3 text-center">
            <p className="text-[11px] text-[#707974] leading-relaxed">
              For authorized business users aged 18+. New business owners accept applicable terms and policies during setup.
            </p>

            <div className="flex items-center justify-center gap-4 text-[11px] text-[#A7B9AA]">
              <Link href="/privacy" className="hover:text-white transition-colors">
                Privacy Policy
              </Link>
              <Link href="/terms" className="hover:text-white transition-colors">
                Terms of Service
              </Link>
              <Link href="/help" className="hover:text-white transition-colors">
                Help
              </Link>
            </div>

            <div className="border-t border-white/10 pt-2 text-left text-xs">
              <button
                type="button"
                onClick={() => setInfoOpen(!infoOpen)}
                className="w-full py-2 flex items-center justify-between text-[#D8DED8] hover:text-white transition-colors cursor-pointer"
              >
                <span>How we use your information</span>
                {infoOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#A7B9AA]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#A7B9AA]" />
                )}
              </button>
              {infoOpen && (
                <p className="pb-2 text-[11px] text-[#A7B9AA] leading-relaxed">
                  Your account details are used strictly to authenticate your workspace, generate your booking link, and notify you of appointments. VISROSLOT never sells user or customer data.
                </p>
              )}

              <div className="border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setPoliciesOpen(!policiesOpen)}
                  className="w-full py-2 flex items-center justify-between text-[#D8DED8] hover:text-white transition-colors cursor-pointer"
                >
                  <span>More information &amp; policies</span>
                  {policiesOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#A7B9AA]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#A7B9AA]" />
                  )}
                </button>
                {policiesOpen && (
                  <div className="pb-2 flex flex-wrap gap-3 text-[11px] text-[#9EF6B6]">
                    <Link href="/privacy/requests" className="hover:underline">
                      Data Rights Portal
                    </Link>
                    <Link href="/cancellation-policy" className="hover:underline">
                      Cancellation Policy
                    </Link>
                    <a href={VISRO_PHONE_TEL} className="hover:underline">
                      Support: {VISRO_PHONE}
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-1 text-[10px] font-mono text-[#707974]">
              © {new Date().getFullYear()} VISROSLOT • EVERY SLOT. SIMPLIFIED.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
