"use client";

import React, { useState } from "react";
import { CheckCircle2, Loader2, MapPin, PlusCircle, X } from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import { DISCOVERY_CATEGORIES } from "@/lib/discovery/geo";

interface SuggestStoreModalProps {
  open: boolean;
  defaultArea?: string;
  onClose: () => void;
}

export function SuggestStoreModal({ open, defaultArea = "", onClose }: SuggestStoreModalProps) {
  const [businessName, setBusinessName] = useState("");
  const [category, setCategory] = useState("Salon & Grooming");
  const [address, setAddress] = useState("");
  const [area, setArea] = useState(defaultArea);
  const [mapLocation, setMapLocation] = useState("");
  const [contactDetails, setContactDetails] = useState("");
  const [socialOrWebsite, setSocialOrWebsite] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedOk, setSubmittedOk] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await authFetch("/api/discover/suggest-store", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName: businessName.trim(),
          category: category.trim(),
          address: address.trim(),
          area: area.trim(),
          mapLocation: mapLocation.trim() || null,
          contactDetails: contactDetails.trim() || null,
          socialOrWebsite: socialOrWebsite.trim() || null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(json?.message || "Could not submit your store suggestion.");
      } else {
        setSubmittedOk(true);
      }
    } catch {
      setErrorMsg("Network error submitting store suggestion. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="suggest-store-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-[#22322D] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-[#1D4ED8]" />
            <h3 id="suggest-store-title" className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Suggest a Store
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submittedOk ? (
          <div className="p-6 sm:p-8 text-center space-y-4">
            <CheckCircle2 className="w-10 h-10 text-[#1D4ED8] mx-auto" />
            <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Suggestion Submitted for Review
            </h4>
            <p className="text-sm text-slate-600 dark:text-[#A6B5AD] leading-relaxed">
              Thank you! Your suggestion has been sent for authorized review. Stores are only published publicly after verification and business-owner permission.
            </p>
            <button
              type="button"
              onClick={() => {
                setSubmittedOk(false);
                setBusinessName("");
                setAddress("");
                setMapLocation("");
                setContactDetails("");
                setSocialOrWebsite("");
                onClose();
              }}
              className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-3.5 max-h-[82vh] overflow-y-auto">
            <p className="text-xs text-slate-600 dark:text-[#A6B5AD]">
              Tell us about a local business you would like to book on VISROSLOT. Suggestions are reviewed before any listing goes live.
            </p>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D5DDD7] mb-1">
                Business Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Urban Glow Salon"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D5DDD7] mb-1">
                  Business Category *
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] focus:outline-none focus:border-[#1D4ED8]"
                >
                  {DISCOVERY_CATEGORIES.filter((c) => c.slug !== "all").map((cat) => (
                    <option key={cat.slug} value={cat.label}>
                      {cat.label}
                    </option>
                  ))}
                  <option value="Other Local Service">Other Local Service</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D5DDD7] mb-1">
                  Area / Locality *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g. Jubilee Hills"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D5DDD7] mb-1">
                Full Address *
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street, landmark, city"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D5DDD7] mb-1">
                  Map Link (Optional)
                </label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={mapLocation}
                    onChange={(e) => setMapLocation(e.target.value)}
                    placeholder="Google Maps URL"
                    className="w-full pl-8 pr-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D5DDD7] mb-1">
                  Contact Details (Optional)
                </label>
                <input
                  type="text"
                  value={contactDetails}
                  onChange={(e) => setContactDetails(e.target.value)}
                  placeholder="Phone or email"
                  className="w-full px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D5DDD7] mb-1">
                Website or Instagram Link (Optional)
              </label>
              <input
                type="text"
                value={socialOrWebsite}
                onChange={(e) => setSocialOrWebsite(e.target.value)}
                placeholder="https://instagram.com/..."
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#22322D] text-xs font-semibold text-slate-700 dark:text-[#D5DDD7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Submit Suggestion</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
