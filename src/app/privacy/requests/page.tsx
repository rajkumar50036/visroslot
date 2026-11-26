"use client";

import React, { useState } from "react";
import Link from "next/link";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { VisroContactPhone } from "@/components/brand/VisroSlotLogo";
import {
  ShieldCheck,
  UserCheck,
  FileText,
  Trash2,
  Edit3,
  Undo2,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowRight,
  Phone,
  Mail,
} from "lucide-react";

type RequestType =
  | "ACCESS_DATA"
  | "CORRECT_DATA"
  | "ERASE_DATA"
  | "WITHDRAW_CONSENT"
  | "PRIVACY_GRIEVANCE";

export default function PrivacyRequestsPage() {
  const [requestType, setRequestType] = useState<RequestType>("ACCESS_DATA");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [details, setDetails] = useState("");
  const [identityAffirmed, setIdentityAffirmed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any | null>(null);

  const requestOptions: {
    type: RequestType;
    label: string;
    section: string;
    description: string;
    icon: any;
  }[] = [
    {
      type: "ACCESS_DATA",
      label: "Access My Data",
      section: "DPDP Section 11",
      description: "Request a summary of your processed personal data and third-party processors.",
      icon: FileText,
    },
    {
      type: "CORRECT_DATA",
      label: "Correction / Update",
      section: "DPDP Section 12",
      description: "Rectify inaccurate or out-of-date personal contact details or appointment records.",
      icon: Edit3,
    },
    {
      type: "ERASE_DATA",
      label: "Erasure / Account Deletion",
      section: "DPDP Section 12",
      description: "Request deletion or anonymization of your profile, booking records, or tenant account.",
      icon: Trash2,
    },
    {
      type: "WITHDRAW_CONSENT",
      label: "Withdraw Consent",
      section: "DPDP Section 6(4)",
      description: "Revoke optional promotional communications or non-essential data processing.",
      icon: Undo2,
    },
    {
      type: "PRIVACY_GRIEVANCE",
      label: "Lodge a Grievance",
      section: "DPDP Section 13",
      description: "Report a privacy issue or dispute directly to the Grievance Redressal Officer.",
      icon: AlertCircle,
    },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!identityAffirmed) {
      setError("Please affirm that you are the Data Principal or authorized representative.");
      return;
    }

    if (!fullName.trim() || !email.trim() || !phone.trim() || !details.trim()) {
      setError("Please fill in all required fields.");
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch("/api/privacy/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestType,
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          details: details.trim(),
          identityAffirmed,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to submit privacy request.");
      }

      setResult(data);
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F3] text-[#1B1C19] dark:bg-[#10251D] dark:text-[#FFFFFF] font-sans transition-colors duration-200 selection:bg-[#046A38] selection:text-white">
      <Navbar />

      <main className="pt-32 pb-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {/* Header */}
          <div className="border-b border-[#D8DED8] dark:border-[#D8DED8]/20 pb-8 space-y-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#046A38]/10 text-[#046A38] dark:bg-[#9EF6B6]/15 dark:text-[#9EF6B6] text-xs font-mono font-bold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              <span>DPDP ACT 2023 • STATUTORY RIGHTS PORTAL</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl md:text-5xl font-black uppercase text-[#10251D] dark:text-[#FFFFFF]">
              DATA PRINCIPAL RIGHTS
            </h1>
            <p className="text-sm text-[#404944] dark:text-[#D8DED8] leading-relaxed">
              Under India&apos;s Digital Personal Data Protection Act, 2023, you have the right to access, correct, erase your personal data, withdraw consent, or file a grievance. Submit your request below for formal resolution by our Data Protection Officer.
            </p>
          </div>

          {result ? (
            /* Success Resolution Confirmation Screen */
            <div className="p-6 sm:p-8 rounded-2xl bg-[#FFFFFF] dark:bg-[#043D2E] border-2 border-[#046A38] shadow-lg space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-[#046A38] text-white flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#10251D] dark:text-white">
                    Request Formally Registered
                  </h2>
                  <p className="text-xs font-mono text-[#046A38] dark:text-[#9EF6B6] mt-0.5 font-bold">
                    Reference ID: {result.requestId}
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 text-xs sm:text-sm text-[#404944] dark:text-[#D8DED8] leading-relaxed space-y-2">
                <p>
                  {result.message}
                </p>
                <div className="pt-2 border-t border-[#D8DED8] dark:border-[#D8DED8]/20 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[#707974] dark:text-[#A7B9AA]">Officer:</span>{" "}
                    <strong>{result.acknowledgment?.officer}</strong>
                  </div>
                  <div>
                    <span className="text-[#707974] dark:text-[#A7B9AA]">Email:</span>{" "}
                    <span className="font-mono">{result.acknowledgment?.email}</span>
                  </div>
                  <div>
                    <span className="text-[#707974] dark:text-[#A7B9AA]">Helpline:</span>{" "}
                    <span className="font-mono">{result.acknowledgment?.phone}</span>
                  </div>
                  <div>
                    <span className="text-[#707974] dark:text-[#A7B9AA]">Statutory Timelines:</span>{" "}
                    <strong>{result.acknowledgment?.statutoryTimelines}</strong>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setDetails("");
                    setIdentityAffirmed(false);
                  }}
                  className="px-5 py-2.5 rounded-lg bg-[#046A38] hover:bg-[#03522b] text-white text-xs font-bold transition-all"
                >
                  Submit Another Request
                </button>
                <Link
                  href="/privacy"
                  className="px-5 py-2.5 rounded-lg border border-[#D8DED8] dark:border-[#D8DED8]/30 text-xs font-semibold hover:bg-[#FAF9F3] dark:hover:bg-[#10251D] transition-all"
                >
                  Read Full Privacy Notice
                </Link>
              </div>
            </div>
          ) : (
            /* Interactive Request Submission Form */
            <form onSubmit={handleSubmit} className="space-y-8">
              {/* Step 1: Select Request Category */}
              <div className="space-y-3">
                <label className="block text-xs font-mono font-bold uppercase tracking-wider text-[#707974] dark:text-[#A7B9AA]">
                  1. Select Nature of Request (DPDP Act 2023)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {requestOptions.map((opt) => {
                    const Icon = opt.icon;
                    const isSelected = requestType === opt.type;
                    return (
                      <div
                        key={opt.type}
                        onClick={() => setRequestType(opt.type)}
                        className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? "bg-[#046A38]/10 border-2 border-[#046A38] dark:border-[#9EF6B6] shadow-xs"
                            : "bg-[#FFFFFF] dark:bg-[#043D2E] border-[#D8DED8] dark:border-[#D8DED8]/20 hover:border-[#046A38]/50"
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                                isSelected
                                  ? "bg-[#046A38] text-white"
                                  : "bg-[#FAF9F3] dark:bg-[#10251D] text-[#707974] dark:text-[#A7B9AA]"
                              }`}
                            >
                              {opt.section}
                            </span>
                            <Icon
                              className={`w-4 h-4 ${
                                isSelected
                                  ? "text-[#046A38] dark:text-[#9EF6B6]"
                                  : "text-[#707974] dark:text-[#A7B9AA]"
                              }`}
                            />
                          </div>
                          <h3 className="font-display font-bold text-sm text-[#10251D] dark:text-white">
                            {opt.label}
                          </h3>
                          <p className="text-xs text-[#707974] dark:text-[#A7B9AA] leading-relaxed">
                            {opt.description}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Contact & Verification Details */}
              <div className="p-6 rounded-2xl bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 shadow-xs space-y-4">
                <div className="pb-3 border-b border-[#D8DED8] dark:border-[#D8DED8]/20">
                  <h3 className="font-display text-base font-bold text-[#10251D] dark:text-white">
                    2. Data Principal Identification Details
                  </h3>
                  <p className="text-xs text-[#707974] dark:text-[#A7B9AA] mt-0.5">
                    We will send formal statutory acknowledgments and request updates to this contact.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#10251D] dark:text-white mb-1">
                      Full Legal Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Priya Sharma"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 rounded-lg text-[#10251D] dark:text-white focus:outline-none focus:border-[#046A38]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#10251D] dark:text-white mb-1">
                      Registered Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="e.g. priya@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 rounded-lg text-[#10251D] dark:text-white focus:outline-none focus:border-[#046A38]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#10251D] dark:text-white mb-1">
                      Registered Phone Number *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="e.g. +91 98765 43210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 rounded-lg text-[#10251D] dark:text-white focus:outline-none focus:border-[#046A38]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#10251D] dark:text-white mb-1">
                    Details of Your Request *
                  </label>
                  <textarea
                    rows={4}
                    required
                    placeholder="Describe your request specifically. E.g. 'I wish to access my appointment history with Salon X' or 'Please erase my customer account and delete all associated phone numbers.'"
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 rounded-lg text-[#10251D] dark:text-white focus:outline-none focus:border-[#046A38]"
                  />
                </div>

                {/* Non-preselected Identity Affirmation */}
                <div className="pt-2">
                  <label className="flex items-start gap-3 cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={identityAffirmed}
                      onChange={(e) => setIdentityAffirmed(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#D8DED8] text-[#046A38] focus:ring-[#046A38] cursor-pointer"
                    />
                    <span className="text-xs text-[#404944] dark:text-[#D8DED8] leading-relaxed">
                      I affirm that I am the Data Principal or a legally authorized representative acting on their behalf, and that the information provided is accurate and true pursuant to Section 15 of the DPDP Act 2023.
                    </span>
                  </label>
                </div>
              </div>

              {error && (
                <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Submit CTA */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
                <div className="text-xs text-[#707974] dark:text-[#A7B9AA]">
                  Formal response within 48h acknowledgment • 30-day resolution SLA.
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto px-8 py-3.5 rounded-lg bg-[#046A38] hover:bg-[#03522b] text-white text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Submitting Request...</span>
                    </>
                  ) : (
                    <>
                      <span>Submit DPDP Request</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Grievance Officer Contact Box */}
          <div className="p-5 rounded-xl bg-[#FFFFFF] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-bold text-xs uppercase tracking-wider text-[#046A38] dark:text-[#9EF6B6]">
                Designated Grievance Redressal Officer
              </div>
              <div className="text-xs text-[#10251D] dark:text-white font-semibold">
                Raj Kumar Sharma • Data Protection Officer, VISROSLOT
              </div>
              <div className="text-xs text-[#707974] dark:text-[#A7B9AA] flex flex-wrap gap-4 pt-0.5">
                <span className="flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6]" />
                  <span>privacy@visroslot.com</span>
                </span>
                <span className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6]" />
                  <span>+91 93913 54003</span>
                </span>
              </div>
            </div>
            <Link
              href="/privacy"
              className="text-xs text-[#046A38] dark:text-[#9EF6B6] font-bold hover:underline shrink-0"
            >
              View Full Notice →
            </Link>
          </div>

          <div className="pt-4 border-t border-[#D8DED8] dark:border-[#D8DED8]/20">
            <VisroContactPhone showIcon={true} />
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
