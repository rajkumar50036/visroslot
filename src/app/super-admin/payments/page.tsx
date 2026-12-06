"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useState, useEffect } from "react";
import {
  CreditCard,
  Loader2,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Search,
  Crown,
  Sparkles,
  XCircle,
} from "lucide-react";

type TabKey = "payments" | "refunds" | "mandates" | "failures" | "manual";

export default function SuperAdminPaymentsPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<TabKey>("payments");
  const [searchQuery, setSearchQuery] = useState("");
  const [reconciling, setReconciling] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const loadData = async (selectedRange: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/super-admin/data?range=${encodeURIComponent(selectedRange)}`);
      const d = await res.json();
      setData(d);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(range);
  }, [range]);

  const handleReconcileRefunds = async () => {
    setReconciling(true);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/subscription/refund-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reconcilePending: true }),
      });
      const json = await res.json();
      setBannerMsg(
        `Reconciled ${json.count ?? 0} ₹2 refund record(s) directly with Razorpay Refunds API.`
      );
      await loadData(range);
    } catch {
      setBannerMsg("Could not reconcile pending refunds right now.");
    } finally {
      setReconciling(false);
    }
  };

  const handleExportExcel = () => {
    window.location.href = "/api/super-admin/export-payments";
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          <LoadingText label="Loading" />
        </span>
      </div>
    );
  }

  const metrics = data?.billingMetrics;
  const rev = metrics?.revenue || {
    grossCollections: data?.kpis?.grossCollections || 0,
    refundsTotal: data?.kpis?.refunds || 0,
    netCollections: data?.kpis?.netCollections || 0,
    successfulPaymentsCount: data?.kpis?.salesCount || 0,
    excludedVerificationTokensCount: 0,
  };
  const counts = metrics?.counts || {
    activePayingSubscriptions: 0,
    activeTrials: 0,
    activeAutoPayMandates: 0,
    cancelledSubscriptions: 0,
    haltedSubscriptions: 0,
    failedPayments: 0,
    pendingPayments: 0,
    upcomingRenewalsNext7Days: 0,
    manualAdminGrants: 0,
    tokenRefundsInitiatedOrProcessing: 0,
    tokenRefundsCompleted: 0,
    tokenRefundsFailed: 0,
  };
  const planBreakdown = metrics?.planBreakdown || {
    starterMonthly: { count: 0, revenue: 0 },
    starterYearly: { count: 0, revenue: 0 },
    premiumMonthly: { count: 0, revenue: 0 },
    premiumYearly: { count: 0, revenue: 0 },
  };
  const lists = metrics?.lists || {
    commercialPayments: data?.payments || [],
    failedPayments: [],
    pendingPayments: [],
    upcomingRenewalsNext7Days: [],
    verificationRefundRows: [],
    manualGrants: [],
  };

  const q = searchQuery.trim().toLowerCase();
  const matchSearch = (row: any) =>
    !q ||
    JSON.stringify(row).toLowerCase().includes(q);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#161B18] dark:text-white flex items-center gap-2.5">
            <CreditCard className="w-7 h-7 text-[#123C30] dark:text-[#C6A15B]" />
            <span>Revenue, AutoPay &amp; ₹2 Refund Console</span>
          </h1>
          <p className="text-sm text-[#161B18]/65 dark:text-[#FAF9F6]/65 mt-1">
            Commercial subscription revenue excludes ₹2 verification tokens. All figures reconciled with Razorpay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="px-3.5 py-2 rounded-lg bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] text-sm font-medium"
          >
            <option value="today">Today</option>
            <option value="last_7_days">Last 7 Days</option>
            <option value="last_30_days">Last 30 Days</option>
            <option value="all">All Time</option>
          </select>

          <button
            type="button"
            onClick={handleReconcileRefunds}
            disabled={reconciling}
            className="px-4 py-2 rounded-lg bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] text-sm font-medium hover:bg-[#FAF9F6] dark:hover:bg-[#192823] inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${reconciling ? "animate-spin" : ""}`} />
            <span>Reconcile ₹2 Refunds</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-4 py-2 rounded-lg bg-[#123C30] hover:bg-[#0E2F26] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Excel (.xls)</span>
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{bannerMsg}</span>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630]">
          <div className="text-xs font-medium text-[#161B18]/65 dark:text-[#FAF9F6]/65">
            Net Subscription Revenue
          </div>
          <div className="font-display text-2xl font-bold text-[#123C30] dark:text-[#C6A15B] mt-1">
            ₹{Number(rev.netCollections).toLocaleString("en-IN")}
          </div>
          <div className="text-xs text-[#161B18]/60 dark:text-[#FAF9F6]/60 mt-1">
            Gross ₹{Number(rev.grossCollections).toLocaleString("en-IN")} • {rev.excludedVerificationTokensCount} ₹2 tokens excluded
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630]">
          <div className="text-xs font-medium text-[#161B18]/65 dark:text-[#FAF9F6]/65">
            Customer Classification &amp; Active Mandates
          </div>
          <div className="font-display text-2xl font-bold text-[#161B18] dark:text-white mt-1">
            {counts.activePayingSubscriptions} Paid • {counts.activeTrials} Trials
          </div>
          <div className="text-xs text-[#161B18]/60 dark:text-[#FAF9F6]/60 mt-1">
            New: {counts.newCustomers ?? 0} • Existing: {counts.existingCustomers ?? 0} • Trial Used: {counts.trialUsedCustomers ?? 0} • {counts.activeAutoPayMandates} AutoPay active
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630]">
          <div className="text-xs font-medium text-[#161B18]/65 dark:text-[#FAF9F6]/65">
            ₹2 Verification Refunds
          </div>
          <div className="font-display text-2xl font-bold text-[#161B18] dark:text-white mt-1">
            {counts.tokenRefundsCompleted} Refund Processed
          </div>
          <div className="text-xs mt-1 flex items-center gap-2">
            <span className="text-amber-600">{counts.tokenRefundsInitiatedOrProcessing} pending refunds</span>
            <span>•</span>
            <span className={counts.tokenRefundsFailed > 0 ? "text-rose-600 font-semibold" : "text-[#161B18]/60"}>
              {counts.tokenRefundsFailed} failed
            </span>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630]">
          <div className="text-xs font-medium text-[#161B18]/65 dark:text-[#FAF9F6]/65">
            Cancellations, Failures &amp; Manual
          </div>
          <div className="font-display text-2xl font-bold text-[#161B18] dark:text-white mt-1">
            {counts.cancelledSubscriptions} Cancelled • {counts.failedPayments} Failed
          </div>
          <div className="text-xs text-[#161B18]/60 dark:text-[#FAF9F6]/60 mt-1">
            {counts.manualAdminGrants} manual / lifetime admin grant(s)
          </div>
        </div>
      </div>

      {/* Plan-wise Breakdown */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
          <div className="text-xs font-semibold text-[#161B18]/70 dark:text-[#FAF9F6]/70">
            Starter Monthly (₹499)
          </div>
          <div className="font-display text-lg font-bold mt-1">
            {planBreakdown.starterMonthly.count} sales • ₹{planBreakdown.starterMonthly.revenue.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
          <div className="text-xs font-semibold text-[#161B18]/70 dark:text-[#FAF9F6]/70">
            Starter Yearly (₹4,990)
          </div>
          <div className="font-display text-lg font-bold mt-1">
            {planBreakdown.starterYearly.count} sales • ₹{planBreakdown.starterYearly.revenue.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
          <div className="text-xs font-semibold text-[#161B18]/70 dark:text-[#FAF9F6]/70">
            Premium Monthly (₹999)
          </div>
          <div className="font-display text-lg font-bold mt-1">
            {planBreakdown.premiumMonthly.count} sales • ₹{planBreakdown.premiumMonthly.revenue.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
          <div className="text-xs font-semibold text-[#161B18]/70 dark:text-[#FAF9F6]/70">
            Premium Yearly (₹9,990)
          </div>
          <div className="font-display text-lg font-bold mt-1">
            {planBreakdown.premiumYearly.count} sales • ₹{planBreakdown.premiumYearly.revenue.toLocaleString("en-IN")}
          </div>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] rounded-xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-[#E6EBE5] dark:border-[#243630] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "payments", label: `Commercial Payments (${lists.commercialPayments.length})` },
                { key: "refunds", label: `₹2 Refunds (${lists.verificationRefundRows.length})` },
                { key: "mandates", label: `Subscriptions (${(data?.subscriptions || []).length})` },
                { key: "failures", label: `Failed / Pending (${lists.failedPayments.length + lists.pendingPayments.length})` },
                { key: "manual", label: `Manual Grants (${lists.manualGrants.length})` },
              ] as Array<{ key: TabKey; label: string }>
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === t.key
                    ? "bg-[#123C30] text-white"
                    : "bg-[#FAF9F6] dark:bg-[#0D1412] text-[#161B18]/75 dark:text-[#FAF9F6]/75 hover:bg-[#E6EBE5]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#161B18]/45" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter business, email, ID..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] text-sm"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {activeTab === "payments" && (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6EBE5] dark:border-[#243630] bg-[#FAF9F6] dark:bg-[#0D1412] text-xs uppercase text-[#161B18]/60 dark:text-[#FAF9F6]/60">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Business</th>
                  <th className="py-3 px-4">Plan &amp; Cycle</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Payment ID</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE5] dark:divide-[#243630]">
                {lists.commercialPayments.filter(matchSearch).map((p: any) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4">{new Date(p.created_at).toLocaleDateString("en-IN")}</td>
                    <td className="py-3 px-4 font-medium">{p.business_name || p.business_id || "—"}</td>
                    <td className="py-3 px-4 capitalize">
                      {p.plan} ({p.billing_cycle})
                    </td>
                    <td className="py-3 px-4 font-semibold">₹{Number(p.amount).toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-xs text-[#161B18]/65 dark:text-[#FAF9F6]/65">{p.payment_id}</td>
                    <td className="py-3 px-4">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {p.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === "refunds" && (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6EBE5] dark:border-[#243630] bg-[#FAF9F6] dark:bg-[#0D1412] text-xs uppercase text-[#161B18]/60 dark:text-[#FAF9F6]/60">
                  <th className="py-3 px-4">Payment ID</th>
                  <th className="py-3 px-4">Refund ID</th>
                  <th className="py-3 px-4">Business ID</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE5] dark:divide-[#243630]">
                {lists.verificationRefundRows.filter(matchSearch).map((r: any) => (
                  <tr key={r.id}>
                    <td className="py-3 px-4 font-medium">{r.payment_id}</td>
                    <td className="py-3 px-4 text-xs">{r.refund_id || "Pending"}</td>
                    <td className="py-3 px-4 text-xs">{r.business_id || "—"}</td>
                    <td className="py-3 px-4 font-semibold">₹{r.amount || 2}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          r.status_code === "REFUND_COMPLETED"
                            ? "bg-emerald-100 text-emerald-800"
                            : r.status_code === "REFUND_FAILED"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {r.status_label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {r.updated_at ? new Date(r.updated_at).toLocaleString("en-IN") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === "mandates" && (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6EBE5] dark:border-[#243630] bg-[#FAF9F6] dark:bg-[#0D1412] text-xs uppercase text-[#161B18]/60 dark:text-[#FAF9F6]/60">
                  <th className="py-3 px-4">Business ID</th>
                  <th className="py-3 px-4">Plan &amp; Cycle</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Mandate</th>
                  <th className="py-3 px-4">Next Renewal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE5] dark:divide-[#243630]">
                {(data?.subscriptions || []).filter(matchSearch).map((s: any) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 font-medium">{s.business_name || s.business_id || s.id}</td>
                    <td className="py-3 px-4 capitalize">
                      {s.plan_id} ({s.billing_cycle})
                    </td>
                    <td className="py-3 px-4">{s.subscriptionStatus || s.status}</td>
                    <td className="py-3 px-4">{s.mandateStatus || "—"}</td>
                    <td className="py-3 px-4 text-xs">
                      {s.nextRenewalAt ? new Date(s.nextRenewalAt).toLocaleDateString("en-IN") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === "failures" && (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6EBE5] dark:border-[#243630] bg-[#FAF9F6] dark:bg-[#0D1412] text-xs uppercase text-[#161B18]/60 dark:text-[#FAF9F6]/60">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Payment ID</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE5] dark:divide-[#243630]">
                {[...lists.failedPayments, ...lists.pendingPayments]
                  .filter(matchSearch)
                  .map((p: any) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4">{new Date(p.created_at).toLocaleString("en-IN")}</td>
                      <td className="py-3 px-4 font-medium">{p.payment_id}</td>
                      <td className="py-3 px-4">₹{p.amount}</td>
                      <td className="py-3 px-4">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-100 text-rose-800">
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs">{p.error_description || "Awaiting authorization"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {activeTab === "manual" && (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6EBE5] dark:border-[#243630] bg-[#FAF9F6] dark:bg-[#0D1412] text-xs uppercase text-[#161B18]/60 dark:text-[#FAF9F6]/60">
                  <th className="py-3 px-4">Business</th>
                  <th className="py-3 px-4">Owner Email</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Grant Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE5] dark:divide-[#243630]">
                {lists.manualGrants.filter(matchSearch).map((b: any) => (
                  <tr key={b.id}>
                    <td className="py-3 px-4 font-medium">{b.name}</td>
                    <td className="py-3 px-4">{b.owner_email}</td>
                    <td className="py-3 px-4 capitalize">{b.plan}</td>
                    <td className="py-3 px-4">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#C6A15B]/20 text-[#161B18] dark:text-[#C6A15B] inline-flex items-center gap-1">
                        <Crown className="w-3.5 h-3.5" />
                        <span>Manual / Lifetime Free</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
