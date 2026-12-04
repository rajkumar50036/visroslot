"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Users,
  Search,
  Mail,
  Phone,
  ChevronRight,
  Tag,
  Loader2,
  X,
  FileText,
  Save,
  Download,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  Clock,
} from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { collection, query, where, getDocs, doc, updateDoc } from "firebase/firestore";
import { Customer, Appointment } from "@/types/database";

const PRESET_TAGS = ["VIP", "Regular", "High-Value", "Follow-Up"];

interface EnrichedCustomer extends Customer {
  customerAppts: Appointment[];
  visitCount: number;
  completedCount: number;
  realizedRevenue: number;
  bookedValue: number;
  lastVisitDate: string | null;
  daysSinceLastVisit: number | null;
  avgIntervalDays: number | null;
  favoriteService: string | null;
  retentionLabel: "VIP Repeat" | "Repeat" | "At-Risk (>30d)" | "New";
  notesText: string;
  tagsList: string[];
}

function getInitials(name?: string) {
  const parts = (name || "Guest Client").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "GC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [segmentFilter, setSegmentFilter] = useState<"all" | "repeat" | "new" | "at_risk">("all");
  const [sortBy, setSortBy] = useState<"recent" | "visits" | "spend">("recent");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Editable CRM fields in Dossier
  const [notesDraft, setNotesDraft] = useState("");
  const [tagsDraft, setTagsDraft] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    async function loadCustomers() {
      setLoading(true);
      const { auth, db, isConfigured } = getFirebaseClient();
      if (!isConfigured || !db) {
        setLoading(false);
        return;
      }

      try {
        const uid =
          auth?.currentUser?.uid ||
          (typeof document !== "undefined" &&
            (document.cookie.match(/visroslot_session=([^;]+)/)?.[1] ||
              document.cookie.match(/slotora_session=([^;]+)/)?.[1]));

        if (uid) {
          let bId = "";
          let busSnap = await getDocs(
            query(collection(db, "businesses"), where("owner_id", "==", uid))
          );
          if (busSnap.empty && auth?.currentUser?.email) {
            busSnap = await getDocs(
              query(collection(db, "businesses"), where("owner_email", "==", auth.currentUser.email.toLowerCase()))
            );
          }

          if (!busSnap.empty) {
            bId = busSnap.docs[0].id;
          } else {
            setCustomers([]);
            setLoading(false);
            return;
          }

          if (bId) {
            const [custSnap, apptsSnap] = await Promise.all([
              getDocs(query(collection(db, "customers"), where("business_id", "==", bId))),
              getDocs(query(collection(db, "appointments"), where("business_id", "==", bId))),
            ]);
            const custs = custSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as Customer[];
            custs.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
            setCustomers(custs);

            const appts = apptsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as Appointment[];
            setAppointments(appts);
          }
        }
      } catch (err) {
        console.error("Customers fetch error:", err);
      } finally {
        setLoading(false);
      }
    }

    loadCustomers();
  }, []);

  const enrichedCustomers = useMemo<EnrichedCustomer[]>(() => {
    const todayMs = Date.now();
    return customers.map((c) => {
      const cAppts = appointments
        .filter(
          (a) =>
            a.customer_id === c.id ||
            (c.phone && a.customer?.phone === c.phone) ||
            (c.phone && (a as any).customer_phone === c.phone) ||
            (c.email && a.customer?.email === c.email) ||
            (c.email && (a as any).customer_email === c.email)
        )
        .sort((a, b) => (b.appointment_date || "").localeCompare(a.appointment_date || ""));

      const activeAppts = cAppts.filter((a) => (a.status || "").toUpperCase() !== "CANCELLED");
      const completedAppts = cAppts.filter((a) => (a.status || "").toUpperCase() === "COMPLETED");
      const visitCount = activeAppts.length;
      const realizedRevenue = completedAppts.reduce((sum, a) => sum + (Number(a.service_price) || 0), 0);
      const bookedValue = activeAppts.reduce((sum, a) => sum + (Number(a.service_price) || 0), 0);

      const dateList = activeAppts
        .map((a) => a.appointment_date)
        .filter(Boolean)
        .sort();
      const lastVisitDate = dateList.length > 0 ? dateList[dateList.length - 1] : null;
      const daysSinceLastVisit = lastVisitDate
        ? Math.max(0, Math.floor((todayMs - new Date(`${lastVisitDate}T00:00:00+05:30`).getTime()) / 86400000))
        : null;

      let avgIntervalDays: number | null = null;
      if (dateList.length >= 2) {
        const firstMs = new Date(`${dateList[0]}T00:00:00+05:30`).getTime();
        const lastMs = new Date(`${dateList[dateList.length - 1]}T00:00:00+05:30`).getTime();
        const span = Math.max(1, Math.round((lastMs - firstMs) / 86400000));
        avgIntervalDays = Math.round(span / (dateList.length - 1));
      }

      const serviceCounts = new Map<string, number>();
      for (const a of activeAppts) {
        if (!a.service_name) continue;
        serviceCounts.set(a.service_name, (serviceCounts.get(a.service_name) || 0) + 1);
      }
      const favoriteService =
        Array.from(serviceCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

      const tagsList: string[] = Array.isArray((c as any).tags) ? (c as any).tags : [];
      const isAtRisk = daysSinceLastVisit !== null && daysSinceLastVisit > 30;
      const retentionLabel: EnrichedCustomer["retentionLabel"] =
        visitCount >= 3 || tagsList.includes("VIP")
          ? "VIP Repeat"
          : isAtRisk
          ? "At-Risk (>30d)"
          : visitCount === 2
          ? "Repeat"
          : "New";

      return {
        ...c,
        customerAppts: cAppts,
        visitCount,
        completedCount: completedAppts.length,
        realizedRevenue,
        bookedValue,
        lastVisitDate,
        daysSinceLastVisit,
        avgIntervalDays,
        favoriteService,
        retentionLabel,
        notesText: (c as any).notes || "",
        tagsList,
      };
    });
  }, [customers, appointments]);

  const kpis = useMemo(() => {
    const total = enrichedCustomers.length;
    const repeatOrVip = enrichedCustomers.filter((c) => c.visitCount >= 2 || c.tagsList.includes("VIP")).length;
    const atRisk = enrichedCustomers.filter((c) => c.daysSinceLastVisit !== null && c.daysSinceLastVisit > 30).length;
    const totalBooked = enrichedCustomers.reduce((s, c) => s + c.bookedValue, 0);
    const avgLtv = total > 0 ? Math.round(totalBooked / total) : 0;
    return { total, repeatOrVip, atRisk, avgLtv };
  }, [enrichedCustomers]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const list = enrichedCustomers.filter((c) => {
      if (segmentFilter === "repeat" && c.visitCount < 2 && !c.tagsList.includes("VIP")) return false;
      if (segmentFilter === "new" && c.visitCount > 1) return false;
      if (segmentFilter === "at_risk" && !(c.daysSinceLastVisit !== null && c.daysSinceLastVisit > 30)) return false;

      if (!q) return true;
      return (
        (c.full_name || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        (c.phone || "").includes(q) ||
        (c.favoriteService || "").toLowerCase().includes(q) ||
        c.tagsList.some((t) => t.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) => {
      if (sortBy === "visits") return b.visitCount - a.visitCount;
      if (sortBy === "spend") return b.bookedValue - a.bookedValue;
      return (b.lastVisitDate || b.created_at || "").localeCompare(a.lastVisitDate || a.created_at || "");
    });
    return list;
  }, [enrichedCustomers, searchQuery, segmentFilter, sortBy]);

  const selectedCustomer = useMemo(
    () => enrichedCustomers.find((c) => c.id === selectedId) || null,
    [enrichedCustomers, selectedId]
  );

  useEffect(() => {
    if (selectedCustomer) {
      setNotesDraft(selectedCustomer.notesText);
      setTagsDraft(selectedCustomer.tagsList);
      setSaveMessage(null);
    }
  }, [selectedCustomer]);

  const handleSaveCrmDetails = async () => {
    if (!selectedCustomer) return;
    setSavingNotes(true);
    setSaveMessage(null);
    try {
      const { db } = getFirebaseClient();
      if (!db) throw new Error("Firestore unavailable");
      const nowIso = new Date().toISOString();
      await updateDoc(doc(db, "customers", selectedCustomer.id), {
        notes: notesDraft.trim() || null,
        tags: tagsDraft,
        updated_at: nowIso,
      });
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === selectedCustomer.id
            ? { ...c, notes: notesDraft.trim() || undefined, tags: tagsDraft }
            : c
        )
      );
      setSaveMessage({ type: "success", text: "Client notes & tags saved." });
    } catch (err: any) {
      setSaveMessage({ type: "error", text: err.message || "Failed to save CRM updates." });
    } finally {
      setSavingNotes(false);
    }
  };

  const toggleTag = (tag: string) => {
    setTagsDraft((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleExportCsv = () => {
    const header = ["Name", "Phone", "Email", "Bookings", "Booked Value (INR)", "Realized Revenue (INR)", "Last Visit", "Segment", "Tags", "Notes"];
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filteredCustomers.map((c) =>
      [
        c.full_name || "Guest Client",
        c.phone || "",
        c.email || "",
        c.visitCount,
        c.bookedValue,
        c.realizedRevenue,
        c.lastVisitDate || "",
        c.retentionLabel,
        c.tagsList.join(" | "),
        c.notesText,
      ]
        .map(escape)
        .join(",")
    );
    const blob = new Blob([[header.map(escape).join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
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
      <div className="flex flex-col items-center justify-center min-h-[500px] text-slate-500 dark:text-navy-400">
        <Loader2 className="w-8 h-8 animate-spin text-[#046A38] mb-3" />
        <span className="font-mono text-xs">Loading customer CRM records from Firestore...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-navy-800">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-black uppercase text-slate-900 dark:text-white">
            Customer CRM Directory
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-navy-400 mt-1">
            Retention insights, visit frequency, client notes, and lifetime value • {customers.length} verified records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[260px]">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search name, phone, email, service, or tag..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-2xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#046A38] shadow-xs transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredCustomers.length === 0}
            className="px-4 py-2.5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-xs font-mono font-bold text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-navy-800 inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#046A38] dark:text-[#C49A46]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Retention KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">Total Clients</div>
          <div className="font-display text-2xl font-black text-slate-900 dark:text-white mt-1">{kpis.total}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">Repeat &amp; VIP</div>
          <div className="font-display text-2xl font-black text-[#046A38] dark:text-emerald-400 mt-1">{kpis.repeatOrVip}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">At-Risk (&gt;30d Idle)</div>
          <div className="font-display text-2xl font-black text-amber-600 mt-1">{kpis.atRisk}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">Avg Client Value</div>
          <div className="font-display text-2xl font-black text-[#C49A46] mt-1">₹{kpis.avgLtv.toLocaleString("en-IN")}</div>
        </div>
      </div>

      {/* Filter & Sort Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: "all", label: "All Clients" },
              { id: "repeat", label: "Repeat & VIP" },
              { id: "new", label: "First-Time" },
              { id: "at_risk", label: "At-Risk (>30d)" },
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

        <select
          aria-label="Sort customers"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as any)}
          className="px-3 py-1.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#046A38]"
        >
          <option value="recent">Sort: Most Recent Visit</option>
          <option value="visits">Sort: Most Visits</option>
          <option value="spend">Sort: Highest Spend</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Customer Directory Table (8 cols) */}
        <div className="lg:col-span-8 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden">
          {filteredCustomers.length === 0 ? (
            <div className="p-12 text-center text-slate-500 dark:text-navy-400 space-y-2">
              <Users className="w-8 h-8 text-slate-300 dark:text-navy-600 mx-auto mb-2" />
              <p className="text-sm font-semibold">No customer profiles match your filter.</p>
              <p className="text-xs">Profiles are automatically generated whenever a client books online.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700 dark:text-navy-200">
                <thead className="bg-slate-50/80 dark:bg-navy-950/60 border-b border-slate-200 dark:border-navy-800 font-mono text-[11px] uppercase text-slate-500 dark:text-navy-400 tracking-wider">
                  <tr>
                    <th className="py-3.5 px-5 font-bold">Client</th>
                    <th className="py-3.5 px-5 font-bold">Contact</th>
                    <th className="py-3.5 px-5 font-bold">Retention &amp; Visits</th>
                    <th className="py-3.5 px-5 font-bold text-right">Dossier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                  {filteredCustomers.map((c) => {
                    const isSelected = selectedCustomer?.id === c.id;
                    const photoUrl = (c as any).photo_url || (c as any).photoURL;

                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-emerald-500/10 dark:bg-[#046A38]/20 font-semibold"
                            : "hover:bg-slate-50/60 dark:hover:bg-navy-800/40"
                        }`}
                      >
                        <td className="py-4 px-5">
                          <div className="flex items-center gap-3">
                            {photoUrl ? (
                              <img
                                src={photoUrl}
                                alt={c.full_name || "Client"}
                                className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-[#046A38]/10 text-[#046A38] dark:bg-[#C49A46]/20 dark:text-[#C49A46] font-bold text-xs flex items-center justify-center shrink-0">
                                {getInitials(c.full_name)}
                              </div>
                            )}
                            <div>
                              <div className="font-bold text-slate-900 dark:text-white">
                                {c.full_name || "Guest Client"}
                              </div>
                              <div className="text-[10px] text-slate-400 dark:text-navy-500 font-mono">
                                {c.favoriteService || `ID: ${c.id.slice(0, 8)}`}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-4 px-5">
                          <div className="font-mono text-[11px] text-slate-800 dark:text-navy-200 flex items-center gap-1.5">
                            <Phone className="w-3 h-3 text-[#046A38] dark:text-[#C49A46] shrink-0" />
                            <span>{c.phone || "No phone"}</span>
                          </div>
                          {c.email && (
                            <div className="text-[11px] text-slate-500 dark:text-navy-400 flex items-center gap-1.5 mt-0.5">
                              <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate max-w-[160px]">{c.email}</span>
                            </div>
                          )}
                        </td>

                        <td className="py-4 px-5 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                c.retentionLabel === "VIP Repeat"
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : c.retentionLabel === "At-Risk (>30d)"
                                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                  : "bg-slate-100 text-slate-700 dark:bg-navy-800 dark:text-navy-200"
                              }`}
                            >
                              {c.retentionLabel}
                            </span>
                            <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                              {c.visitCount} visit{c.visitCount === 1 ? "" : "s"}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {c.lastVisitDate ? `Last: ${c.lastVisitDate}` : "No visits yet"} • ₹{c.bookedValue.toLocaleString("en-IN")}
                          </div>
                        </td>

                        <td className="py-4 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedId(c.id)}
                            className="font-mono text-xs font-bold text-[#046A38] dark:text-[#C49A46] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>View</span>
                            <ChevronRight className="w-3.5 h-3.5" />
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

        {/* Customer History & Notes Dossier (4 cols) */}
        <div className="lg:col-span-4 p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-sm space-y-4">
          {selectedCustomer ? (
            <>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-navy-800">
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#046A38] dark:text-[#C49A46]">
                    CLIENT DOSSIER • {selectedCustomer.retentionLabel}
                  </span>
                  <h3 className="font-display text-lg font-black uppercase text-slate-900 dark:text-white mt-0.5">
                    {selectedCustomer.full_name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="p-1 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Contact & Retention Metrics */}
              <div className="space-y-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 text-xs">
                <div className="flex items-center justify-between font-mono">
                  <span className="text-slate-500 dark:text-navy-400">Phone:</span>
                  <a href={`tel:${selectedCustomer.phone}`} className="font-bold text-slate-900 dark:text-white hover:underline">
                    {selectedCustomer.phone || "N/A"}
                  </a>
                </div>
                <div className="flex items-center justify-between font-mono">
                  <span className="text-slate-500 dark:text-navy-400">Email:</span>
                  <span className="font-bold text-slate-900 dark:text-white truncate max-w-[160px]">
                    {selectedCustomer.email || "N/A"}
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono pt-1 border-t border-slate-200 dark:border-navy-800">
                  <span className="text-slate-500 dark:text-navy-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Visit Frequency:
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {selectedCustomer.avgIntervalDays !== null
                      ? `Every ~${selectedCustomer.avgIntervalDays}d`
                      : `${selectedCustomer.visitCount} visit`}
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono">
                  <span className="text-slate-500 dark:text-navy-400 flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" /> Realized Revenue:
                  </span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    ₹{selectedCustomer.realizedRevenue.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono">
                  <span className="text-slate-500 dark:text-navy-400">Total Booked Value:</span>
                  <span className="font-bold text-[#C49A46]">
                    ₹{selectedCustomer.bookedValue.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              {/* Client Tags & Notes Editor */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 space-y-3">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-slate-700 dark:text-slate-200">
                  <Tag className="w-3.5 h-3.5 text-[#046A38] dark:text-[#C49A46]" />
                  <span>Client Tags</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(new Set([...PRESET_TAGS, ...tagsDraft])).map((tag) => {
                    const active = tagsDraft.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? "bg-[#046A38] text-white"
                            : "bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Add custom tag..."
                    value={customTagInput}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && customTagInput.trim()) {
                        e.preventDefault();
                        const next = customTagInput.trim();
                        if (!tagsDraft.includes(next)) setTagsDraft((p) => [...p, next]);
                        setCustomTagInput("");
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-slate-700 dark:text-slate-200 pt-1">
                  <FileText className="w-3.5 h-3.5 text-[#046A38] dark:text-[#C49A46]" />
                  <span>Private Staff Notes</span>
                </div>
                <textarea
                  rows={3}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Preferences, skin/hair notes, preferred stylist..."
                  className="w-full p-2.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#046A38]"
                />

                {saveMessage && (
                  <div
                    className={`text-[11px] flex items-center gap-1.5 ${
                      saveMessage.type === "success" ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {saveMessage.type === "success" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{saveMessage.text}</span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={savingNotes}
                  onClick={handleSaveCrmDetails}
                  className="w-full py-2 rounded-xl bg-[#046A38] hover:bg-[#043D2E] text-white text-xs font-mono font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {savingNotes ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Notes &amp; Tags</span>
                </button>
              </div>

              {/* Appointment Ledger */}
              <div className="space-y-2">
                <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-navy-200">
                  Appointment History ({selectedCustomer.customerAppts.length})
                </h4>

                {selectedCustomer.customerAppts.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-navy-500 italic">No appointments recorded yet.</p>
                ) : (
                  <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                    {selectedCustomer.customerAppts.map((apt) => (
                      <div
                        key={apt.id}
                        className="p-3 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                          <span>{apt.service_name}</span>
                          <span className="font-mono text-[#C49A46]">₹{apt.service_price || 0}</span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-navy-400">
                          <span>
                            {apt.appointment_date} • {apt.start_time}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full ${
                              apt.status === "COMPLETED"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : apt.status === "CONFIRMED"
                                ? "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                                : apt.status === "CANCELLED"
                                ? "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                                : apt.status === "NO_SHOW"
                                ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                : "bg-slate-100 text-slate-800 dark:bg-navy-800 dark:text-navy-200"
                            }`}
                          >
                            {apt.status}
                          </span>
                        </div>
                        {apt.staff_name && (
                          <div className="text-[10px] text-slate-500 dark:text-navy-400 font-mono">
                            Specialist: {apt.staff_name}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-slate-400 dark:text-navy-500 space-y-2">
              <Users className="w-8 h-8 mx-auto text-slate-300 dark:text-navy-600" />
              <p className="text-xs font-semibold">Select a client to view retention metrics, notes &amp; appointment history.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
