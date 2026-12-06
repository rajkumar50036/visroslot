"use client";

import React, { useState, useRef } from "react";
import { Phone, Mail, CheckCircle2, ArrowRight, Instagram, Loader2 } from "lucide-react";
import { VISRO_PHONE, VISRO_PHONE_TEL, VISRO_INSTAGRAM_URL } from "@/components/brand/VisroSlotLogo";
import { useRandomExample } from "@/lib/examplePlaceholders";

function validatePhoneInput(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "Please enter your phone number.";
  const norm10 =
    digits.length === 12 && digits.startsWith("91")
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith("0")
      ? digits.slice(1)
      : digits;
  if (norm10.length === 10) {
    return /^[6-9]\d{9}$/.test(norm10)
      ? null
      : "Please enter a valid 10 or 11-digit mobile number (e.g. 09876543210).";
  }
  if (digits.length < 10 || digits.length > 15) {
    return "Please enter a valid 10 to 15 digit phone number.";
  }
  return null;
}

export default function ContactSection() {
  const randomExample = useRandomExample();
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    message: "",
  });
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedName, setSubmittedName] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const inFlightRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || inFlightRef.current) return;

    const cleanName = formData.name.trim();
    const cleanPhone = formData.phone.trim();
    const cleanEmail = formData.email.trim();
    const cleanMessage = formData.message.trim();

    if (cleanName.length < 2) {
      setErrorMessage("Please enter your name (at least 2 characters).");
      return;
    }

    const phoneErr = validatePhoneInput(cleanPhone);
    if (phoneErr) {
      setErrorMessage(phoneErr);
      return;
    }

    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage("Please enter a valid email address or leave it blank.");
      return;
    }

    if (cleanMessage.length < 5) {
      setErrorMessage("Please enter your message (at least 5 characters).");
      return;
    }

    inFlightRef.current = true;
    setLoading(true);
    setErrorMessage("");

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail || undefined,
          message: cleanMessage,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Submission failed. Please try again.");
      }

      setSubmittedName(cleanName);
      setSubmitted(true);
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          "An unexpected error occurred. Please call +91 93913 54003 or message @visroslot on Instagram."
      );
    } finally {
      setLoading(false);
      inFlightRef.current = false;
    }
  };

  return (
    <section
      id="contact"
      className="py-16 sm:py-24 bg-[#F8FAF8] dark:bg-[#10251D] text-[#202923] dark:text-[#FFFFFF] transition-colors duration-200"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-mono font-bold tracking-widest uppercase text-[#046A38] dark:text-[#9EF6B6] block">
            Get In Touch
          </span>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#202923] dark:text-[#FFFFFF] tracking-tight">
            Talk to our team
          </h2>
          <p className="text-base text-[#66736A] dark:text-[#D8DED8] leading-relaxed">
            Have questions about VISROSLOT or need help setting up your booking page? Contact us directly.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start max-w-5xl mx-auto">
          {/* Direct channels (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-6 rounded-xl bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#E8EDE9] dark:border-[#D8DED8]/20">
              <span className="text-xs font-mono font-bold text-[#046A38] dark:text-[#9EF6B6] uppercase tracking-wider block mb-1">
                Direct Phone Call
              </span>
              <h3 className="font-display text-lg font-bold text-[#202923] dark:text-[#FFFFFF]">
                Call our support team
              </h3>
              <p className="mt-1 text-xs text-[#66736A] dark:text-[#D8DED8]">
                Speak directly with our team for questions or onboarding assistance.
              </p>
              <a
                href={VISRO_PHONE_TEL}
                className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#202923] dark:text-[#FFFFFF] hover:text-[#046A38] transition-colors font-mono"
              >
                <div className="w-8 h-8 rounded-full bg-[#046A38]/10 text-[#046A38] dark:bg-[#9EF6B6]/15 dark:text-[#9EF6B6] flex items-center justify-center">
                  <Phone className="w-4 h-4" />
                </div>
                <span>{VISRO_PHONE}</span>
              </a>
            </div>

            <div className="p-6 rounded-xl bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#E8EDE9] dark:border-[#D8DED8]/20">
              <span className="text-xs font-mono font-bold text-[#046A38] dark:text-[#9EF6B6] uppercase tracking-wider block mb-1">
                Instagram Direct
              </span>
              <h3 className="font-display text-lg font-bold text-[#202923] dark:text-[#FFFFFF]">
                Message us on Instagram
              </h3>
              <p className="mt-1 text-xs text-[#66736A] dark:text-[#D8DED8]">
                Send a quick message anytime for fast answers and onboarding help.
              </p>
              <a
                href={VISRO_INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#202923] dark:text-[#FFFFFF] hover:text-[#046A38] transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-[#046A38]/10 text-[#046A38] dark:bg-[#9EF6B6]/15 dark:text-[#9EF6B6] flex items-center justify-center">
                  <Instagram className="w-4 h-4" />
                </div>
                <span>@visroslot</span>
              </a>
            </div>

            <div className="p-6 rounded-xl bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#E8EDE9] dark:border-[#D8DED8]/20">
              <span className="text-xs font-mono font-bold text-[#046A38] dark:text-[#9EF6B6] uppercase tracking-wider block mb-1">
                Official Support &amp; Privacy Email
              </span>
              <h3 className="font-display text-lg font-bold text-[#202923] dark:text-[#FFFFFF]">
                Email our support desk
              </h3>
              <p className="mt-1 text-xs text-[#66736A] dark:text-[#D8DED8]">
                Typically responds within 24 hours for onboarding, billing, or privacy questions.
              </p>
              <a
                href="mailto:privacy@visroslot.com"
                className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#202923] dark:text-[#FFFFFF] hover:text-[#046A38] transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-[#046A38]/10 text-[#046A38] dark:bg-[#9EF6B6]/15 dark:text-[#9EF6B6] flex items-center justify-center">
                  <Mail className="w-4 h-4" />
                </div>
                <span>privacy@visroslot.com</span>
              </a>
            </div>
          </div>

          {/* Form (7 cols) */}
          <div className="lg:col-span-7 p-6 sm:p-8 rounded-xl bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#E8EDE9] dark:border-[#D8DED8]/20">
            {submitted ? (
              <div className="py-12 text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-[#046A38]/10 text-[#046A38] dark:bg-[#9EF6B6]/15 dark:text-[#9EF6B6] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="font-display text-xl font-bold text-[#202923] dark:text-[#FFFFFF]">
                  Message Sent
                </h3>
                <p className="text-sm text-[#66736A] dark:text-[#D8DED8] max-w-sm mx-auto leading-relaxed">
                  Thank you for reaching out, <strong>{submittedName || formData.name}</strong>. Your message has been received and our team will contact you promptly.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setSubmittedName("");
                    setErrorMessage("");
                    setFormData({ name: "", phone: "", email: "", message: "" });
                  }}
                  className="px-5 py-2 rounded-lg text-xs font-semibold text-[#202923] dark:text-[#FFFFFF] border border-[#D5DDD7] dark:border-[#D8DED8]/20 hover:bg-[#F8FAF8] transition-colors cursor-pointer"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <h3 className="font-display text-lg font-bold text-[#202923] dark:text-[#FFFFFF] mb-2">
                  Send us a message
                </h3>

                {errorMessage && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium"
                  >
                    {errorMessage}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-mono font-bold text-[#202923] dark:text-[#FFFFFF] mb-1.5 uppercase tracking-wider">
                    Your Name
                  </label>
                  <input
                    type="text"
                    required
                    disabled={loading}
                    placeholder={`e.g. ${randomExample.name}`}
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-[#10251D] border border-[#D5DDD7] dark:border-[#D8DED8]/30 rounded-lg text-[#202923] dark:text-[#FFFFFF] placeholder-[#9BA89E] focus:outline-none focus:border-[#046A38]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono font-bold text-[#202923] dark:text-[#FFFFFF] mb-1.5 uppercase tracking-wider">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    required
                    disabled={loading}
                    placeholder={`e.g. ${randomExample.phone}`}
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-[#10251D] border border-[#D5DDD7] dark:border-[#D8DED8]/30 rounded-lg text-[#202923] dark:text-[#FFFFFF] placeholder-[#9BA89E] focus:outline-none focus:border-[#046A38]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono font-bold text-[#202923] dark:text-[#FFFFFF] mb-1.5 uppercase tracking-wider">
                    Email Address <span className="font-normal text-[#66736A] dark:text-[#D8DED8]">(Optional)</span>
                  </label>
                  <input
                    type="email"
                    disabled={loading}
                    placeholder="you@yourbusiness.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-[#10251D] border border-[#D5DDD7] dark:border-[#D8DED8]/30 rounded-lg text-[#202923] dark:text-[#FFFFFF] placeholder-[#9BA89E] focus:outline-none focus:border-[#046A38]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono font-bold text-[#202923] dark:text-[#FFFFFF] mb-1.5 uppercase tracking-wider">
                    Message
                  </label>
                  <textarea
                    required
                    disabled={loading}
                    rows={4}
                    placeholder="Tell us about your business or question..."
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-[#10251D] border border-[#D5DDD7] dark:border-[#D8DED8]/30 rounded-lg text-[#202923] dark:text-[#FFFFFF] placeholder-[#9BA89E] focus:outline-none focus:border-[#046A38]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 px-6 rounded-lg text-xs font-bold uppercase tracking-wider font-mono text-[#FFFFFF] bg-[#046A38] hover:bg-[#034D2B] transition-colors duration-150 flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending Message...</span>
                    </>
                  ) : (
                    <>
                      <span>Send Message</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
                <p className="text-[11px] text-center text-[#66736A] dark:text-[#D8DED8]">
                  We typically respond to all inquiries within 24 hours.
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
