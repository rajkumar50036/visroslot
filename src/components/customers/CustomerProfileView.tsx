"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  History,
  Loader2,
  Lock,
  Mail,
  Phone,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
  Tag,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import type {
  Appointment,
  Customer,
  CustomerNote,
  CustomerNoteAudit,
  CustomerVerificationRecord,
} from "@/types/database";

const PRESET_TAGS = ["VIP", "Regular", "High-Value", "Follow-Up"];

function getInitials(name?: string) {
  const parts = (name || "Guest Client").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "GC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatDateTime(iso?: string | null) {
  if (!iso) return "N/A";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface CustomerProfileViewProps {
  customerId: string;
  compactDrawer?: boolean;
  onClose?: () => void;
  onMergedOrUpdated?: () => void;
}

export function CustomerProfileView({
  customerId,
  compactDrawer = false,
  onClose,
  onMergedOrUpdated,
}: CustomerProfileViewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<(Customer & { realized_revenue?: number }) | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [verifications, setVerifications] = useState<CustomerVerificationRecord[]>([]);
  const [todayStr, setTodayStr] = useState(() => new Date().toISOString().split("T")[0]);
  const [memberRole, setMemberRole] = useState<"OWNER" | "STAFF">("OWNER");
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});

  // Section C: Appointment History filter & modal detail
  const [historyFilter, setHistoryFilter] = useState<
    "all" | "upcoming" | "completed" | "cancelled" | "no_show"
  >("all");
  const [selectedAppt, setSelectedAppt] = useState<Appointment | null>(null);

  // Section D: Private Staff Notes & Audits
  const [notes, setNotes] = useState<Array<CustomerNote & { canEdit?: boolean }>>([]);
  const [audits, setAudits] = useState<CustomerNoteAudit[]>([]);
  const [notesLoading, setNotesLoading] = useState(true);
  const [notesDenied, setNotesDenied] = useState(false);
  const [newNoteText, setNewNoteText] = useState("");
  const [newNoteVisibility, setNewNoteVisibility] = useState<"ALL_STAFF" | "OWNER_ONLY">("ALL_STAFF");
  const [submittingNote, setSubmittingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState("");
  const [savingNoteEdit, setSavingNoteEdit] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);

  // Tags & Verification / Merge Actions
  const [tagsDraft, setTagsDraft] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState("");
  const [savingTags, setSavingTags] = useState(false);
  const [hasPremiumCrm, setHasPremiumCrm] = useState(true);
  const [notesPlanLocked, setNotesPlanLocked] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadProfileAndNotes = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotesLoading(true);
    setNotesDenied(false);
    try {
      const [detailRes, notesRes] = await Promise.all([
        authFetch(`/api/customers/${customerId}`, { cache: "no-store" }),
        authFetch(`/api/customers/${customerId}/notes`, { cache: "no-store" }),
      ]);

      const detailJson = await detailRes.json().catch(() => ({}));
      if (!detailRes.ok) {
        throw new Error(detailJson.message || detailJson.error || "Unable to load customer profile");
      }

      setCustomer(detailJson.customer);
      setAppointments(detailJson.appointments || []);
      setVerifications(detailJson.verifications || []);
      setTagsDraft(Array.isArray(detailJson.customer?.tags) ? detailJson.customer.tags : []);
      if (detailJson.todayStr) setTodayStr(detailJson.todayStr);
      if (detailJson.memberRole) setMemberRole(detailJson.memberRole);
      if (detailJson.permissions) setPermissions(detailJson.permissions);
      if (detailJson.entitlements) {
        setHasPremiumCrm(Boolean(detailJson.entitlements?.features?.advancedCrm));
      }

      if (notesRes.status === 403) {
        const notesErr = await notesRes.json().catch(() => ({}));
        setNotesDenied(true);
        setNotesPlanLocked(notesErr.error === "PREMIUM_PLAN_REQUIRED");
        setNotes([]);
        setAudits([]);
      } else if (notesRes.ok) {
        const notesJson = await notesRes.json().catch(() => ({}));
        setNotes(notesJson.notes || []);
        setAudits(notesJson.audits || []);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load customer profile.");
    } finally {
      setLoading(false);
      setNotesLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    if (customerId) loadProfileAndNotes();
  }, [customerId, loadProfileAndNotes]);

  const filteredAppointments = useMemo(() => {
    return appointments.filter((a) => {
      const st = String(a.status || "CONFIRMED").toUpperCase();
      if (historyFilter === "upcoming") {
        return (st === "CONFIRMED" || st === "PENDING") && (a.appointment_date || "") >= todayStr;
      }
      if (historyFilter === "completed") return st === "COMPLETED";
      if (historyFilter === "cancelled") return st === "CANCELLED";
      if (historyFilter === "no_show") return st === "NO_SHOW";
      return true;
    });
  }, [appointments, historyFilter, todayStr]);

  const handleSaveTags = async (nextTags: string[]) => {
    if (!customer) return;
    setSavingTags(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/customers/${customer.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: nextTags }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to save tags");
      setTagsDraft(nextTags);
      setCustomer((prev) => (prev ? { ...prev, tags: nextTags } : prev));
      setFeedback({ type: "success", text: "Customer tags updated." });
      onMergedOrUpdated?.();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSavingTags(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer || !newNoteText.trim()) return;
    setSubmittingNote(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/customers/${customer.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: newNoteText.trim(),
          visibility: newNoteVisibility,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || json.error || "Failed to add private note");
      setNewNoteText("");
      setNotes((prev) => [json.note, ...prev]);
      if (json.audit) setAudits((prev) => [json.audit, ...prev]);
      setFeedback({ type: "success", text: "Private staff note saved with audit log." });
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleSaveEditedNote = async (noteId: string) => {
    if (!customer || !editingNoteText.trim()) return;
    setSavingNoteEdit(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/customers/${customer.id}/notes`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          noteId,
          content: editingNoteText.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || json.error || "Failed to update note");
      setNotes((prev) => prev.map((n) => (n.id === noteId ? json.note : n)));
      if (json.audit) setAudits((prev) => [json.audit, ...prev]);
      setEditingNoteId(null);
      setEditingNoteText("");
      setFeedback({ type: "success", text: "Note updated and audit history recorded." });
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSavingNoteEdit(false);
    }
  };

  const handleMergeCandidate = async (action: "merge" | "dismiss") => {
    if (!customer?.pending_merge_candidate) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      const payload =
        action === "merge"
          ? {
              action: "merge",
              primaryCustomerId: customer.pending_merge_candidate.candidate_customer_id,
              duplicateCustomerId: customer.id,
            }
          : { action: "dismiss", customerId: customer.id };

      const res = await authFetch("/api/customers/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || json.error || "Merge action failed");

      setFeedback({
        type: "success",
        text:
          action === "merge"
            ? "Profiles merged cleanly. Appointment history combined."
            : "Kept profiles separate.",
      });
      onMergedOrUpdated?.();
      if (action === "merge" && json.primaryCustomerId) {
        if (!compactDrawer) {
          window.location.href = `/app/customers/${json.primaryCustomerId}`;
        } else {
          onClose?.();
        }
      } else {
        await loadProfileAndNotes();
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const handleOwnerManualVerify = async () => {
    if (!customer?.phone) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch("/api/customers/verify-contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "owner-verify",
          customerId: customer.id,
          phone: customer.phone,
          email: customer.email || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || json.error || "Verification failed");
      await loadProfileAndNotes();
      onMergedOrUpdated?.();
      setFeedback({ type: "success", text: "Customer mobile marked as verified." });
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-slate-500 dark:text-slate-400">
        <LoadingText label="Loading" className="font-mono text-xs" />
      </div>
    );
  }

  if (error || !customer) {
    return (
      <div className="p-8 rounded-2xl bg-white dark:bg-navy-900 border border-rose-200 dark:border-rose-900/50 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-rose-500 mx-auto" />
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          {error || "Customer profile unavailable"}
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 text-xs font-semibold"
          >
            Close
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-navy-800">
        {!compactDrawer ? (
          <Link
            href="/app/customers"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#046A38]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Customers</span>
          </Link>
        ) : (
          <Link
            href={`/app/customers/${customer.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#046A38] dark:text-[#C49A46] hover:underline"
          >
            <span>Open Full Profile Page</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        )}

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300">
            ID: {customer.customer_code || customer.id.slice(0, 8)}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              aria-label="Close customer profile"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
            feedback.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
              : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Uncertain Match Merge Confirmation Banner */}
      {customer.pending_merge_candidate && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <p className="font-bold">Possible Duplicate Profile Detected — Confirm Merge?</p>
              <p>
                {customer.pending_merge_candidate.reason} Existing profile:{" "}
                <strong>{customer.pending_merge_candidate.candidate_name}</strong> (
                {customer.pending_merge_candidate.candidate_phone || "No phone"})
              </p>
            </div>
          </div>
          {(memberRole === "OWNER" || permissions.can_manage_merges) && (
            <div className="flex flex-wrap gap-2 pl-6">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleMergeCandidate("merge")}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                Confirm &amp; Merge Profiles
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleMergeCandidate("dismiss")}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-navy-900 border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-900 dark:text-amber-200 disabled:opacity-50"
              >
                Keep Separate
              </button>
            </div>
          )}
        </div>
      )}

      {/* A. CUSTOMER INFORMATION */}
      <div className="p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {customer.photo_url ? (
              <img
                src={customer.photo_url}
                alt={customer.full_name}
                className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-navy-700 shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-[#046A38]/10 text-[#046A38] dark:bg-[#C49A46]/20 dark:text-[#C49A46] font-display font-black text-lg flex items-center justify-center shrink-0">
                {getInitials(customer.full_name)}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                  {customer.full_name}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    customer.is_returning_customer
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                  }`}
                >
                  {customer.is_returning_customer ? (
                    <UserCheck className="w-3 h-3" />
                  ) : (
                    <UserPlus className="w-3 h-3" />
                  )}
                  {customer.customer_label ||
                    (customer.is_returning_customer ? "Returning Customer" : "New Customer")}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                {customer.phone_verified ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                    <ShieldCheck className="w-3 h-3" />
                    Verified Contact
                    {customer.verified_at && (
                      <span className="opacity-75">
                        ({new Date(customer.verified_at).toLocaleDateString("en-IN")})
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300">
                    <ShieldAlert className="w-3 h-3 text-amber-500" />
                    Unverified Mobile
                  </span>
                )}

                {!customer.phone_verified && memberRole === "OWNER" && customer.phone && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={handleOwnerManualVerify}
                    className="text-[11px] font-semibold text-[#046A38] dark:text-[#C49A46] hover:underline disabled:opacity-50"
                  >
                    Mark Verified
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-navy-800 text-xs">
          <div className="flex items-center gap-2">
            <Phone className="w-3.5 h-3.5 text-[#046A38] dark:text-[#C49A46] shrink-0" />
            <span className="text-slate-500">Mobile:</span>
            <a href={`tel:${customer.phone}`} className="font-mono font-bold text-slate-900 dark:text-white hover:underline">
              {customer.phone || "N/A"}
            </a>
          </div>
          <div className="flex items-center gap-2">
            <Mail className="w-3.5 h-3.5 text-[#046A38] dark:text-[#C49A46] shrink-0" />
            <span className="text-slate-500">Email:</span>
            <span className="font-medium text-slate-900 dark:text-white truncate">
              {customer.email || "Not provided"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="text-slate-500">First Visit:</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-white">
              {customer.first_appointment_date || "N/A"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="text-slate-500">Last Visit:</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-white">
              {customer.last_appointment_date || "N/A"}
            </span>
          </div>
          <div className="flex items-center gap-2 sm:col-span-2 text-[11px] text-slate-500">
            <span>Profile Created:</span>
            <span className="font-mono">{formatDateTime(customer.created_at)}</span>
            {verifications.length > 0 && (
              <span className="ml-auto font-mono text-emerald-600 dark:text-emerald-400">
                Method: {verifications[0].verification_method}
              </span>
            )}
          </div>
        </div>

        {/* Tags */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase text-slate-500">
            <Tag className="w-3.5 h-3.5 text-[#046A38] dark:text-[#C49A46]" />
            <span>Customer Tags &amp; Segmentation</span>
            {!hasPremiumCrm && (
              <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] bg-amber-100 text-amber-900 font-bold">
                Premium ₹999
              </span>
            )}
          </div>
          {!hasPremiumCrm ? (
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-amber-900 dark:text-amber-200">
                Customer tagging and segmentation require the Premium plan (₹999/month).
              </span>
              <Link
                href="/app/subscription?plan=business"
                className="px-3 py-1.5 rounded-lg bg-[#046A38] text-white font-semibold text-[11px]"
              >
                Upgrade to Premium
              </Link>
            </div>
          ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {Array.from(new Set([...PRESET_TAGS, ...tagsDraft])).map((tag) => {
              const active = tagsDraft.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  disabled={savingTags}
                  onClick={() => {
                    const next = active ? tagsDraft.filter((t) => t !== tag) : [...tagsDraft, tag];
                    handleSaveTags(next);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-[#046A38] text-white"
                      : "bg-slate-50 dark:bg-navy-800 border border-slate-200 dark:border-navy-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
            <div className="flex items-center gap-1">
              <input
                type="text"
                placeholder="+ Custom tag"
                value={customTagInput}
                onChange={(e) => setCustomTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && customTagInput.trim()) {
                    e.preventDefault();
                    const nextTag = customTagInput.trim();
                    setCustomTagInput("");
                    if (!tagsDraft.includes(nextTag)) {
                      handleSaveTags([...tagsDraft, nextTag]);
                    }
                  }
                }}
                className="w-28 px-2.5 py-1 text-[11px] rounded-full bg-slate-50 dark:bg-navy-800 border border-slate-200 dark:border-navy-700 text-slate-900 dark:text-white"
              />
            </div>
          </div>
          )}
        </div>
      </div>

      {/* B. APPOINTMENT STATISTICS */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="p-3.5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">Total</div>
          <div className="font-display text-xl font-black text-slate-900 dark:text-white mt-0.5">
            {customer.total_appointments ?? 0}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">Upcoming</div>
          <div className="font-display text-xl font-black text-blue-600 dark:text-blue-400 mt-0.5">
            {customer.upcoming_appointments ?? 0}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">Completed</div>
          <div className="font-display text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
            {customer.completed_appointments ?? 0}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
          <div className="text-[10px] font-mono uppercase text-slate-400">Cancelled</div>
          <div className="font-display text-xl font-black text-rose-600 dark:text-rose-400 mt-0.5">
            {customer.cancelled_appointments ?? 0}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 col-span-2 sm:col-span-1">
          <div className="text-[10px] font-mono uppercase text-slate-400">No-Show</div>
          <div className="font-display text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">
            {customer.no_show_appointments ?? 0}
          </div>
        </div>
      </div>

      {/* C. CUSTOMER APPOINTMENT HISTORY */}
      <div className="p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#046A38] dark:text-[#C49A46]" />
            <span>Appointment History ({appointments.length})</span>
          </h3>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "upcoming", label: "Upcoming" },
                { id: "completed", label: "Completed" },
                { id: "cancelled", label: "Cancelled" },
                { id: "no_show", label: "No-Show" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHistoryFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  historyFilter === tab.id
                    ? "bg-[#046A38] text-white"
                    : "bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredAppointments.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No appointments match this filter.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {filteredAppointments.map((apt) => (
              <button
                key={apt.id}
                type="button"
                onClick={() => setSelectedAppt(apt)}
                className="w-full text-left p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 hover:border-[#046A38]/50 transition-colors space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {apt.service_name || "Appointment"}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#C49A46]">
                      ₹{Number(apt.service_price ?? (apt as any).price ?? 0).toLocaleString("en-IN")}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                        apt.status === "COMPLETED"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : apt.status === "CONFIRMED"
                          ? "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                          : apt.status === "CANCELLED"
                          ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                          : apt.status === "NO_SHOW"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                          : "bg-slate-200 text-slate-800 dark:bg-navy-800 dark:text-slate-200"
                      }`}
                    >
                      {apt.status}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <span>
                    {apt.appointment_date} • {(apt.start_time || "").slice(0, 5)}
                    {apt.end_time ? ` - ${apt.end_time.slice(0, 5)}` : ""}
                  </span>
                  <span>Staff: {apt.staff_name || "Unassigned"}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                  <span>Booked: {formatDateTime(apt.created_at)}</span>
                  <span className="text-[#046A38] dark:text-[#C49A46] font-semibold">
                    View Details →
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* D. STAFF PRIVATE NOTES (Strictly Internal) */}
      <div className="p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#046A38] dark:text-[#C49A46]" />
              <span>Staff Private Notes</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Internal staff &amp; owner notes only — never visible to customers or on public pages.
            </p>
          </div>

          {audits.length > 0 && !notesDenied && (
            <button
              type="button"
              onClick={() => setShowAuditLog((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              <History className="w-3 h-3" />
              <span>{showAuditLog ? "Hide Audit Log" : `Audit Log (${audits.length})`}</span>
            </button>
          )}
        </div>

        {notesLoading ? (
          <div className="py-6 text-center text-xs text-slate-400">Loading private notes...</div>
        ) : notesDenied ? (
          notesPlanLocked ? (
            <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Private staff notes &amp; note audit trails are available on the <strong>Premium plan (₹999/month)</strong>.
                </span>
              </div>
              <Link
                href="/app/subscription?plan=business"
                className="px-3.5 py-1.5 rounded-lg bg-[#046A38] text-white font-semibold text-[11px]"
              >
                Upgrade to ₹999 Plan
              </Link>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 text-xs text-slate-500 flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Your staff role does not have permission to access private customer notes.</span>
            </div>
          )
        ) : (
          <>
            {(memberRole === "OWNER" || permissions.can_add_notes) && (
              <form onSubmit={handleAddNote} className="space-y-2.5">
                <textarea
                  rows={2}
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  placeholder="Add an internal note (e.g., prefers morning slots, usually books facial treatment, follow up next visit)..."
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#046A38]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {(memberRole === "OWNER" || permissions.can_view_restricted_notes) ? (
                    <select
                      aria-label="Note visibility"
                      value={newNoteVisibility}
                      onChange={(e) => setNewNoteVisibility(e.target.value as any)}
                      className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <option value="ALL_STAFF">Visible to Authorized Team Staff</option>
                      <option value="OWNER_ONLY">Owner Restricted (Hidden from Staff)</option>
                    </select>
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      Visible to authorized staff &amp; owner
                    </span>
                  )}

                  <button
                    type="submit"
                    disabled={submittingNote || !newNoteText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#043D2E] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {submittingNote ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Add Private Note</span>
                  </button>
                </div>
              </form>
            )}

            {notes.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-400 italic">
                No private notes added for this customer yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {n.author_name}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-navy-800 text-[10px] font-mono uppercase text-slate-600 dark:text-slate-300">
                          {n.author_role}
                        </span>
                        {n.visibility === "OWNER_ONLY" && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                            Restricted
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono">
                        <span>{formatDateTime(n.updated_at || n.created_at)}</span>
                        {n.canEdit && editingNoteId !== n.id && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(n.id);
                              setEditingNoteText(n.content);
                            }}
                            className="inline-flex items-center gap-1 text-[#046A38] dark:text-[#C49A46] font-semibold hover:underline"
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                        )}
                      </div>
                    </div>

                    {editingNoteId === n.id ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={editingNoteText}
                          onChange={(e) => setEditingNoteText(e.target.value)}
                          className="w-full p-2.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-xs"
                        />
                        <div className="flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="px-3 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-navy-800"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingNoteEdit || !editingNoteText.trim()}
                            onClick={() => handleSaveEditedNote(n.id)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#046A38] text-white text-xs font-semibold disabled:opacity-50"
                          >
                            <Save className="w-3 h-3" /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {n.content}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {showAuditLog && audits.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-navy-800 space-y-2">
                <p className="text-[11px] font-mono font-bold uppercase text-slate-400">
                  Private Note Audit Trail
                </p>
                <div className="space-y-1.5 max-h-48 overflow-y-auto text-[11px]">
                  {audits.map((a) => (
                    <div
                      key={a.id}
                      className="p-2 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-navy-800 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        <strong>{a.actor_name}</strong> ({a.actor_role}) {a.action.toLowerCase()} note
                      </span>
                      <span className="font-mono text-slate-400">{formatDateTime(a.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Appointment Details Modal */}
      {selectedAppt && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-navy-800">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-[#C49A46]">
                  Booking Details
                </p>
                <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {selectedAppt.service_name || "Appointment"}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAppt(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs p-3.5 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800">
              <div className="flex justify-between">
                <span className="text-slate-500">Reference</span>
                <span className="font-mono font-bold">#{selectedAppt.booking_reference || selectedAppt.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Date &amp; Time</span>
                <span className="font-mono font-semibold">
                  {selectedAppt.appointment_date} • {(selectedAppt.start_time || "").slice(0, 5)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Staff Member</span>
                <span className="font-semibold">{selectedAppt.staff_name || "Unassigned"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <span className="font-mono font-bold">{selectedAppt.status}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Fee</span>
                <span className="font-mono font-bold text-[#C49A46]">
                  ₹{Number(selectedAppt.service_price ?? (selectedAppt as any).price ?? 0).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Booked On</span>
                <span className="font-mono">{formatDateTime(selectedAppt.created_at)}</span>
              </div>
              {selectedAppt.cancellation_reason && (
                <div className="pt-2 border-t border-slate-200 dark:border-navy-800 text-rose-600 dark:text-rose-300">
                  <strong>Cancellation Reason:</strong> {selectedAppt.cancellation_reason}
                </div>
              )}
              {selectedAppt.customer_notes && (
                <div className="pt-2 border-t border-slate-200 dark:border-navy-800 text-slate-600 dark:text-slate-300">
                  <strong>Booking Note:</strong> {selectedAppt.customer_notes}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
