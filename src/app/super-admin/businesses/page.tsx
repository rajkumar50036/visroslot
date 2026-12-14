"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useState, useEffect } from "react";
import { Building2, Search, ExternalLink, ShieldCheck, Power, RefreshCw, AlertCircle, Check, Loader2 } from "lucide-react";

export default function SuperAdminBusinessesPage() {
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const fetchBusinesses = () => {
    setLoading(true);
    fetch("/api/super-admin/data?range=all")
      .then((res) => res.json())
      .then((data) => {
        setBusinesses(data.businesses || []);
        setSuggestions(data.storeSuggestions || []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchBusinesses();
  }, []);

  const handleToggleStatus = async (businessId: string, currentStatus: string) => {
    setActionLoading(businessId);
    setMessage(null);
    try {
      const newStatus = (currentStatus || "").toLowerCase() === "active" ? "paused" : "active";
      const res = await fetch("/api/super-admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TOGGLE_BUSINESS_STATUS",
          targetId: businessId,
          newStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");
      setMessage(`Business status updated to ${newStatus}.`);
      fetchBusinesses();
    } catch (err: any) {
      alert(err.message || "Could not update business status.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleUpgradePlan = async (businessId: string, currentPlan: string) => {
    setActionLoading(businessId);
    setMessage(null);
    try {
      const newPlan = (currentPlan || "").toLowerCase() === "business" ? "professional" : "business";
      const res = await fetch("/api/super-admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UNLOCK_PLAN",
          targetId: businessId,
          data: { plan: newPlan, isUnlimited: newPlan === "business" },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");
      setMessage(
        `Business plan updated to ${
          newPlan === "business" ? "Business Suite (Unlimited Bookings)" : "Professional Plan (300 Bookings)"
        }.`
      );
      fetchBusinesses();
    } catch (err: any) {
      alert(err.message || "Could not update business plan.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleSetVerification = async (
    businessId: string,
    verificationStatus: "approved" | "rejected" | "suspended" | "pending"
  ) => {
    setActionLoading(businessId);
    setMessage(null);
    try {
      const res = await fetch("/api/super-admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SET_BUSINESS_VERIFICATION",
          targetId: businessId,
          data: { verificationStatus },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification update failed");
      setMessage(`Verification status updated to ${verificationStatus}.`);
      fetchBusinesses();
    } catch (err: any) {
      alert(err.message || "Could not update verification status.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleToggleDiscovery = async (businessId: string, currentlyApproved: boolean) => {
    setActionLoading(businessId);
    setMessage(null);
    try {
      const nextPub = currentlyApproved ? "pending" : "approved";
      const res = await fetch("/api/super-admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SET_PUBLIC_PROFILE_STATUS",
          targetId: businessId,
          data: { publicProfileStatus: nextPub, discoveryEnabled: !currentlyApproved },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Discovery update failed");
      setMessage(`Public discovery updated to ${nextPub}.`);
      fetchBusinesses();
    } catch (err: any) {
      alert(err.message || "Could not update public discovery.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleReviewSuggestion = async (
    suggestionId: string,
    status: "approved_for_outreach" | "rejected" | "duplicate"
  ) => {
    setActionLoading(suggestionId);
    setMessage(null);
    try {
      const res = await fetch("/api/super-admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REVIEW_STORE_SUGGESTION",
          targetId: suggestionId,
          data: { status },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Suggestion update failed");
      setMessage(`Store suggestion marked as ${status.replace(/_/g, " ")}.`);
      fetchBusinesses();
    } catch (err: any) {
      alert(err.message || "Could not update suggestion.");
    } finally {
      setActionLoading(null);
    }
  };

  const filtered = businesses.filter((b) => {
    const q = search.toLowerCase();
    return (
      (b.name || "").toLowerCase().includes(q) ||
      (b.slug || "").toLowerCase().includes(q) ||
      (b.owner_email || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Registered Businesses
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Complete database of tenant businesses, subscription status and staff allocation.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, slug or owner..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3.5 py-1.5 text-xs bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#C49A46] w-64"
            />
          </div>
          <button
            onClick={fetchBusinesses}
            className="p-2 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 text-slate-400 hover:text-white"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-[#C49A46]" : ""}`} />
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-500" />
          <span>{message}</span>
        </div>
      )}

      <div className="p-6 rounded-3xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800 shadow-xs">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">
            <LoadingText label="Loading" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No businesses match your criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-navy-800 text-slate-400 font-mono text-[11px] uppercase">
                  <th className="pb-3 font-semibold">Business Name</th>
                  <th className="pb-3 font-semibold">Owner ID / Email</th>
                  <th className="pb-3 font-semibold">Plan</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold">Verification / Discovery</th>
                  <th className="pb-3 font-semibold">Staff</th>
                  <th className="pb-3 font-semibold">Public Link</th>
                  <th className="pb-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {filtered.map((b) => {
                  const isActive = (b.subscription_status || "active").toLowerCase() === "active";
                  const verStatus = String(b.verification_status || "pending").toLowerCase();
                  const pubApproved =
                    String(b.public_profile_status || "pending").toLowerCase() === "approved" &&
                    b.discovery_enabled === true;
                  return (
                    <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-navy-900/50">
                      <td className="py-3 font-semibold text-slate-900 dark:text-white">
                        {b.name || "Untitled Business"}
                      </td>
                      <td className="py-3 font-mono text-slate-500 text-[11px]">
                        {b.owner_email || b.owner_id || "Unassigned"}
                      </td>
                      <td className="py-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase font-bold bg-slate-100 dark:bg-navy-900 text-slate-700 dark:text-slate-300">
                          {b.plan || "Professional"}
                        </span>
                      </td>
                      <td className="py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            isActive
                              ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                              : "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                          }`}
                        >
                          {isActive ? "Active" : "Paused"}
                        </span>
                      </td>
                      <td className="py-3 space-x-1 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                            verStatus === "approved"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : verStatus === "rejected" || verStatus === "suspended"
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : "bg-amber-50 text-amber-700 border border-amber-200"
                          }`}
                        >
                          {verStatus === "approved" ? "Verified" : verStatus}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                            pubApproved ? "bg-sky-50 text-sky-700 border border-sky-200" : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {pubApproved ? "Discover ON" : "Hidden"}
                        </span>
                      </td>
                      <td className="py-3 font-mono text-slate-600 dark:text-slate-300">
                        {b.staff_count || 1}
                      </td>
                      <td className="py-3">
                        {b.slug ? (
                          <a
                            href={`/book/${b.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#C49A46] hover:underline flex items-center gap-1 font-mono text-[11px]"
                          >
                            <span>/{b.slug}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-slate-400 font-mono text-[11px]">No slug</span>
                        )}
                      </td>
                      <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            handleSetVerification(b.id, verStatus === "approved" ? "suspended" : "approved")
                          }
                          disabled={actionLoading === b.id}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            verStatus === "approved"
                              ? "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                          }`}
                        >
                          {verStatus === "approved" ? "Suspend Badge" : "Approve Verify"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleDiscovery(b.id, pubApproved)}
                          disabled={actionLoading === b.id}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-navy-900 text-slate-700 dark:text-slate-200 hover:bg-slate-200 cursor-pointer"
                        >
                          {pubApproved ? "Hide Discover" : "Approve Discover"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpgradePlan(b.id, b.plan || "professional")}
                          disabled={actionLoading === b.id}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-[#C49A46] border border-amber-300/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-all cursor-pointer"
                          title="Toggle between Professional (300 Bookings) and Business Suite (Unlimited Bookings)"
                        >
                          {(b.plan || "").toLowerCase() === "business" ? "Downgrade Pro" : "Unlock Business"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(b.id, b.subscription_status || "active")}
                          disabled={actionLoading === b.id}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                            isActive
                              ? "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                              : "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                          }`}
                        >
                          {actionLoading === b.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : isActive ? (
                            "Pause Link"
                          ) : (
                            "Activate Link"
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Customer Store Suggestions Review */}
      <div className="bg-white dark:bg-[#0B2B22] rounded-2xl border border-slate-200 dark:border-navy-800 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-navy-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Customer Store Suggestions ({suggestions.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Submitted by customers for review. Never auto-published without owner permission and verification.
            </p>
          </div>
        </div>

        {suggestions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No customer store suggestions submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-navy-800 bg-slate-50/70 dark:bg-navy-900/50 text-[11px] font-mono uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Suggested Business</th>
                  <th className="py-3 px-4">Area &amp; Address</th>
                  <th className="py-3 px-4">Contact / Link</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Review Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800 text-xs">
                {suggestions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-navy-900/40">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{s.business_name}</div>
                      <div className="text-[11px] text-slate-500">{s.category}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{s.area}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[220px]">{s.address}</div>
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-600 dark:text-slate-300">
                      {s.contact_details && <div>{s.contact_details}</div>}
                      {s.social_or_website && (
                        <div className="truncate max-w-[180px] text-blue-600 dark:text-blue-400">
                          {s.social_or_website}
                        </div>
                      )}
                      {!s.contact_details && !s.social_or_website && <span className="text-slate-400">—</span>}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] uppercase">
                      {String(s.status || "pending_review").replace(/_/g, " ")}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        disabled={actionLoading === s.id}
                        onClick={() => handleReviewSuggestion(s.id, "approved_for_outreach")}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-[11px] font-semibold cursor-pointer"
                      >
                        Approve Outreach
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading === s.id}
                        onClick={() => handleReviewSuggestion(s.id, "duplicate")}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 text-[11px] font-semibold cursor-pointer"
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading === s.id}
                        onClick={() => handleReviewSuggestion(s.id, "rejected")}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-[11px] font-semibold cursor-pointer"
                      >
                        Reject
                      </button>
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
