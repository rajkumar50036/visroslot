"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import { getFirebaseClient } from "@/lib/firebase/client";
import {
  completeFirebaseEmailLinkVerification,
  confirmFirebasePhoneOtp,
  sendFirebaseEmailLinkVerification,
  sendFirebasePhoneOtp,
} from "@/lib/firebase/firebaseOtp";
import type { ConfirmationResult } from "firebase/auth";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import {
  AnimatedOtpVerification,
  type OtpVerificationStatus,
} from "@/components/ui/AnimatedOtpVerification";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  FileText,
  HelpCircle,
  Loader2,
  ShieldCheck,
  Trash2,
  Undo2,
  UserCheck,
} from "lucide-react";

type RequestType =
  | "ACCESS_DATA"
  | "CORRECT_DATA"
  | "UPDATE_DATA"
  | "ERASE_DATA"
  | "WITHDRAW_CONSENT"
  | "PRIVACY_GRIEVANCE"
  | "OTHER_PRIVACY_REQUEST";

function formatRequestStatusLabel(raw?: string): string {
  const s = String(raw || "SUBMITTED").toUpperCase();
  if (s === "VERIFICATION_REQUIRED") return "Verification Required";
  if (s === "UNDER_REVIEW" || s === "IN_REVIEW_GRIEVANCE_OFFICER") return "Under Review";
  if (s === "ADDITIONAL_INFO_REQUIRED") return "Additional Information Required";
  if (s === "APPROVED") return "Approved";
  if (s === "REJECTED") return "Rejected with Reason";
  if (s === "COMPLETED" || s === "COMPLETED_STATUTORY_TAX_RETAINED") return "Completed";
  return "Submitted";
}

export function PrivacyRequestsCentre() {
  const [activeTab, setActiveTab] = useState<"submit" | "track" | "consents">("submit");
  const [requestType, setRequestType] = useState<RequestType>("ACCESS_DATA");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [correctedName, setCorrectedName] = useState("");
  const [correctedPhone, setCorrectedPhone] = useState("");
  const [details, setDetails] = useState("");
  const [identityAffirmed, setIdentityAffirmed] = useState(false);
  const [erasureUnderstood, setErasureUnderstood] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpStatus, setOtpStatus] = useState<OtpVerificationStatus>("idle");
  const [signedInEmail, setSignedInEmail] = useState<string>("");
  const [firebaseEmailLinkSent, setFirebaseEmailLinkSent] = useState(false);
  const [firebasePhoneConfirmation, setFirebasePhoneConfirmation] =
    useState<ConfirmationResult | null>(null);
  const [sendingSmsOtp, setSendingSmsOtp] = useState(false);
  const [firebaseVerifiedToken, setFirebaseVerifiedToken] = useState<string | null>(null);
  const [firebaseVerifiedPhone, setFirebaseVerifiedPhone] = useState<string>("");
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    const { auth } = getFirebaseClient();
    if (typeof window !== "undefined") {
      completeFirebaseEmailLinkVerification(window.location.href)
        .then((res) => {
          if (res?.idToken) {
            setFirebaseVerifiedToken(res.idToken);
            setSignedInEmail(res.email);
            setEmail(res.email);
            setInfoMessage(`Verified ${res.email} via Firebase email link.`);
          }
        })
        .catch(() => {});
    }
    if (!auth) return;
    const unsub = auth.onAuthStateChanged((user) => {
      const userEmail = (user?.email || "").trim().toLowerCase();
      setSignedInEmail(userEmail);
      if (userEmail) {
        setEmail((prev) => (prev.trim() ? prev : userEmail));
      }
      if (user?.displayName) {
        setFullName((prev) => (prev.trim() ? prev : user.displayName || ""));
      }
    });
    return () => unsub();
  }, []);

  const isSessionEmailVerified =
    Boolean(signedInEmail) && email.trim().toLowerCase() === signedInEmail;

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any | null>(null);

  // Tracking & Consent states (for signed-in users)
  const [myRequests, setMyRequests] = useState<any[]>([]);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [myConsents, setMyConsents] = useState<any[]>([]);
  const [consentHistory, setConsentHistory] = useState<any[]>([]);
  const [consentsLoading, setConsentsLoading] = useState(false);
  const [consentsError, setConsentsError] = useState<string | null>(null);

  const requestOptions: {
    type: RequestType;
    label: string;
    description: string;
    icon: any;
  }[] = [
    {
      type: "ACCESS_DATA",
      label: "Access Personal Data",
      description: "Get a summary of personal data & third-party processors.",
      icon: FileText,
    },
    {
      type: "CORRECT_DATA",
      label: "Correction",
      description: "Rectify inaccurate personal information.",
      icon: Edit3,
    },
    {
      type: "UPDATE_DATA",
      label: "Update Information",
      description: "Update your latest mobile number or contact name.",
      icon: UserCheck,
    },
    {
      type: "ERASE_DATA",
      label: "Account & Data Deletion",
      description: "Delete/anonymize eligible records (subject to statutory tax retention).",
      icon: Trash2,
    },
    {
      type: "WITHDRAW_CONSENT",
      label: "Withdraw Consent",
      description: "Revoke optional communications or analytics processing.",
      icon: Undo2,
    },
    {
      type: "PRIVACY_GRIEVANCE",
      label: "Privacy Complaint",
      description: "Escalate a privacy issue to the Grievance Officer.",
      icon: AlertCircle,
    },
    {
      type: "OTHER_PRIVACY_REQUEST",
      label: "Other Privacy Request",
      description: "Submit another statutory DPDP Act rights inquiry.",
      icon: HelpCircle,
    },
  ];

  const loadTrackedRequests = useCallback(async () => {
    setTrackingLoading(true);
    setTrackingError(null);
    try {
      const res = await authFetch("/api/privacy/request", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setTrackingError("Sign in with your account to track your submitted privacy requests.");
        setMyRequests([]);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Unable to fetch request status");
      setMyRequests(data.requests || []);
    } catch (err: any) {
      setTrackingError(err.message || "Failed to load tracked requests.");
    } finally {
      setTrackingLoading(false);
    }
  }, []);

  const loadConsents = useCallback(async () => {
    setConsentsLoading(true);
    setConsentsError(null);
    try {
      const res = await authFetch("/api/privacy/consents", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setConsentsError("Sign in to inspect your consent history and withdraw optional consents.");
        return;
      }
      if (!res.ok) throw new Error(data.error || "Unable to load consents");
      setMyConsents(data.consents || []);
      setConsentHistory(data.history || []);
    } catch (err: any) {
      setConsentsError(err.message || "Failed to load consents.");
    } finally {
      setConsentsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "track") loadTrackedRequests();
    if (activeTab === "consents") loadConsents();
  }, [activeTab, loadTrackedRequests, loadConsents]);

  const handleRequestOtp = async () => {
    if (!email.trim() || !email.includes("@")) {
      setError("Enter a valid email address before requesting a verification code.");
      return;
    }
    setSendingOtp(true);
    setError(null);
    setInfoMessage(null);
    setFirebaseEmailLinkSent(false);
    try {
      const res = await fetch("/api/privacy/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request-verification-code", email: email.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setFirebasePhoneConfirmation(null);
        setOtpSent(true);
        return;
      }

      // Server mail provider not configured -> fall back to built-in Firebase Email Link verification
      if (res.status === 503 && typeof window !== "undefined") {
        await sendFirebaseEmailLinkVerification(email.trim(), window.location.href);
        setOtpSent(false);
        setFirebaseEmailLinkSent(true);
        setInfoMessage(
          `Verification link dispatched via Firebase to ${email.trim()}. Open your email inbox and click the link to verify immediately.`
        );
        return;
      }

      throw new Error(data.error || "Failed to dispatch verification");
    } catch (err: any) {
      setOtpSent(false);
      setOtpStatus("idle");
      setError(err.message || "Could not dispatch verification.");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleRequestFirebaseSmsOtp = async () => {
    const cleanDigits = phone.replace(/\D/g, "");
    if (cleanDigits.length < 10) {
      setError("Enter a valid 10-digit mobile number before requesting Firebase SMS OTP.");
      return;
    }
    setSendingSmsOtp(true);
    setError(null);
    setInfoMessage(null);
    try {
      const { confirmationResult, e164Phone } = await sendFirebasePhoneOtp(
        phone.trim(),
        "privacy-firebase-recaptcha"
      );
      setFirebasePhoneConfirmation(confirmationResult);
      setVerificationCode("");
      setOtpStatus("idle");
      setOtpSent(true);
      setInfoMessage(`6-digit SMS OTP dispatched via Firebase to ${e164Phone}.`);
    } catch (err: any) {
      setError(err.message || "Could not send Firebase SMS OTP.");
    } finally {
      setSendingSmsOtp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!identityAffirmed) {
      setError("Please affirm that you are the Data Principal or authorized representative.");
      return;
    }
    if (requestType === "ERASE_DATA" && !erasureUnderstood) {
      setError("Please confirm you understand the account deletion consequences and legal retention rules.");
      return;
    }
    if (!fullName.trim() || !email.trim() || !phone.trim() || !details.trim()) {
      setError("Please fill in all required fields.");
      return;
    }

    setSubmitting(true);
    if (otpSent && verificationCode.trim().length > 0) {
      setOtpStatus("verifying");
    }
    try {
      let tokenOverride = firebaseVerifiedToken;
      let otpCodePayload: string | undefined = verificationCode.trim() || undefined;

      // Verify Firebase 6-digit SMS OTP cleanly before submitting
      if (firebasePhoneConfirmation && verificationCode.trim().length === 6) {
        const verifiedSms = await confirmFirebasePhoneOtp(
          firebasePhoneConfirmation,
          verificationCode.trim()
        );
        tokenOverride = verifiedSms.idToken;
        setFirebaseVerifiedToken(verifiedSms.idToken);
        setFirebaseVerifiedPhone(phone.replace(/\D/g, "").slice(-10));
        otpCodePayload = undefined;
      }

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (tokenOverride) {
        headers.Authorization = `Bearer ${tokenOverride}`;
      }

      const res = await (tokenOverride
        ? fetch("/api/privacy/request", {
            method: "POST",
            headers,
            body: JSON.stringify({
              requestType,
              fullName: fullName.trim(),
              email: email.trim(),
              phone: phone.trim(),
              details: details.trim(),
              identityAffirmed,
              verificationCode: otpCodePayload,
              correctedName: correctedName.trim() || undefined,
              correctedPhone: correctedPhone.trim() || undefined,
            }),
          })
        : authFetch("/api/privacy/request", {
            method: "POST",
            headers,
            body: JSON.stringify({
              requestType,
              fullName: fullName.trim(),
              email: email.trim(),
              phone: phone.trim(),
              details: details.trim(),
              identityAffirmed,
              verificationCode: otpCodePayload,
              correctedName: correctedName.trim() || undefined,
              correctedPhone: correctedPhone.trim() || undefined,
            }),
          }));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit privacy request.");
      if (otpSent && (verificationCode.trim().length > 0 || Boolean(tokenOverride))) {
        setOtpStatus("verified");
        await new Promise((r) => setTimeout(r, 1450));
      }
      setResult(data);
    } catch (err: any) {
      if (otpSent && verificationCode.trim().length > 0) {
        setOtpStatus("error");
      }
      setError(err.message || "An unexpected error occurred.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawConsent = async (purpose: string) => {
    try {
      const res = await authFetch("/api/privacy/consents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "withdraw", purpose }),
      });
      if (res.ok) await loadConsents();
    } catch {}
  };

  return (
    <div className="min-h-screen bg-[#FAF9F3] text-[#1B1C19] dark:bg-[#10251D] dark:text-[#FFFFFF] font-sans transition-colors duration-200 selection:bg-[#046A38] selection:text-white">
      <Navbar />

      <main className="pt-28 sm:pt-32 pb-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="border-b border-[#D8DED8] dark:border-[#D8DED8]/20 pb-6 space-y-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#046A38]/10 text-[#046A38] dark:bg-[#9EF6B6]/15 dark:text-[#9EF6B6] text-xs font-mono font-bold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              <span>VISRO SLOT • PRIVACY RIGHTS REQUEST CENTRE</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-black uppercase text-[#10251D] dark:text-white">
              Privacy Rights &amp; Consent Management
            </h1>
            <p className="text-sm text-[#404944] dark:text-[#D8DED8] leading-relaxed">
              Submit requests under the DPDP Act, 2023, track live review statuses, or withdraw optional consent anytime.
            </p>

            {/* Portal Sub-Tabs */}
            <div className="flex flex-wrap gap-2 pt-2">
              {(
                [
                  { id: "submit", label: "Submit Request" },
                  { id: "track", label: "Track My Requests" },
                  { id: "consents", label: "Consent History & Withdrawal" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? "bg-[#046A38] text-white"
                      : "bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 text-[#404944] dark:text-[#D8DED8]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {activeTab === "submit" && (
            <>
              {result ? (
                <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#043D2E] border-2 border-[#046A38] shadow-lg space-y-5">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-[#046A38] text-white flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="font-display text-xl font-bold text-[#10251D] dark:text-white">
                        Privacy Request Registered
                      </h2>
                      <p className="text-xs font-mono text-[#046A38] dark:text-[#9EF6B6] font-bold">
                        Request ID: {result.requestId} • Status: {formatRequestStatusLabel(result.status)}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-[#404944] dark:text-[#D8DED8] leading-relaxed">
                    {result.message}
                  </p>

                  {result.executionResult && requestType === "ACCESS_DATA" && (
                    <div className="p-4 rounded-xl bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-semibold">
                        Your verified data export summary is ready for download.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const blob = new Blob([JSON.stringify(result.executionResult, null, 2)], {
                            type: "application/json",
                          });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = `visroslot-personal-data-${result.requestId}.json`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#046A38] text-white text-xs font-bold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Export JSON</span>
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setResult(null);
                        setDetails("");
                        setIdentityAffirmed(false);
                        setErasureUnderstood(false);
                      }}
                      className="px-4 py-2 rounded-xl bg-[#046A38] text-white text-xs font-bold cursor-pointer"
                    >
                      Submit Another Request
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("track")}
                      className="px-4 py-2 rounded-xl border border-[#D8DED8] dark:border-[#D8DED8]/20 text-xs font-bold cursor-pointer"
                    >
                      View Request Tracking
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 shadow-sm space-y-6"
                >
                  <div>
                    <label className="block text-xs font-mono font-bold uppercase text-[#404944] dark:text-[#D8DED8] mb-3">
                      1. Select Privacy Request Category
                    </label>
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {requestOptions.map((opt) => {
                        const Icon = opt.icon;
                        const active = requestType === opt.type;
                        return (
                          <button
                            key={opt.type}
                            type="button"
                            onClick={() => setRequestType(opt.type)}
                            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                              active
                                ? "bg-[#046A38]/10 border-[#046A38] text-[#10251D] dark:text-white"
                                : "bg-[#FAF9F3] dark:bg-[#10251D] border-[#D8DED8] dark:border-[#D8DED8]/20 text-[#404944] dark:text-[#D8DED8]"
                            }`}
                          >
                            <div className="flex items-center gap-2 font-bold text-xs">
                              <Icon className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6] shrink-0" />
                              <span>{opt.label}</span>
                            </div>
                            <p className="text-[11px] opacity-80 mt-1">{opt.description}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {requestType === "ERASE_DATA" && (
                    <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-2 text-xs text-rose-900 dark:text-rose-200">
                      <p className="font-bold">Before Confirming Account / Data Deletion:</p>
                      <ul className="list-disc pl-5 space-y-1">
                        <li>Your profile identifiers, contact info, notes, and AI preferences will be anonymized.</li>
                        <li>For business owners, public booking links pause immediately upon erasure.</li>
                        <li>
                          Statutory tax/accounting records (Razorpay invoices, payment ledgers, GST/Income Tax logs) and security audit trails are legally retained as exempt records under DPDP Section 8(7).
                        </li>
                      </ul>
                      <label className="flex items-start gap-2 pt-1 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={erasureUnderstood}
                          onChange={(e) => setErasureUnderstood(e.target.checked)}
                          className="mt-0.5 accent-rose-600"
                        />
                        <span>I understand these consequences and statutory retention requirements.</span>
                      </label>
                    </div>
                  )}

                  {(requestType === "CORRECT_DATA" || requestType === "UPDATE_DATA") && (
                    <div className="grid sm:grid-cols-2 gap-3 p-4 rounded-xl bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20">
                      <div>
                        <label className="block text-[11px] font-semibold mb-1">
                          Updated Full Name
                        </label>
                        <input
                          type="text"
                          value={correctedName}
                          onChange={(e) => setCorrectedName(e.target.value)}
                          placeholder="Corrected name"
                          className="w-full px-3 py-2 text-xs rounded-lg border border-[#D8DED8] dark:border-[#D8DED8]/20 bg-white dark:bg-[#043D2E]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold mb-1">
                          Updated Mobile Number
                        </label>
                        <input
                          type="tel"
                          value={correctedPhone}
                          onChange={(e) => setCorrectedPhone(e.target.value)}
                          placeholder="10-digit mobile number"
                          className="w-full px-3 py-2 text-xs rounded-lg border border-[#D8DED8] dark:border-[#D8DED8]/20 bg-white dark:bg-[#043D2E]"
                        />
                      </div>
                    </div>
                  )}

                  {error && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  {infoMessage && (
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-[#046A38] dark:text-[#9EF6B6] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{infoMessage}</span>
                    </div>
                  )}

                  <div id="privacy-firebase-recaptcha" className="hidden" />

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Full Name *</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your registered name"
                        className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#D8DED8] dark:border-[#D8DED8]/20 bg-[#FAF9F3] dark:bg-[#10251D]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Registered Email *</label>
                      <div className="flex gap-2">
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="flex-1 px-3.5 py-2.5 text-xs rounded-xl border border-[#D8DED8] dark:border-[#D8DED8]/20 bg-[#FAF9F3] dark:bg-[#10251D]"
                        />
                        {isSessionEmailVerified ? (
                          <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[#046A38] dark:text-[#9EF6B6] text-[11px] font-bold shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Signed In Verified</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={sendingOtp}
                            onClick={handleRequestOtp}
                            className="px-3 py-2 rounded-xl border border-[#046A38] text-[#046A38] dark:text-[#9EF6B6] text-[11px] font-bold shrink-0 cursor-pointer"
                          >
                            {sendingOtp ? "..." : otpSent ? "Resend OTP" : "Verify Email"}
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Mobile Number *</label>
                      <div className="flex gap-2">
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className="flex-1 px-3.5 py-2.5 text-xs rounded-xl border border-[#D8DED8] dark:border-[#D8DED8]/20 bg-[#FAF9F3] dark:bg-[#10251D]"
                        />
                        {firebaseVerifiedPhone &&
                        phone.replace(/\D/g, "").slice(-10) === firebaseVerifiedPhone ? (
                          <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[#046A38] dark:text-[#9EF6B6] text-[11px] font-bold shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>SMS Verified</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={sendingSmsOtp}
                            onClick={handleRequestFirebaseSmsOtp}
                            className="px-3 py-2 rounded-xl border border-[#046A38] text-[#046A38] dark:text-[#9EF6B6] text-[11px] font-bold shrink-0 cursor-pointer"
                          >
                            {sendingSmsOtp
                              ? "..."
                              : firebasePhoneConfirmation
                                ? "Resend SMS"
                                : "SMS OTP"}
                          </button>
                        )}
                      </div>
                    </div>
                    {otpSent && !(isSessionEmailVerified && !firebasePhoneConfirmation) && (
                      <div className="sm:col-span-2">
                        <AnimatedOtpVerification
                          length={6}
                          value={verificationCode}
                          onChange={(code) => {
                            setVerificationCode(code);
                            if (otpStatus === "error") setOtpStatus("idle");
                          }}
                          status={otpStatus}
                          title={firebasePhoneConfirmation ? "Check your phone" : "Check your email"}
                          subtitle={
                            firebasePhoneConfirmation
                              ? `Enter the 6-digit Firebase SMS code sent to ${phone}.`
                              : `Enter the 6-digit verification code sent to ${email || "your email"}.`
                          }
                          verifiedTitle="All set"
                          verifiedSubtitle="Your identity is verified."
                          verifiedBadgeText="Confirmed and locked"
                          onResend={
                            firebasePhoneConfirmation ? handleRequestFirebaseSmsOtp : handleRequestOtp
                          }
                          resending={firebasePhoneConfirmation ? sendingSmsOtp : sendingOtp}
                          disabled={submitting}
                          compact
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">Request Details *</label>
                    <textarea
                      required
                      rows={3}
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      placeholder="Describe the data, booking reference, correction, or privacy grievance clearly..."
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#D8DED8] dark:border-[#D8DED8]/20 bg-[#FAF9F3] dark:bg-[#10251D]"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={identityAffirmed}
                      onChange={(e) => setIdentityAffirmed(e.target.checked)}
                      className="mt-0.5 accent-[#046A38]"
                    />
                    <span>
                      I affirm that I am the Data Principal (or lawfully authorized representative) submitting this request truthfully.
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#D8DED8] dark:border-[#D8DED8]/20">
                    <div className="text-[11px] text-[#707974] dark:text-[#A7B9AA] flex flex-wrap gap-3">
                      <Link href="/privacy-policy" className="underline">Privacy Policy</Link>
                      <Link href="/data-deletion" className="underline">Data Deletion Info</Link>
                      <Link href="/grievance-redressal" className="underline">Grievance Redressal</Link>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-6 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white text-xs font-bold disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
                    >
                      {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Submit Privacy Request</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          {activeTab === "track" && (
            <div className="p-6 rounded-2xl bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#10251D] dark:text-white flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-[#046A38] dark:text-[#9EF6B6]" />
                <span>Your Submitted Privacy Requests</span>
              </h2>
              {trackingLoading ? (
                <div className="py-8 text-center text-xs text-slate-400">Loading requests...</div>
              ) : trackingError ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 space-y-2">
                  <p>{trackingError}</p>
                  <Link href="/login?next=/privacy-requests" className="inline-block font-bold underline">
                    Sign in to track requests →
                  </Link>
                </div>
              ) : myRequests.length === 0 ? (
                <p className="text-xs text-slate-500">No privacy requests found for your account yet.</p>
              ) : (
                <div className="space-y-3">
                  {myRequests.map((req) => (
                    <div
                      key={req.requestId}
                      className="p-4 rounded-xl bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#046A38] dark:text-[#9EF6B6]">
                          {req.requestId}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 font-bold text-[11px]">
                          {formatRequestStatusLabel(req.status)}
                        </span>
                      </div>
                      <div className="font-semibold">
                        Category: {String(req.requestType || "").replace(/_/g, " ")}
                      </div>
                      <p className="text-[#404944] dark:text-[#D8DED8]">{req.details}</p>
                      {req.resolution_notes && (
                        <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200">
                          <strong>Resolution Note:</strong> {req.resolution_notes}
                        </div>
                      )}
                      <div className="text-[11px] font-mono text-slate-400">
                        Submitted: {new Date(req.created_at).toLocaleString("en-IN")}
                        {req.completed_at && ` • Completed: ${new Date(req.completed_at).toLocaleString("en-IN")}`}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "consents" && (
            <div className="p-6 rounded-2xl bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#10251D] dark:text-white">
                Active Consents &amp; Withdrawal Audit Log
              </h2>
              {consentsLoading ? (
                <div className="py-8 text-center text-xs text-slate-400">Loading consents...</div>
              ) : consentsError ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 space-y-2">
                  <p>{consentsError}</p>
                  <Link href="/login?next=/privacy-requests" className="inline-block font-bold underline">
                    Sign in to manage consents →
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleWithdrawConsent("ALL_OPTIONAL")}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Withdraw All Optional Consents
                    </button>
                  </div>

                  {myConsents.length === 0 ? (
                    <p className="text-xs text-slate-500">No recorded consents found for your account.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {myConsents.map((c) => (
                        <div
                          key={c.id}
                          className="p-3.5 rounded-xl bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <div className="font-bold">
                              {c.purpose} ({c.status || (c.granted ? "ACTIVE" : "WITHDRAWN")})
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              Policy: {c.policy_version || "v2.0"} • Source: {c.source} •{" "}
                              {new Date(c.created_at).toLocaleString("en-IN")}
                            </div>
                          </div>
                          {c.granted && String(c.purpose || "").startsWith("OPTIONAL_") && (
                            <button
                              type="button"
                              onClick={() => handleWithdrawConsent(c.purpose)}
                              className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-300 text-[11px] font-bold cursor-pointer"
                            >
                              Withdraw
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {consentHistory.length > 0 && (
                    <div className="pt-3 border-t border-[#D8DED8] dark:border-[#D8DED8]/20 space-y-2">
                      <div className="text-[11px] font-mono font-bold uppercase text-slate-400">
                        Immutable Consent Audit History
                      </div>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto text-[11px]">
                        {consentHistory.map((h) => (
                          <div
                            key={h.id}
                            className="p-2 rounded-lg bg-[#FAF9F3] dark:bg-[#10251D] flex justify-between gap-2"
                          >
                            <span>
                              <strong>{h.purpose}</strong> — {h.action} ({h.method || h.source})
                            </span>
                            <span className="font-mono text-slate-400">
                              {new Date(h.created_at).toLocaleString("en-IN")}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
