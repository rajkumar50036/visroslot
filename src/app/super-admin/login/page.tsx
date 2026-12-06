"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, Mail, Phone, Eye, EyeOff, ShieldCheck, ArrowRight, Loader2, AlertCircle, CheckCircle2, ArrowLeft } from "lucide-react";
import { VisroSlotLogo } from "@/components/brand/VisroSlotLogo";
import { getFirebaseClient } from "@/lib/firebase/client";
import { signInWithEmailAndPassword, sendPasswordResetEmail } from "firebase/auth";
import { useRandomExample } from "@/lib/examplePlaceholders";

export default function SuperAdminLoginPage() {
  const router = useRouter();
  const randomExample = useRandomExample();
  const [authMode, setAuthMode] = useState<"mobile" | "email">("mobile");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Forgot Password modal state
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSuccess, setForgotSuccess] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);

    try {
      if (authMode === "mobile") {
        const res = await fetch("/api/super-admin/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            loginMethod: "mobile",
            mobile: mobile.trim(),
            password,
            rememberMe,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMessage(data.error || "Invalid mobile number or password.");
          setLoading(false);
          return;
        }
        if (typeof document !== "undefined" && data?.user?.uid) {
          document.cookie = `visroslot_admin_session=${data.user.uid}; path=/; max-age=604800; SameSite=Lax`;
          document.cookie = `visroslot_session=${data.user.uid}; path=/; max-age=604800; SameSite=Lax`;
        }
        router.push("/super-admin");
        router.refresh();
        return;
      }

      const { auth, isConfigured } = getFirebaseClient();
      if (!isConfigured || !auth) {
        setErrorMessage("Firebase Authentication is not available. Please verify environment credentials.");
        setLoading(false);
        return;
      }

      // Step 1: Client authenticate via Firebase Auth
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const idToken = await cred.user.getIdToken(true);

      // Step 2: Verify Super Admin session strictly on server
      const res = await fetch("/api/super-admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idToken,
          uid: cred.user.uid,
          email: cred.user.email || email.trim(),
          rememberMe,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        // Sign out client immediately if server rejects authorization
        await auth.signOut();
        setErrorMessage(data.error || "Access denied. This account does not possess Super Admin privileges.");
        setLoading(false);
        return;
      }

      // Set cookie on client directly as well for instant hydration
      if (typeof document !== "undefined") {
        document.cookie = `visroslot_admin_session=${cred.user.uid}; path=/; max-age=604800; SameSite=Lax`;
        document.cookie = `visroslot_session=${cred.user.uid}; path=/; max-age=604800; SameSite=Lax`;
      }

      // Success -> Redirect to Super Admin Command Center
      router.push("/super-admin");
      router.refresh();
    } catch (err: any) {
      console.error("Super Admin sign-in error:", err);
      let msg = "Invalid administrator credentials. Access has been logged.";
      if (err.code === "auth/invalid-credential" || err.code === "auth/wrong-password" || err.code === "auth/user-not-found") {
        msg = "Invalid email or password. Please verify your administrator credentials.";
      } else if (err.code === "auth/too-many-requests") {
        msg = "Too many failed attempts. Temporary security lockout active. Try again later.";
      }
      setErrorMessage(msg);
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotLoading(true);

    try {
      const { auth } = getFirebaseClient();
      if (auth && forgotEmail.trim()) {
        await sendPasswordResetEmail(auth, forgotEmail.trim());
      }
    } catch (e) {
      // Intentionally do not reveal whether the email exists
      console.warn("Reset email dispatched or suppressed:", e);
    } finally {
      setForgotLoading(false);
      setForgotSuccess(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-slate-900 flex flex-col justify-between py-10 px-4 sm:px-6 lg:px-8 font-sans selection:bg-[#123C30] selection:text-white">
      {/* Top Header */}
      <header className="max-w-md w-full mx-auto flex items-center justify-between pb-4">
        <VisroSlotLogo size="sm" href="/" />
        <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-mono text-[#123C30] shadow-2xs">
          <ShieldCheck className="w-3.5 h-3.5 text-[#C49A46]" />
          <span>Restricted Portal</span>
        </div>
      </header>

      {/* Main Card */}
      <div className="my-auto max-w-md w-full mx-auto">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <VisroSlotLogo variant="full" size="md" href="/" priority />
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Admin Sign In
          </h1>
          <p className="mt-1.5 text-xs text-slate-500 font-normal">
            Authenticate with verified platform administrator credentials.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5 animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span className="leading-relaxed">{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-2 p-1 rounded-2xl bg-[#FAF9F6] border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setAuthMode("mobile");
                setErrorMessage(null);
              }}
              className={`py-2 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer ${
                authMode === "mobile"
                  ? "bg-[#123C30] text-white"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              Mobile Login
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode("email");
                setErrorMessage(null);
              }}
              className={`py-2 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer ${
                authMode === "email"
                  ? "bg-[#123C30] text-white"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              Email Login
            </button>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            {authMode === "mobile" ? (
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-slate-600 font-semibold mb-1.5">
                  Admin Mobile Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="tel"
                    required
                    maxLength={13}
                    placeholder={`e.g. ${randomExample.phone}`}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-3 text-xs bg-[#FAF9F6] border border-slate-200 rounded-2xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#123C30] transition-colors tabular-nums"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-slate-600 font-semibold mb-1.5">
                  Administrator Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    placeholder="admin@visroslot.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-3 text-xs bg-[#FAF9F6] border border-slate-200 rounded-2xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#123C30] transition-colors"
                  />
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-mono uppercase tracking-wider text-slate-600 font-semibold">
                  Administrator Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(true)}
                  className="text-xs text-[#123C30] hover:underline font-mono font-medium cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-3 text-xs bg-[#FAF9F6] border border-slate-200 rounded-2xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#123C30] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Remember Session */}
            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-600 hover:text-slate-900">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-3.5 h-3.5 rounded bg-white border-slate-300 text-[#123C30] focus:ring-0 focus:outline-none cursor-pointer"
                />
                <span>Remember this session</span>
              </label>
              <span className="text-[11px] font-mono text-slate-400">Protected</span>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 rounded-full text-xs font-semibold text-white bg-[#123C30] hover:bg-[#0E2F25] active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer shadow-sm font-mono uppercase tracking-wider"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Verifying Authorization...</span>
                </>
              ) : (
                <>
                  <span>Authenticate to Console</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 text-center text-[11px] font-mono text-slate-500">
            Strict Server-Side Validation Active
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900">Reset Super Admin Password</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Enter your registered administrator email address. A password reset link will be dispatched via Firebase Authentication.
            </p>

            {forgotSuccess ? (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Request Dispatched</span>
                </div>
                <p className="text-emerald-700">
                  If an administrator account is associated with this email, a reset link has been transmitted. Check your inbox.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotModal(false);
                    setForgotSuccess(false);
                  }}
                  className="w-full mt-2 py-2 rounded-xl bg-[#123C30] hover:bg-[#0E2F25] text-white text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-3">
                <input
                  type="email"
                  required
                  placeholder="admin@visroslot.com"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-[#FAF9F6] border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#123C30]"
                />
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="flex-1 py-2 rounded-xl bg-[#123C30] hover:bg-[#0E2F25] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {forgotLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Send Link"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="max-w-md w-full mx-auto text-center text-[11px] font-mono text-slate-500">
        VisroSlot Platform Security • Authorized Access Only
      </footer>
    </div>
  );
}
