"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Users,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  PauseCircle,
  PlayCircle,
  CreditCard,
  ShieldBan,
  ShieldCheck,
  CalendarPlus,
  ExternalLink,
  Crown,
  Sparkles,
  Phone,
  Mail,
  Clock,
  IndianRupee,
} from "lucide-react";

interface LatestPurchase {
  paymentId: string;
  amount: number;
  plan: string;
  cycle: string;
  status: string;
  isTrialToken: boolean;
  created_at: string | null;
}

interface AdminUserRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  accountStatus: string;
  suspended: boolean;
  plan: string;
  subscription_status: string;
  publicBookingStatus: string;
  lifetime_free: boolean;
  payment_verified: boolean;
  businessId: string | null;
  businessName: string;
  businessSlug: string | null;
  expiresAt: string | null;
  autoPay: boolean;
  purchaseCount: number;
  totalSpentInr: number;
  latestPurchase: LatestPurchase | null;
  created_at: string | null;
  lastLogin: string | null;
}

interface PlanPurchaseRecord {
  id: string;
  payment_id: string;
  order_id: string;
  subscription_id: string;
  business_id: string;
  business_name: string;
  business_slug: string | null;
  customer_email: string;
  owner_phone: string;
  amount: number;
  status: string;
  plan: string;
  billing_cycle: string;
  is_trial_authorization: boolean;
  created_at: string | null;
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function SuperAdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [planPurchases, setPlanPurchases] = useState<PlanPurchaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState<
    "all" | "purchasers" | "trials" | "restricted"
  >("all");
  const [activeView, setActiveView] = useState<"users" | "purchases">("users");
  const [actingKey, setActingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/super-admin/data?range=all", {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = await res.json();
      setUsers(Array.isArray(json.users) ? json.users : []);
      setPlanPurchases(
        Array.isArray(json.planPurchases) ? json.planPurchases : []
      );
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load admin data",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const runAction = async (
    key: string,
    action: string,
    targetId: string,
    data?: Record<string, unknown>,
    successMsg?: string
  ) => {
    setActingKey(key);
    setFeedback(null);
    try {
      const res = await fetch("/api/super-admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, targetId, data }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Action failed");
      }
      setFeedback({
        type: "success",
        text: successMsg || `Updated (${action.toLowerCase().replace(/_/g, " ")})`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to execute action",
      });
    } finally {
      setActingKey(null);
    }
  };

  const summary = useMemo(() => {
    const total = users.length;
    const purchasers = users.filter((u) => u.totalSpentInr > 0).length;
    const suspended = users.filter((u) => u.suspended).length;
    const pausedLinks = users.filter(
      (u) => u.publicBookingStatus === "paused"
    ).length;
    const paidOrders = planPurchases.filter(
      (p) => !p.is_trial_authorization && p.amount > 2
    ).length;
    const mandateChecks = planPurchases.filter(
      (p) => p.is_trial_authorization || p.amount <= 2
    ).length;
    return {
      total,
      purchasers,
      suspended,
      pausedLinks,
      paidOrders,
      mandateChecks,
    };
  }, [users, planPurchases]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (filterTab === "purchasers" && u.totalSpentInr <= 0 && !u.payment_verified) {
        return false;
      }
      if (
        filterTab === "trials" &&
        u.subscription_status !== "trialing" &&
        u.plan !== "trial"
      ) {
        return false;
      }
      if (
        filterTab === "restricted" &&
        !u.suspended &&
        u.publicBookingStatus !== "paused"
      ) {
        return false;
      }
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        u.businessName.toLowerCase().includes(q) ||
        (u.businessSlug || "").toLowerCase().includes(q) ||
        u.plan.toLowerCase().includes(q)
      );
    });
  }, [users, search, filterTab]);

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return planPurchases.filter((p) => {
      if (!q) return true;
      return (
        p.business_name.toLowerCase().includes(q) ||
        p.customer_email.toLowerCase().includes(q) ||
        p.owner_phone.toLowerCase().includes(q) ||
        p.plan.toLowerCase().includes(q) ||
        p.payment_id.toLowerCase().includes(q)
      );
    });
  }, [planPurchases, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Users className="w-6 h-6 text-[#C49A46]" />
            <span>Users, Plan Purchases & Controls</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Inspect every registered owner, see how and when they purchased plans, and directly control user access, plans, expiry, and booking links.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-white dark:bg-[#101A2B] border border-slate-200 dark:border-navy-800 rounded-xl p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveView("users")}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                activeView === "users"
                  ? "bg-navy-900 text-white"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              Users ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveView("purchases")}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                activeView === "purchases"
                  ? "bg-navy-900 text-white"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              Plan Purchases ({planPurchases.length})
            </button>
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#101A2B] border border-slate-200 dark:border-navy-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-navy-900"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
              : "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0 text-red-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">
            Total Users
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {loading ? "..." : summary.total}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">
            Paid Plan Users
          </div>
          <div className="font-display text-2xl font-bold text-emerald-600 mt-1">
            {loading ? "..." : summary.purchasers}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">
            Plan Checkouts
          </div>
          <div className="font-display text-2xl font-bold text-[#046A38] mt-1">
            {loading ? "..." : summary.paidOrders}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">
            ₹2 Trial Mandates
          </div>
          <div className="font-display text-2xl font-bold text-amber-600 mt-1">
            {loading ? "..." : summary.mandateChecks}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">
            Paused Links
          </div>
          <div className="font-display text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1">
            {loading ? "..." : summary.pausedLinks}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">
            Suspended Users
          </div>
          <div className="font-display text-2xl font-bold text-red-600 mt-1">
            {loading ? "..." : summary.suspended}
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-[#101A2B] p-4 rounded-2xl border border-slate-200/80 dark:border-navy-800">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone, business slug, plan, or payment ID..."
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#C49A46]"
          />
        </div>

        {activeView === "users" && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: "all", label: "All Users" },
                { id: "purchasers", label: "Plan Purchasers" },
                { id: "trials", label: "Free Trials" },
                { id: "restricted", label: "Suspended / Paused" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`px-3 py-1.5 rounded-xl font-medium transition-colors ${
                  filterTab === tab.id
                    ? "bg-[#C49A46] text-navy-950 font-semibold"
                    : "bg-slate-100 dark:bg-navy-950 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-navy-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Users Table & Controls */}
      {activeView === "users" ? (
        <div className="bg-white dark:bg-[#101A2B] rounded-3xl border border-slate-200/80 dark:border-navy-800 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-navy-800 bg-slate-50/70 dark:bg-navy-950/60 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">User & Contact</th>
                  <th className="py-3.5 px-4">Business & Link</th>
                  <th className="py-3.5 px-4">Plan & Purchase History</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Owner Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {loading && users.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-slate-400"
                    >
                      Loading users and plan purchases...
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-slate-400"
                    >
                      No users match the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isPaused = u.publicBookingStatus === "paused";
                    return (
                      <tr
                        key={u.id}
                        className="hover:bg-slate-50/60 dark:hover:bg-navy-950/40 align-top"
                      >
                        {/* User & Contact */}
                        <td className="py-4 px-4 min-w-[210px]">
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{u.fullName}</span>
                            {u.lifetime_free && (
                              <Crown className="w-3.5 h-3.5 text-[#C49A46]" />
                            )}
                          </div>
                          <div className="mt-1 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <div className="flex items-center gap-1.5">
                              <Mail className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[180px]">
                                {u.email || "—"}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Phone className="w-3 h-3 shrink-0" />
                              <span>{u.phone || "No phone"}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>Joined {formatDate(u.created_at)}</span>
                            </div>
                          </div>
                        </td>

                        {/* Business & Link */}
                        <td className="py-4 px-4 min-w-[190px]">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {u.businessName}
                          </div>
                          {u.businessSlug ? (
                            <a
                              href={`/book/${u.businessSlug}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[#C49A46] hover:underline mt-0.5"
                            >
                              <span>/book/{u.businessSlug}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Profile not completed
                            </div>
                          )}
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                isPaused
                                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                  : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                              }`}
                            >
                              Link: {isPaused ? "Paused" : "Live"}
                            </span>
                            {u.autoPay && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-[#046A38]">
                                AutoPay ON
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Plan & Purchase History */}
                        <td className="py-4 px-4 min-w-[230px]">
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-lg bg-navy-900/5 dark:bg-white/10 font-semibold capitalize text-slate-800 dark:text-slate-100">
                              {u.plan.replace(/_/g, " ")}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Exp: {formatDate(u.expiresAt)}
                            </span>
                          </div>

                          <div className="mt-2 text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                            <div className="flex items-center gap-1 font-medium">
                              <IndianRupee className="w-3 h-3 text-emerald-600" />
                              <span>
                                ₹{u.totalSpentInr.toLocaleString("en-IN")} across{" "}
                                {u.purchaseCount} order(s)
                              </span>
                            </div>
                            {u.latestPurchase ? (
                              <div className="text-[10px] text-slate-400">
                                Last:{" "}
                                {u.latestPurchase.isTrialToken
                                  ? "₹2 Trial AutoPay Mandate"
                                  : `₹${u.latestPurchase.amount} (${u.latestPurchase.plan} ${u.latestPurchase.cycle})`}{" "}
                                on {formatDateTime(u.latestPurchase.created_at)}
                              </div>
                            ) : (
                              <div className="text-[10px] text-slate-400">
                                No checkout payment recorded yet
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Status */}
                        <td className="py-4 px-4 min-w-[130px]">
                          <div className="space-y-1.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                                u.suspended
                                  ? "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                                  : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                              }`}
                            >
                              {u.suspended ? (
                                <ShieldBan className="w-3 h-3" />
                              ) : (
                                <ShieldCheck className="w-3 h-3" />
                              )}
                              <span>
                                {u.suspended ? "Suspended" : "Active Account"}
                              </span>
                            </span>
                            <div className="text-[10px] text-slate-500 capitalize">
                              Sub: {u.subscription_status || "trialing"}
                            </div>
                          </div>
                        </td>

                        {/* Owner Controls */}
                        <td className="py-4 px-4 min-w-[270px] text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {/* Suspend / Activate User */}
                            <button
                              type="button"
                              disabled={actingKey === `${u.id}:suspend`}
                              onClick={() =>
                                runAction(
                                  `${u.id}:suspend`,
                                  u.suspended ? "ACTIVATE_USER" : "SUSPEND_USER",
                                  u.id,
                                  { businessId: u.businessId },
                                  u.suspended
                                    ? `Activated ${u.fullName}`
                                    : `Suspended ${u.fullName}`
                                )
                              }
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                u.suspended
                                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                                  : "bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/60 dark:text-red-300"
                              }`}
                            >
                              {u.suspended ? (
                                <ShieldCheck className="w-3 h-3" />
                              ) : (
                                <ShieldBan className="w-3 h-3" />
                              )}
                              <span>{u.suspended ? "Activate" : "Suspend"}</span>
                            </button>

                            {/* Pause / Unpause Booking Link */}
                            {u.businessId && (
                              <button
                                type="button"
                                disabled={actingKey === `${u.id}:link`}
                                onClick={() =>
                                  runAction(
                                    `${u.id}:link`,
                                    isPaused
                                      ? "UNPAUSE_BOOKING_LINK"
                                      : "PAUSE_BOOKING_LINK",
                                    u.businessId!,
                                    { businessId: u.businessId },
                                    isPaused
                                      ? `Resumed booking link for ${u.businessName}`
                                      : `Paused booking link for ${u.businessName}`
                                  )
                                }
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                  isPaused
                                    ? "bg-[#046A38] text-white hover:bg-[#043D2E]"
                                    : "bg-amber-50 text-amber-800 hover:bg-amber-100"
                                }`}
                              >
                                {isPaused ? (
                                  <PlayCircle className="w-3 h-3" />
                                ) : (
                                  <PauseCircle className="w-3 h-3" />
                                )}
                                <span>
                                  {isPaused ? "Resume Link" : "Pause Link"}
                                </span>
                              </button>
                            )}

                            {/* Extend 30 Days */}
                            <button
                              type="button"
                              disabled={actingKey === `${u.id}:extend`}
                              onClick={() =>
                                runAction(
                                  `${u.id}:extend`,
                                  "EXTEND_USER_DAYS",
                                  u.id,
                                  { days: 30, businessId: u.businessId },
                                  `Extended ${u.fullName}'s expiry by 30 days`
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-navy-950 dark:hover:bg-navy-800 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                            >
                              <CalendarPlus className="w-3 h-3" />
                              <span>+30d</span>
                            </button>

                            {/* Plan Switcher */}
                            <select
                              aria-label={`Change plan for ${u.fullName}`}
                              value={u.lifetime_free ? "lifetime_free" : u.plan}
                              disabled={actingKey === `${u.id}:plan`}
                              onChange={(e) => {
                                const nextPlan = e.target.value;
                                runAction(
                                  `${u.id}:plan`,
                                  "SET_USER_PLAN",
                                  u.id,
                                  {
                                    plan: nextPlan,
                                    businessId: u.businessId,
                                  },
                                  `Changed ${u.fullName} to ${nextPlan.replace(
                                    /_/g,
                                    " "
                                  )}`
                                );
                              }}
                              className="h-7 px-2 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#C49A46]"
                            >
                              <option value="trial">Trial Plan</option>
                              <option value="professional">
                                Professional (₹999)
                              </option>
                              <option value="business">
                                Business (₹1,999)
                              </option>
                              <option value="lifetime_free">
                                Lifetime Free VIP
                              </option>
                            </select>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Plan Purchases Table */
        <div className="bg-white dark:bg-[#101A2B] rounded-3xl border border-slate-200/80 dark:border-navy-800 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-navy-800 bg-slate-50/70 dark:bg-navy-950/60 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Customer</th>
                  <th className="py-3.5 px-4">Business</th>
                  <th className="py-3.5 px-4">Plan & Cycle</th>
                  <th className="py-3.5 px-4">Purchase Method</th>
                  <th className="py-3.5 px-4">Amount</th>
                  <th className="py-3.5 px-4">Payment ID</th>
                  <th className="py-3.5 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {filteredPurchases.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-10 text-center text-slate-400"
                    >
                      No plan purchases match your search.
                    </td>
                  </tr>
                ) : (
                  filteredPurchases.map((p) => (
                    <tr
                      key={p.id}
                      className="hover:bg-slate-50/60 dark:hover:bg-navy-950/40"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {p.customer_email || "—"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {p.owner_phone || "No phone"}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {p.business_name}
                        </div>
                        {p.business_slug && (
                          <div className="text-[10px] text-slate-400">
                            /book/{p.business_slug}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 capitalize">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                          {p.plan}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {p.billing_cycle}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                            p.is_trial_authorization
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                              : p.subscription_id && p.subscription_id !== "—"
                              ? "bg-emerald-100 text-[#046A38]"
                              : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {p.is_trial_authorization ? (
                            <>
                              <Sparkles className="w-3 h-3" />
                              <span>₹2 Trial AutoPay Verification</span>
                            </>
                          ) : p.subscription_id && p.subscription_id !== "—" ? (
                            <>
                              <CreditCard className="w-3 h-3" />
                              <span>AutoPay Subscription</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Direct Website Checkout</span>
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-display font-bold text-slate-900 dark:text-white">
                        ₹{p.amount.toLocaleString("en-IN")}
                        <div className="text-[10px] font-sans font-normal capitalize text-slate-500">
                          {p.status}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500">
                        {p.payment_id}
                      </td>
                      <td className="py-3.5 px-4 text-[11px] text-slate-500">
                        {formatDateTime(p.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
