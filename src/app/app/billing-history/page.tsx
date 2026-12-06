"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Receipt } from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";

interface BillingHistoryItem {
  id: string;
  transactionId: string;
  orderId?: string | null;
  subscriptionId?: string | null;
  date?: string | null;
  amount: number;
  currency?: string;
  status: string;
  billingPeriod?: string;
  paymentMethod?: string | null;
  recordType?: string | null;
  isTrialAuthorization?: boolean;
  plan?: string | null;
  invoiceUrl?: string;
}

function formatPaymentMode(raw?: string | null): string {
  const val = String(raw || "").trim().toLowerCase();
  if (!val) return "Not Recorded";
  if (val === "upi") return "UPI";
  if (val === "card") return "Card";
  if (val === "netbanking") return "NetBanking";
  if (val === "wallet") return "Wallet";
  if (val === "emandate") return "eMandate";
  if (val === "admin_verified") return "Admin Verified";
  if (val === "razorpay") return "Razorpay";
  return val.toUpperCase();
}

function formatPlanTitle(raw?: string | null): string {
  const val = String(raw || "").trim().toLowerCase();
  if (!val) return "Starter (₹499)";
  if (val === "business" || val.includes("999") || val.includes("premium")) {
    return "Premium Business Suite";
  }
  if (val === "professional" || val.includes("499") || val.includes("starter")) {
    return "Starter Plan";
  }
  return val.toUpperCase();
}

export default function BillingHistoryPage() {
  const [payments, setPayments] = useState<BillingHistoryItem[]>([]);
  const [activeSub, setActiveSub] = useState<any | null>(null);
  const [lastPayment, setLastPayment] = useState<BillingHistoryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadBillingHistory() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await authFetch("/api/subscription/classify", { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (!active) return;

        if (!res.ok || !data?.success) {
          throw new Error(data?.error || "Unable to load billing history.");
        }

        const rawHistory: BillingHistoryItem[] = Array.isArray(data.paymentHistory)
          ? data.paymentHistory
          : [];

        const commercialPayments = rawHistory.filter(
          (p) =>
            !p.isTrialAuthorization &&
            (Number(p.amount) >= 499 || p.recordType === "SUBSCRIPTION_PAYMENT")
        );

        setPayments(commercialPayments);
        setActiveSub(data.activeSubscription || null);
        setLastPayment(data.lastSuccessfulPayment || commercialPayments[0] || null);
      } catch (err: any) {
        if (active) {
          setErrorMsg(err?.message || "Failed to load plan billing history.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadBillingHistory();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[500px] text-navy-600">
        <LoadingText label="Loading" className="font-mono text-xs" />
      </div>
    );
  }

  const realPlanLabel = activeSub
    ? formatPlanTitle(activeSub.planId || activeSub.plan)
    : lastPayment
    ? formatPlanTitle(lastPayment.plan)
    : "No Active Plan";

  const realCycle = activeSub?.billingCycle || lastPayment?.billingPeriod || "monthly";
  const realAmount =
    Number(activeSub?.recurringAmountRupees) > 0
      ? Number(activeSub.recurringAmountRupees)
      : Number(lastPayment?.amount || 0);

  const realPaymentMode = formatPaymentMode(
    lastPayment?.paymentMethod || activeSub?.paymentMethod || null
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-navy-200 dark:border-navy-800">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-black uppercase text-navy-950 dark:text-white">
            Plan Billing History
          </h1>
          <p className="text-xs sm:text-sm text-navy-600 dark:text-navy-300 mt-1">
            Real subscription billing records, active plan details, and recorded payment mode
          </p>
        </div>

        <Link
          href="/app/subscription"
          className="px-4 py-2.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-slate-800 dark:text-slate-100 text-xs font-mono font-bold shadow-xs flex items-center gap-2 transition-all hover:bg-slate-50 dark:hover:bg-navy-800"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Plans</span>
        </Link>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Real Current Billing & Payment Mode Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 space-y-1">
          <span className="text-[10px] font-mono text-slate-400 uppercase">Current Plan</span>
          <div className="font-bold text-sm text-slate-900 dark:text-white">
            {realPlanLabel}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 uppercase">
            {activeSub?.status ? String(activeSub.status) : "Not Subscribed"}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 space-y-1">
          <span className="text-[10px] font-mono text-slate-400 uppercase">Billing &amp; Rate</span>
          <div className="font-bold text-sm text-slate-900 dark:text-white">
            {realAmount > 0 ? `₹${realAmount.toLocaleString("en-IN")} / ${realCycle}` : "₹0 (No Paid Charge)"}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {activeSub?.paidThrough
              ? `Valid until ${new Date(activeSub.paidThrough).toLocaleDateString("en-IN")}`
              : activeSub?.trialExpiryDate
              ? `Trial ends ${new Date(activeSub.trialExpiryDate).toLocaleDateString("en-IN")}`
              : "No active billing cycle"}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 space-y-1">
          <span className="text-[10px] font-mono text-slate-400 uppercase">Payment Mode</span>
          <div className="font-bold text-sm text-slate-900 dark:text-white">
            {realPaymentMode}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {lastPayment?.date
              ? `Last payment ${new Date(lastPayment.date).toLocaleDateString("en-IN")}`
              : "Recorded on payment capture"}
          </div>
        </div>
      </div>

      {/* Plan Billing History Table */}
      <div className="rounded-3xl bg-white dark:bg-navy-900 border border-navy-200 dark:border-navy-800 shadow-sm overflow-hidden">
        <div className="p-6 pb-4 border-b border-navy-100 dark:border-navy-800">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#C49A46] font-bold">
            Plan Billing History
          </span>
          <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white mt-0.5">
            Subscription Billing Invoices &amp; Receipts
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verified payment records for Starter (₹499/mo) and Premium Business Suite (₹999/mo)
          </p>
        </div>

        {payments.length === 0 ? (
          <div className="p-12 text-center text-navy-500 dark:text-slate-400 space-y-2">
            <Receipt className="w-8 h-8 text-navy-300 mx-auto mb-2" />
            <p className="text-sm font-semibold">No subscription billing payments captured yet.</p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Only verified plan charges appear here with their payment mode and downloadable invoice.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-navy-800 dark:text-slate-200">
              <thead className="bg-navy-50/70 dark:bg-navy-950/60 border-b border-navy-200 dark:border-navy-800 font-mono text-[11px] uppercase text-navy-600 dark:text-slate-400 tracking-wider">
                <tr>
                  <th className="py-3.5 px-6 font-bold">Transaction / Payment ID</th>
                  <th className="py-3.5 px-6 font-bold">Plan &amp; Cycle</th>
                  <th className="py-3.5 px-6 font-bold">Payment Mode</th>
                  <th className="py-3.5 px-6 font-bold">Amount Paid</th>
                  <th className="py-3.5 px-6 font-bold">Date &amp; Time</th>
                  <th className="py-3.5 px-6 font-bold">Status</th>
                  <th className="py-3.5 px-6 font-bold text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-100 dark:divide-navy-800">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-navy-50/50 dark:hover:bg-navy-800/40 transition-colors">
                    <td className="py-4 px-6 font-mono">
                      <div className="font-bold text-navy-950 dark:text-white">
                        {p.transactionId || p.id}
                      </div>
                      {p.orderId && (
                        <div className="text-[10px] text-navy-400">Order: {p.orderId}</div>
                      )}
                    </td>

                    <td className="py-4 px-6">
                      <div className="font-bold text-navy-950 dark:text-white">
                        {formatPlanTitle(p.plan)}
                      </div>
                      <div className="text-[11px] text-navy-500 dark:text-slate-400 font-mono uppercase">
                        {p.billingPeriod || "monthly"}
                      </div>
                    </td>

                    <td className="py-4 px-6 font-mono font-semibold text-navy-800 dark:text-slate-200">
                      {formatPaymentMode(p.paymentMethod)}
                    </td>

                    <td className="py-4 px-6 font-mono font-bold text-navy-950 dark:text-white">
                      ₹{Number(p.amount || 0).toLocaleString("en-IN")}
                    </td>

                    <td className="py-4 px-6 font-mono text-navy-600 dark:text-slate-300">
                      {p.date ? new Date(p.date).toLocaleString("en-IN") : "Recorded"}
                    </td>

                    <td className="py-4 px-6">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {p.status || "CAPTURED"}
                      </span>
                    </td>

                    <td className="py-4 px-6 text-right">
                      <a
                        href={p.invoiceUrl || `/api/subscription/invoice?paymentId=${encodeURIComponent(p.transactionId || p.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#046A38] dark:text-[#C6A15B] hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Invoice</span>
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
