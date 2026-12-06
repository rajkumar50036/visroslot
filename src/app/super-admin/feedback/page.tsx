"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Download,
  MessageSquareQuote,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from "lucide-react";

interface FeedbackReport {
  id: string;
  rating: number;
  comment: string;
  page: string;
  user_id?: string | null;
  user_email?: string | null;
  business_id?: string | null;
  business_name?: string | null;
  status: "UNREAD" | "REVIEWED";
  created_at: string;
}

interface FeedbackSummary {
  totalCount: number;
  unreadCount: number;
  reviewedCount: number;
  avgRating: number;
  fiveStarCount: number;
  lowRatingCount: number;
  breakdown: Record<number, number>;
}

type FilterKey = "all" | "unread" | "reviewed" | "5" | "low";

export default function SuperAdminFeedbackPage() {
  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState<FeedbackReport[]>([]);
  const [summary, setSummary] = useState<FeedbackSummary>({
    totalCount: 0,
    unreadCount: 0,
    reviewedCount: 0,
    avgRating: 0,
    fiveStarCount: 0,
    lowRatingCount: 0,
    breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  });
  const [filter, setFilter] = useState<FilterKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadReports = async (activeFilter: FilterKey = filter) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/feedback?filter=${encodeURIComponent(activeFilter)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || json.error || "Failed to load feedback reports.");
      }
      setReports(json.reports || []);
      if (json.summary) setSummary(json.summary);
    } catch (err: any) {
      setErrorMsg(err.message || "Unable to load feedback reports.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReports(filter);
  }, [filter]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter((r) => {
      return (
        String(r.comment || "").toLowerCase().includes(q) ||
        String(r.business_name || "").toLowerCase().includes(q) ||
        String(r.user_email || "").toLowerCase().includes(q) ||
        String(r.page || "").toLowerCase().includes(q)
      );
    });
  }, [reports, searchQuery]);

  const handleToggleReviewed = async (item: FeedbackReport) => {
    setBusyId(item.id);
    try {
      const nextStatus = item.status === "REVIEWED" ? "UNREAD" : "REVIEWED";
      const res = await fetch("/api/feedback", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, status: nextStatus }),
      });
      if (res.ok) {
        await loadReports(filter);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllReviewed = async () => {
    setBusyId("all");
    try {
      const res = await fetch("/api/feedback", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllReviewed: true }),
      });
      if (res.ok) {
        await loadReports(filter);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/feedback?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await loadReports(filter);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob(
      [JSON.stringify({ exportedAt: new Date().toISOString(), summary, reports: filteredReports }, null, 2)],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `visroslot-feedback-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Feedback Reports
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Owner and dashboard HTML popup feedback reported directly to the Admin Portal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadReports(filter)}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={filteredReports.length === 0}
            className="px-3 py-2 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Report</span>
          </button>
          {summary.unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllReviewed}
              disabled={busyId === "all"}
              className="px-3.5 py-2 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark All Reviewed</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800">
          <div className="text-[11px] font-mono uppercase text-slate-400">Total Feedback</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {summary.totalCount}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800">
          <div className="text-[11px] font-mono uppercase text-slate-400">Average Rating</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums flex items-center gap-1.5">
            <span>{summary.avgRating ? `${summary.avgRating}/5` : "—"}</span>
            <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800">
          <div className="text-[11px] font-mono uppercase text-slate-400">Unread Reports</div>
          <div className="text-2xl font-bold text-[#046A38] dark:text-[#9EF6B6] mt-1 tabular-nums">
            {summary.unreadCount}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800">
          <div className="text-[11px] font-mono uppercase text-slate-400">5-Star Ratings</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {summary.fiveStarCount}
          </div>
        </div>
      </div>

      {/* Star Breakdown */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800 space-y-2.5">
        <div className="text-xs font-mono font-bold uppercase text-slate-500">
          Rating Distribution
        </div>
        <div className="space-y-2">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = summary.breakdown?.[star] || 0;
            const pct = summary.totalCount > 0 ? Math.round((count / summary.totalCount) * 100) : 0;
            return (
              <div key={star} className="flex items-center gap-3 text-xs">
                <span className="w-10 font-mono font-semibold text-slate-600 dark:text-slate-300">
                  {star} ★
                </span>
                <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-navy-900 overflow-hidden">
                  <div
                    className="h-full bg-[#046A38] dark:bg-[#C49A46] rounded-full transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-16 text-right font-mono text-slate-500 tabular-nums">
                  {count} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filters + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "unread", label: "Unread" },
              { id: "reviewed", label: "Reviewed" },
              { id: "5", label: "5 Stars" },
              { id: "low", label: "3 Stars & Below" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                filter === tab.id
                  ? "bg-[#101A2B] text-white dark:bg-[#C49A46] dark:text-[#101A2B]"
                  : "bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search comments or business..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 text-xs focus:outline-none focus:border-[#046A38]"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
          {errorMsg}
        </div>
      )}

      {/* Report List */}
      <div className="rounded-2xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800 divide-y divide-slate-100 dark:divide-navy-800">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">
            <LoadingText label="Loading" />
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <MessageSquareQuote className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No feedback reports yet
            </div>
            <p className="text-xs text-slate-500">
              Owner ratings and comments submitted through the HTML feedback popup appear here.
            </p>
          </div>
        ) : (
          filteredReports.map((item) => {
            const isReviewed = item.status === "REVIEWED";
            return (
              <div
                key={item.id}
                className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-0.5 text-amber-500">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`w-4 h-4 ${
                            i < item.rating
                              ? "fill-amber-400 text-amber-400"
                              : "text-slate-300 dark:text-slate-700"
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-800 dark:text-white">
                      {item.rating}/5
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        isReviewed
                          ? "bg-slate-100 text-slate-600 dark:bg-navy-900 dark:text-slate-300"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {isReviewed ? "Reviewed" : "Unread"}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {item.page || "/app"}
                    </span>
                  </div>

                  <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                    {item.comment ? item.comment : <span className="italic text-slate-400">No written comment provided.</span>}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 font-mono">
                    <span>{item.business_name || "Dashboard User"}</span>
                    {item.user_email && <span>{item.user_email}</span>}
                    <span>
                      {item.created_at
                        ? new Date(item.created_at).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "—"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleReviewed(item)}
                    disabled={busyId === item.id}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-navy-700 text-xs font-semibold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-navy-800 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isReviewed ? "Mark Unread" : "Mark Reviewed"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    disabled={busyId === item.id}
                    className="p-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                    title="Delete feedback report"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
