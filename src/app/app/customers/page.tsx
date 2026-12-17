"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  ChevronRight,
  Download,
  Loader2,
  Mail,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import { CustomerProfileView } from "@/components/customers/CustomerProfileView";
import { useRandomExample } from "@/lib/examplePlaceholders";

interface CustomerListItem {
  id: string;
  customer_code: string;
  business_id: string;
  full_name: string;
  phone: string;
  email: string;
  photo_url?: string | null;
  tags: string[];
  phone_verified: boolean;
  verification_status: "VERIFIED" | "UNVERIFIED";
  verified_at?: string | null;
  first_appointment_date?: string | null;
  last_appointment_date?: string | null;
  total_appointments: number;
  completed_appointments: number;
  cancelled_appointments: number;
  no_show_appointments: number;
  upcoming_appointments: number;
  is_returning_customer: boolean;
  customer_label: "Returning Customer" | "New Customer";
  recently_active: boolean;
  realized_revenue: number;
  favorite_service?: string | null;
  pending_merge_candidate?: any | null;
  created_at: string;
}

interface KpiSummary {
  totalCustomers: number;
  newCustomers: number;
  returningCustomers: number;
  recentlyActiveCustomers: number;
  upcomingCustomers: number;
  verifiedCustomers: number;
  pendingMerges: number;
}

function getInitials(name?: string) {
  const parts = (name || "Guest Client").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "GC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function CustomersPage() {
  const randomExample = useRandomExample();
  const [customers, setCustomers] = useState<CustomerListItem[]>([]);
  const [kpis, setKpis] = useState<KpiSummary>({
    totalCustomers: 0,
    newCustomers: 0,
    returningCustomers: 0,
    recentlyActiveCustomers: 0,
    upcomingCustomers: 0,
    verifiedCustomers: 0,
    pendingMerges: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [segmentFilter, setSegmentFilter] = useState<
    "all" | "new" | "returning" | "recent" | "inactive" | "upcoming" | "merge_pending"
  >("all");
  const [sortBy, setSortBy] = useState<"recent" | "visits" | "name">("recent");
  const [tagFilter, setTagFilter] = useState<string>("");
  const [hasPremiumCrm, setHasPremiumCrm] = useState<boolean>(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({ full_name: "", phone: "", email: "", notes: "" });
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [bulkVerifying, setBulkVerifying] = useState(false);

  const unverifiedUpcomingCount = useMemo(
    () => customers.filter((c) => c.upcoming_appointments > 0 && !c.phone_verified).length,
    [customers]
  );

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await authFetch("/api/customers", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || "Unable to load customers");
      }
      setCustomers(data.customers || []);
      if (data.kpis) setKpis(data.kpis);
      if (data.entitlements) {
        setHasPremiumCrm(Boolean(data.entitlements?.features?.advancedCrm));
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to load customer records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const handleBulkVerifyUpcoming = async () => {
    setBulkVerifying(true);
    try {
      const res = await authFetch("/api/customers/verify-contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify-all-upcoming" }),
      });
      if (res.ok) {
        await loadCustomers();
      }
    } finally {
      setBulkVerifying(false);
    }
  };

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const qDigitsRaw = q.replace(/\D/g, "");
    const qDigits10 = qDigitsRaw.length >= 10 ? qDigitsRaw.slice(-10) : qDigitsRaw;

    const list = customers.filter((c) => {
      if (segmentFilter === "new" && c.is_returning_customer) return false;
      if (segmentFilter === "returning" && !c.is_returning_customer) return false;
      if (segmentFilter === "recent" && !c.recently_active) return false;
      if (segmentFilter === "inactive") {
        if ((c.completed_appointments || 0) <= 0) return false;
        const rawLastVisit = (c as any).last_visit_at;
        const lastVisitMs = rawLastVisit ? new Date(rawLastVisit).getTime() : NaN;
        if (!Number.isFinite(lastVisitMs)) {
          if (c.recently_active) return false;
        } else {
          const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
          if (Date.now() - lastVisitMs <= thirtyDaysMs) return false;
        }
      }
      if (segmentFilter === "upcoming" && c.upcoming_appointments === 0) return false;
      if (segmentFilter === "merge_pending" && !c.pending_merge_candidate) return false;
      if (tagFilter && hasPremiumCrm && !(Array.isArray((c as any).tags) && (c as any).tags.includes(tagFilter))) {
        return false;
      }

      if (!q) return true;
      const matchesName = (c.full_name || "").toLowerCase().includes(q);
      const phoneDigits = (c.phone || "").replace(/\D/g, "");
      const phone10 = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits;
      const matchesPhone =
        (c.phone || "").toLowerCase().includes(q) ||
        (qDigitsRaw.length >= 3 && (phoneDigits.includes(qDigitsRaw) || (qDigits10.length >= 3 && phone10.includes(qDigits10))));
      const matchesId =
        c.id.toLowerCase().includes(q) ||
        (c.customer_code || "").toLowerCase().includes(q);
      return matchesName || matchesPhone || matchesId;
    });

    list.sort((a, b) => {
      if (sortBy === "visits") return b.total_appointments - a.total_appointments;
      if (sortBy === "name") return (a.full_name || "").localeCompare(b.full_name || "");
      return (b.last_appointment_date || b.created_at || "").localeCompare(
        a.last_appointment_date || a.created_at || ""
      );
    });
    return list;
  }, [customers, searchQuery, segmentFilter, sortBy, tagFilter, hasPremiumCrm]);

  const handleExportCsv = () => {
    const exportList = filteredCustomers.length > 0 ? filteredCustomers : customers;
    const header = [
      "Customer ID",
      "Name",
      "Phone",
      "Verified",
      "Email",
      "Label",
      "Total Appointments",
      "Completed",
      "Cancelled",
      "No-Show",
      "Upcoming",
      "First Visit",
      "Last Visit",
    ];
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = exportList.map((c) =>
      [
        c.customer_code,
        c.full_name,
        c.phone,
        c.phone_verified ? "Verified" : "Unverified",
        c.email,
        c.customer_label,
        c.total_appointments,
        c.completed_appointments,
        c.cancelled_appointments,
        c.no_show_appointments,
        c.upcoming_appointments,
        c.first_appointment_date || "",
        c.last_appointment_date || "",
      ]
        .map(escape)
        .join(",")
    );
    const blob = new Blob([[header.map(escape).join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `visroslot-customers-${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[480px] text-slate-500 dark:text-navy-400">
        <LoadingText label="Loading" className="font-mono text-xs" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-navy-800">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-black uppercase text-slate-900 dark:text-white">
            Customers
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-navy-400 mt-1">
            Customer profiles, verification status, visit history &amp; staff notes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[260px] flex-1 sm:flex-initial">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, mobile number, or Customer ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-2xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#046A38] shadow-xs transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreateForm({ full_name: "", phone: "", email: "", notes: "" });
              setShowCreateModal(true);
            }}
            className="px-4 py-2.5 rounded-2xl bg-[#046A38] hover:bg-[#03542C] text-white text-xs font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Customer</span>
          </button>

          {unverifiedUpcomingCount > 0 && (
            <button
              type="button"
              disabled={bulkVerifying}
              onClick={handleBulkVerifyUpcoming}
              className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{bulkVerifying ? "Verifying..." : `Verify Upcoming (${unverifiedUpcomingCount})`}</span>
            </button>
          )}

          {hasPremiumCrm && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2.5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-xs font-mono font-bold text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-navy-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#046A38] dark:text-[#C49A46]" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">Total Customers</div>
          <div className="font-display text-2xl font-black text-slate-900 dark:text-white mt-1">
            {kpis.totalCustomers}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">New Customers</div>
          <div className="font-display text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
            {kpis.newCustomers}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">Returning</div>
          <div className="font-display text-2xl font-black text-[#046A38] dark:text-emerald-400 mt-1">
            {kpis.returningCustomers}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">Recently Active</div>
          <div className="font-display text-2xl font-black text-[#C49A46] mt-1">
            {kpis.recentlyActiveCustomers}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 col-span-2 sm:col-span-1">
          <div className="text-[10px] font-mono uppercase text-slate-400">Upcoming Bookings</div>
          <div className="font-display text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
            {kpis.upcomingCustomers}
          </div>
        </div>
      </div>

      {/* Filter & Sort Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: "all", label: "All Customers" },
              { id: "returning", label: "Returning" },
              { id: "new", label: "New" },
              { id: "recent", label: "Recently Active" },
              { id: "inactive", label: "Inactive" },
              { id: "upcoming", label: "Upcoming Appointments" },
              ...(kpis.pendingMerges > 0
                ? [{ id: "merge_pending" as const, label: `Needs Merge Review (${kpis.pendingMerges})` }]
                : []),
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSegmentFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl font-semibold transition-colors cursor-pointer ${
                segmentFilter === f.id
                  ? "bg-[#046A38] text-white"
                  : "bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasPremiumCrm && (
            <select
              aria-label="Filter by customer tag"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#046A38]"
            >
              <option value="">All CRM Tags</option>
              <option value="VIP">Tag: VIP</option>
              <option value="Regular">Tag: Regular</option>
              <option value="High-Value">Tag: High-Value</option>
              <option value="Follow-Up">Tag: Follow-Up</option>
            </select>
          )}
          <select
            aria-label="Sort customers"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#046A38]"
          >
            <option value="recent">Sort: Most Recent Activity</option>
            <option value="visits">Sort: Most Appointments</option>
            <option value="name">Sort: Customer Name (A-Z)</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Customer Directory List */}
        <div
          className={`${
            selectedId ? "xl:col-span-7" : "xl:col-span-12"
          } rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden`}
        >
          {filteredCustomers.length === 0 ? (
            <div className="p-12 text-center text-slate-500 dark:text-navy-400 space-y-2">
              <Users className="w-8 h-8 text-slate-300 dark:text-navy-600 mx-auto mb-2" />
              <p className="text-sm font-semibold">No customer profiles match your search or filter.</p>
              <p className="text-xs">
                Customer profiles are automatically created when a client books an appointment.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700 dark:text-navy-200">
                <thead className="bg-slate-50/80 dark:bg-navy-950/60 border-b border-slate-200 dark:border-navy-800 font-mono text-[11px] uppercase text-slate-500 dark:text-navy-400 tracking-wider">
                  <tr>
                    <th className="py-3.5 px-5 font-bold">Customer</th>
                    <th className="py-3.5 px-5 font-bold">Contact &amp; Verification</th>
                    <th className="py-3.5 px-5 font-bold">Status &amp; Appointments</th>
                    <th className="py-3.5 px-5 font-bold text-right">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                  {filteredCustomers.map((c) => {
                    const isSelected = selectedId === c.id;

                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-emerald-500/10 dark:bg-[#046A38]/20"
                            : "hover:bg-slate-50/60 dark:hover:bg-navy-800/40"
                        }`}
                      >
                        <td className="py-4 px-5">
                          <div className="flex items-center gap-3">
                            {c.photo_url ? (
                              <img
                                src={c.photo_url}
                                alt={c.full_name}
                                className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-[#046A38]/10 text-[#046A38] dark:bg-[#C49A46]/20 dark:text-[#C49A46] font-bold text-xs flex items-center justify-center shrink-0">
                                {getInitials(c.full_name)}
                              </div>
                            )}
                            <div>
                              <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                                <span>{c.full_name}</span>
                                {c.pending_merge_candidate && (
                                  <AlertTriangle
                                    className="w-3.5 h-3.5 text-amber-500"
                                    aria-label="Merge confirmation needed"
                                  />
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 dark:text-navy-500 font-mono">
                                {c.customer_code}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-4 px-5 space-y-1">
                          <div className="font-mono text-[11px] text-slate-800 dark:text-navy-200 flex items-center gap-1.5">
                            <Phone className="w-3 h-3 text-[#046A38] dark:text-[#C49A46] shrink-0" />
                            <span>{c.phone || "No phone"}</span>
                            {c.phone_verified && (
                              <span title="Verified Mobile">
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              </span>
                            )}
                          </div>
                          {c.email && (
                            <div className="text-[11px] text-slate-500 dark:text-navy-400 flex items-center gap-1.5">
                              <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate max-w-[160px]">{c.email}</span>
                            </div>
                          )}
                        </td>

                        <td className="py-4 px-5 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                c.is_returning_customer
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                              }`}
                            >
                              {c.is_returning_customer ? (
                                <UserCheck className="w-3 h-3" />
                              ) : (
                                <UserPlus className="w-3 h-3" />
                              )}
                              {c.customer_label}
                            </span>
                            {c.upcoming_appointments > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                                <CalendarClock className="w-3 h-3" />
                                {c.upcoming_appointments} upcoming
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {c.total_appointments} total •{" "}
                            {c.last_appointment_date
                              ? `Last: ${c.last_appointment_date}`
                              : "No visits yet"}
                          </div>
                        </td>

                        <td className="py-4 px-5 text-right">
                          <Link
                            href={`/app/customers/${c.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                            }}
                            className="font-mono text-xs font-bold text-[#046A38] dark:text-[#C49A46] hover:underline inline-flex items-center gap-1"
                          >
                            <span>Open</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Inline Customer Profile Panel (Desktop 5 cols / Mobile below or full route) */}
        {selectedId && (
          <div className="xl:col-span-5 p-4 sm:p-5 rounded-3xl bg-slate-50/70 dark:bg-navy-950/70 border border-slate-200 dark:border-navy-800 shadow-sm">
            <CustomerProfileView
              customerId={selectedId}
              compactDrawer={true}
              onClose={() => setSelectedId(null)}
              onMergedOrUpdated={loadCustomers}
            />
          </div>
        )}
      </div>

      {/* Create Customer Profile Modal (First-Time Name & Phone Number) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-navy-900 rounded-3xl border border-slate-200 dark:border-navy-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-navy-800">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#046A38] dark:text-[#C49A46]">
                  QUICK CRM PROFILE
                </span>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Create Customer Profile
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 text-rose-700 dark:text-rose-300 text-xs">
                {createError}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (createSaving) return;
                setCreateSaving(true);
                setCreateError(null);
                try {
                  const res = await authFetch("/api/customers", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      full_name: createForm.full_name.trim(),
                      phone: createForm.phone.trim(),
                      email: createForm.email.trim() || undefined,
                      notes: createForm.notes.trim() || undefined,
                    }),
                  });
                  const data = await res.json().catch(() => ({}));
                  if (!res.ok) {
                    throw new Error(data.message || data.error || "Unable to create customer profile.");
                  }
                  setShowCreateModal(false);
                  await loadCustomers();
                  if (data.customer?.id) {
                    setSelectedId(data.customer.id);
                  }
                } catch (err: any) {
                  setCreateError(err.message || "Unable to save customer profile.");
                } finally {
                  setCreateSaving(false);
                }
              }}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-mono font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Customer Name
                </label>
                <input
                  type="text"
                  required
                  placeholder={`e.g. ${randomExample.name}`}
                  value={createForm.full_name}
                  onChange={(e) => setCreateForm({ ...createForm, full_name: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-mono font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  required
                  placeholder={`e.g. ${randomExample.phone}`}
                  value={createForm.phone}
                  onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-mono font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Email <span className="font-normal text-slate-400">(Optional)</span>
                </label>
                <input
                  type="email"
                  placeholder="Optional email address"
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                />
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-mono font-bold border border-slate-200 dark:border-navy-700 text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSaving}
                  className="px-5 py-2 rounded-xl text-xs font-mono font-bold bg-[#046A38] hover:bg-[#03542C] text-white cursor-pointer disabled:opacity-50"
                >
                  {createSaving ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
