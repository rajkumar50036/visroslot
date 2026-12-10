"use client";

import React, { useState } from "react";
import { Star, CheckCircle2, X, Loader2 } from "lucide-react";

interface CompletedAppointmentReviewModalProps {
  businessId: string;
  businessName?: string;
  bookingReference: string;
  customerName: string;
  serviceName?: string;
  onClose?: () => void;
  onSubmitted?: () => void;
}

const RATING_OPTIONS = [
  { value: 1, emoji: "😞", label: "Very Poor" },
  { value: 2, emoji: "🙁", label: "Poor" },
  { value: 3, emoji: "😐", label: "Average" },
  { value: 4, emoji: "😊", label: "Good" },
  { value: 5, emoji: "🤩", label: "Excellent" },
];

export function CompletedAppointmentReviewModal({
  businessId,
  businessName,
  bookingReference,
  customerName,
  serviceName = "Appointment",
  onClose,
  onSubmitted,
}: CompletedAppointmentReviewModalProps) {
  const [open, setOpen] = useState(true);
  const [rating, setRating] = useState<number>(5);
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleDismiss = () => {
    setOpen(false);
    onClose?.();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/book/store-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId,
          bookingReference,
          customerName: customerName || "Verified Customer",
          serviceName,
          rating,
          feedback: feedback.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message || data?.error || "Could not submit review.");
      } else {
        setSubmitted(true);
        onSubmitted?.();
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 relative space-y-5">
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Close"
          className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {submitted ? (
          <div className="py-6 text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto animate-bounce">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-extrabold text-slate-900">Thank you for your review!</h3>
            <p className="text-xs text-slate-600">
              Your feedback helps {businessName || "this store"} improve its service.
            </p>
            <button
              type="button"
              onClick={handleDismiss}
              className="mt-2 px-6 py-2.5 rounded-xl bg-[#043D2E] text-white text-xs font-bold cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="text-center space-y-1">
              <span className="inline-block px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold uppercase tracking-wider">
                Appointment Completed
              </span>
              <h3 className="text-lg font-extrabold text-slate-900">
                How was your experience with this store?
              </h3>
              <p className="text-xs text-slate-500">
                Your feedback helps {businessName || "this business"} improve its service.
              </p>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {RATING_OPTIONS.map((opt) => {
                const active = rating === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRating(opt.value)}
                    className={`p-2.5 rounded-2xl border text-center transition-all cursor-pointer ${
                      active
                        ? "border-[#043D2E] bg-[#043D2E]/5 ring-2 ring-[#043D2E]/20 scale-105"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-2xl leading-none">{opt.emoji}</div>
                    <div className="mt-1 flex items-center justify-center gap-0.5 text-[11px] font-bold text-slate-800">
                      <span>{opt.value}</span>
                      <Star className="w-3 h-3 fill-[#C6A15B] text-[#C6A15B]" />
                    </div>
                    <div className="text-[10px] text-slate-500 truncate">{opt.label}</div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Write your feedback (optional)
              </label>
              <textarea
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Tell us about your experience..."
                className="w-full rounded-2xl border border-slate-200 p-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#043D2E]/20"
              />
            </div>

            {error && <p className="text-xs text-red-600 text-center font-medium">{error}</p>}

            <div className="space-y-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-2xl bg-[#043D2E] hover:bg-[#032e22] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Submit Review</span>
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Not Now
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
