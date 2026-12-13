"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Crown, Clock, Sparkles, X, ArrowRight, AlertTriangle } from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";

type PopupMode = null | "TRIAL_RENEW" | "STARTER_300_UPGRADE";

export function PlanRenewalAndUpgradePopup() {
  const [popupMode, setPopupMode] = useState<PopupMode>(null);
  const [usageCount, setUsageCount] = useState<number>(300);

  useEffect(() => {
    let cancelled = false;

    async function inspectSubscriptionState() {
      try {
        const res = await authFetch("/api/business/context", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const json = await res.json().catch(() => null);
        if (!json?.success || cancelled) return;

        const ent = json.entitlements;
        const biz = json.business;
        const sub = json.subscription;
        const quota = json.quotaSummary;
        if (!ent || ent.isFounder || ent.isLifetimeFree) return;

        const sessionKey = biz?.id ? `visroslot_popup_dismiss_${biz.id}` : "visroslot_popup_dismiss";
        let dismissedTag = "";
        try {
          dismissedTag = window.sessionStorage.getItem(sessionKey) || "";
        } catch {}

        // 1. Starter ₹499 paid plan hit 300/300 completed bookings -> Upgrade Plan popup
        const isPaidStarter300 = Boolean(
          !ent.isTrial &&
            ent.plan === "professional" &&
            (quota?.isQuotaReached === true || biz?.booking_quota_reached === true)
        );
        if (isPaidStarter300) {
          if (dismissedTag === "STARTER_300_UPGRADE") return;
          setUsageCount(Number(quota?.currentUsage) || 300);
          setPopupMode("STARTER_300_UPGRADE");
          return;
        }

        // 2. Trial / Day 8 logic:
        //    - If AutoPay is ON during trial: DO NOT show renew popup (bank debits automatically on Day 8; backend verifies payment & unlocks plan features).
        //    - If Day 8 arrived (trial ended) and AutoPay is ON: sync-mandate verifies Razorpay deduction & unlocks plan features; only show renew popup if paused/unpaid.
        //    - If AutoPay is OFF and Day 8 arrived (trial ended / paused): SHOW Day 8 renew popup to choose Starter (₹499) vs Premium (₹999) by features.
        const isTrialContext = Boolean(ent.isTrial || biz?.is_trial === true || sub?.is_trial === true);
        if (!ent.isActive && (isTrialContext || ent.isExpired || biz?.publicBookingStatus === "PAUSED")) {
          const expIso = ent.validThrough || biz?.trial_ends_at || biz?.subscription_expires_at || sub?.trialEndAt;
          const expMs = expIso ? new Date(expIso).getTime() : NaN;
          const remainingMs = Number.isFinite(expMs) ? expMs - Date.now() : 0;
          const day8Arrived = remainingMs <= 0 || ent.isExpired || biz?.publicBookingStatus === "PAUSED";

          const mandateSt = String(sub?.mandateStatus || biz?.mandateStatus || "").toUpperCase();
          const cancelSt = String(sub?.cancellationStatus || sub?.cancellation_status || "").toUpperCase();
          const hasRzpMandate = String(sub?.razorpay_subscription_id || sub?.razorpaySubscriptionId || "").startsWith("sub_");
          const isAutoPayOn = Boolean(
            hasRzpMandate &&
              sub?.auto_debit_enabled !== false &&
              biz?.auto_debit_enabled !== false &&
              !["REVOKED_VIA_UPI_APP", "REVOKED_OR_UNPAID", "HALTED", "FAILED", "CANCELLED"].includes(mandateSt) &&
              cancelSt !== "CANCELLED" &&
              !sub?.cancel_at_cycle_end
          );

          // Trial still active (Days 1–7) OR AutoPay ON before Day 8 settlement -> no renew popup
          if (!day8Arrived) {
            return;
          }

          if (isAutoPayOn && biz?.id) {
            const syncRes = await authFetch("/api/subscription/sync-mandate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ businessId: biz.id }),
            }).catch(() => null);
            const syncJson = syncRes?.ok ? await syncRes.json().catch(() => null) : null;
            if (syncJson && !syncJson.paused && (syncJson.deducted || syncJson.status === "ACTIVE")) {
              // Payment verified via automatic bank debit -> features unlocked on backend without showing renew popup
              return;
            }
          }

          if (dismissedTag === "TRIAL_RENEW") return;
          setPopupMode("TRIAL_RENEW");
        }
      } catch {
        // Non-blocking popup check
      }
    }

    inspectSubscriptionState();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!popupMode) return null;

  const dismissPopup = () => {
    setPopupMode(null);
    try {
      window.sessionStorage.setItem("visroslot_popup_dismiss", popupMode);
    } catch {}
  };

  if (popupMode === "STARTER_300_UPGRADE") {
    return (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-[#141F1C] border-2 border-[#C6A15B] p-6 sm:p-7 space-y-5 shadow-2xl">
          <button
            type="button"
            onClick={dismissPopup}
            aria-label="Close upgrade popup"
            className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#C49A46]">
                300 / 300 Monthly Bookings Completed
              </span>
              <h3 className="font-display text-xl font-bold text-[#161B18] dark:text-white">
                Upgrade Plan to Continue
              </h3>
            </div>
          </div>

          <p className="text-sm text-[#4B5751] dark:text-[#A6B5AD] leading-relaxed">
            Your ₹499 Starter plan has reached <strong>{usageCount}/300 bookings</strong> this month and your booking link is paused. Upgrade to the <strong>₹999/month Premium Business Suite</strong> to unlock unlimited bookings, up to 10 staff members, CRM notes &amp; tags, revenue analytics, and automated reminders.
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <Link
              href="/app/subscription?plan=business"
              onClick={() => setPopupMode(null)}
              className="flex-1 py-3 px-4 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2"
            >
              <Crown className="w-4 h-4 text-[#C6A15B]" />
              <span>Upgrade to ₹999 Plan</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={dismissPopup}
              className="py-3 px-4 rounded-xl border border-[#E6EBE5] dark:border-[#243630] text-xs font-semibold text-[#4B5751] dark:text-[#A6B5AD] hover:bg-slate-50 dark:hover:bg-navy-900 cursor-pointer"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-[#141F1C] border-2 border-[#046A38] dark:border-[#C6A15B] p-6 sm:p-7 space-y-5 shadow-2xl">
        <button
          type="button"
          onClick={dismissPopup}
          aria-label="Close trial renewal popup"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#046A38]/10 text-[#046A38] dark:bg-[#C6A15B]/20 dark:text-[#C6A15B] flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#046A38] dark:text-[#C6A15B]">
              <Sparkles className="w-3 h-3" />
              Day 8 · AutoPay Off · Renew Required
            </span>
            <h3 className="font-display text-xl font-bold text-[#161B18] dark:text-white">
              Choose Your Plan to Stay Live
            </h3>
          </div>
        </div>

        <p className="text-sm text-[#4B5751] dark:text-[#A6B5AD] leading-relaxed">
          Your 7-day free trial ended and AutoPay is off, so your public booking link is paused. Choose a plan based on your required features to verify payment and unlock immediately:
        </p>

        <div className="space-y-2 text-xs">
          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
            <div className="font-bold text-[#161B18] dark:text-white">Starter (₹499/mo)</div>
            <div className="text-[#4B5751] dark:text-[#A6B5AD]">
              Up to 3 staff · 300 bookings/mo · Public link, QR, calendar &amp; directory
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#046A38]/40 dark:border-[#C6A15B]/50">
            <div className="font-bold text-[#046A38] dark:text-[#C6A15B]">Premium Business Suite (₹999/mo)</div>
            <div className="text-[#4B5751] dark:text-[#A6B5AD]">
              Up to 10 staff · Unlimited bookings · CRM notes &amp; tags, revenue/staff analytics, exports &amp; reminders
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Link
            href="/app/subscription?plan=business"
            onClick={() => setPopupMode(null)}
            className="flex-1 py-3 px-4 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2"
          >
            <Crown className="w-4 h-4 text-[#C6A15B]" />
            <span>Renew with ₹999 Premium</span>
          </Link>
          <Link
            href="/app/subscription?plan=professional"
            onClick={() => setPopupMode(null)}
            className="py-3 px-4 rounded-xl border border-[#E6EBE5] dark:border-[#243630] text-xs font-semibold text-[#161B18] dark:text-white hover:bg-slate-50 dark:hover:bg-navy-900 inline-flex items-center justify-center"
          >
            Starter ₹499
          </Link>
        </div>
      </div>
    </div>
  );
}
