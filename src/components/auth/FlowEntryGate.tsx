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
  Calendar,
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
import { ThemeToggle } from "@/components/theme/ThemeToggle";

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

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [dpdpConsent, setDpdpConsent] = useState(false);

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
          "Google sign-in is restricted inside in-app browsers. Please open in Chrome or Safari, or continue with email below."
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
        router.push(accountType === "owner" ? "/#pricing" : "/profile");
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
          router.push(accountType === "owner" ? "/#pricing" : "/profile");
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
          router.push(accountType === "owner" ? "/#pricing" : "/profile");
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

          {/* Compact Real Schedule Preview Card */}
          <div className="p-4 rounded-[12px] bg-[#0D2E25] border border-[#FFFFFF]/15 space-y-3">
            <div className="flex items-center justify-between text-xs text-[#E6EBE5]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Calendar className="w-3.5 h-3.5 text-[#C6A15B]" />
                <span>Next steps after sign in</span>
              </span>
              <span className="text-[#C6A15B] font-medium">4 steps</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-[#E6EBE5]">
              <div className="p-2.5 rounded-lg bg-[#123C30] border border-[#FFFFFF]/10">
                1. Sign in
              </div>
              <div className="p-2.5 rounded-lg bg-[#123C30] border border-[#FFFFFF]/10">
                2. Choose plan
              </div>
              <div className="p-2.5 rounded-lg bg-[#123C30] border border-[#FFFFFF]/10">
                3. Confirm payment
              </div>
              <div className="p-2.5 rounded-lg bg-[#123C30] border border-[#FFFFFF]/10">
                4. Launch booking page
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-[#A6B5AD]">
          Built for salons, clinics, studios, and service teams.
        </div>
      </div>

      {/* RIGHT PANEL: Auth Stack on Warm Ivory (Light) / Charcoal Forest (Dark) */}
      <div className="relative flex flex-col justify-center items-center px-6 py-10 sm:px-10 lg:px-14 bg-[#FAF9F6] dark:bg-[#0E1513]">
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

            {/* Account Role Switcher */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] text-xs">
              <button
                type="button"
                onClick={() => setAccountType("owner")}
                className={`px-3.5 py-1.5 rounded-md transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer ${
                  accountType === "owner"
                    ? "bg-[#123C30] text-[#FFFFFF] font-medium"
                    : "text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18] dark:hover:text-[#F2F4F2]"
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Business</span>
              </button>
              <button
                type="button"
                onClick={() => setAccountType("customer")}
                className={`px-3.5 py-1.5 rounded-md transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer ${
                  accountType === "customer"
                    ? "bg-[#123C30] text-[#FFFFFF] font-medium"
                    : "text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18] dark:hover:text-[#F2F4F2]"
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Customer</span>
              </button>
            </div>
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
                        required
                        placeholder="Full name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg text-[#161B18] dark:text-[#F2F4F2] placeholder-[#4B5751]/70 focus:outline-none focus:border-[#123C30]"
                      />
                    </div>
                    <div className="relative">
                      <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4B5751]" />
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        placeholder="10-digit mobile number"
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
                    required
                    placeholder={
                      authMode === "signup"
                        ? "Password (min 6 characters)"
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

                {authMode === "signup" && (
                  <label className="flex items-start gap-2.5 text-xs text-[#4B5751] dark:text-[#A6B5AD] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={dpdpConsent}
                      onChange={(e) => setDpdpConsent(e.target.checked)}
                      className="mt-0.5 rounded border-[#E6EBE5] text-[#123C30]"
                    />
                    <span>
                      I accept the{" "}
                      <Link
                        href="/privacy"
                        className="text-[#123C30] dark:text-[#C6A15B] underline"
                      >
                        Privacy Policy
                      </Link>{" "}
                      and{" "}
                      <Link
                        href="/terms"
                        className="text-[#123C30] dark:text-[#C6A15B] underline"
                      >
                        Terms of Service
                      </Link>
                      .
                    </span>
                  </label>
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
                <span>Create your business</span>
                <ArrowRight className="w-4 h-4 absolute right-4 text-[#4B5751]" />
              </button>
            )}
          </div>

          {/* Legal & DPDP Disclosures */}
          <div className="pt-2 space-y-3 text-center">
            <p className="text-xs text-[#4B5751] dark:text-[#A6B5AD] leading-relaxed">
              For authorized business users aged 18+. New business owners accept applicable terms and policies during setup.
            </p>

            <div className="flex items-center justify-center gap-4 text-xs text-[#4B5751] dark:text-[#A6B5AD]">
              <Link href="/privacy" className="hover:text-[#161B18] dark:hover:text-[#F2F4F2]">
                Privacy Policy
              </Link>
              <Link href="/terms" className="hover:text-[#161B18] dark:hover:text-[#F2F4F2]">
                Terms of Service
              </Link>
              <Link href="/help" className="hover:text-[#161B18] dark:hover:text-[#F2F4F2]">
                Help
              </Link>
            </div>

            <div className="border-t border-[#E6EBE5] dark:border-[#22322D] pt-2 text-left text-xs">
              <button
                type="button"
                onClick={() => setInfoOpen(!infoOpen)}
                className="w-full py-2 flex items-center justify-between text-[#161B18] dark:text-[#F2F4F2] font-medium cursor-pointer"
              >
                <span>How we use your information</span>
                {infoOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#4B5751]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#4B5751]" />
                )}
              </button>
              {infoOpen && (
                <p className="pb-2 text-xs text-[#4B5751] dark:text-[#A6B5AD] leading-relaxed">
                  Account details are used solely to authenticate your workspace, generate your booking link, and deliver appointment notifications. VISROSLOT never sells user or customer data.
                </p>
              )}

              <div className="border-t border-[#E6EBE5] dark:border-[#22322D]">
                <button
                  type="button"
                  onClick={() => setPoliciesOpen(!policiesOpen)}
                  className="w-full py-2 flex items-center justify-between text-[#161B18] dark:text-[#F2F4F2] font-medium cursor-pointer"
                >
                  <span>More information &amp; policies</span>
                  {policiesOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#4B5751]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#4B5751]" />
                  )}
                </button>
                {policiesOpen && (
                  <div className="pb-2 flex flex-wrap gap-3 text-xs text-[#123C30] dark:text-[#C6A15B] font-medium">
                    <Link href="/privacy/requests" className="hover:underline">
                      DPDP Rights Portal
                    </Link>
                    <Link href="/cancellation-policy" className="hover:underline">
                      Cancellation Policy
                    </Link>
                    <a href={VISRO_PHONE_TEL} className="hover:underline tabular-nums">
                      Support: {VISRO_PHONE}
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
