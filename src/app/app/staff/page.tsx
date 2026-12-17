"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useState, useEffect } from "react";
import {
  UserCheck,
  Plus,
  Edit2,
  Trash2,
  Mail,
  Phone,
  Loader2,
  AlertCircle,
  Save,
  X,
  Shield,
} from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";
import { Staff, Business } from "@/types/database";
import { getUserPersonalBusiness } from "@/lib/auth/userBusiness";
import type { PlanEntitlements } from "@/lib/subscription/planEntitlements";
import { useRandomExample } from "@/lib/examplePlaceholders";

export default function StaffManagementPage() {
  const randomExample = useRandomExample();
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [staffPerfMap, setStaffPerfMap] = useState<
    Record<string, { totalAppointments: number; completed: number; revenue: number }>
  >({});
  const [business, setBusiness] = useState<Business | null>(null);
  const [entitlements, setEntitlements] = useState<PlanEntitlements | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);

  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formRole, setFormRole] = useState("Specialist");
  const [formActive, setFormActive] = useState(true);
  const [formWeeklyHours, setFormWeeklyHours] = useState<Record<string, { is_open: boolean; open_time: string; close_time: string }>>({
    "1": { is_open: true, open_time: "09:00", close_time: "19:00" },
    "2": { is_open: true, open_time: "09:00", close_time: "19:00" },
    "3": { is_open: true, open_time: "09:00", close_time: "19:00" },
    "4": { is_open: true, open_time: "09:00", close_time: "19:00" },
    "5": { is_open: true, open_time: "09:00", close_time: "19:00" },
    "6": { is_open: true, open_time: "09:00", close_time: "19:00" },
    "0": { is_open: false, open_time: "09:00", close_time: "19:00" },
  });
  const [formBreaks, setFormBreaks] = useState<Array<{ start_time: string; end_time: string }>>([]);
  const [formLeaveDates, setFormLeaveDates] = useState<string[]>([]);
  const [newLeaveDate, setNewLeaveDate] = useState("");
  const [formPartialLeaves, setFormPartialLeaves] = useState<Array<{ date: string; start_time: string; end_time: string; reason?: string; is_active?: boolean }>>([]);
  const [formUnavailablePeriods, setFormUnavailablePeriods] = useState<Array<{ date: string; start_time: string; end_time: string; reason?: string; is_active?: boolean }>>([]);
  const [formServiceIds, setFormServiceIds] = useState<string[]>([]);
  const [servicesList, setServicesList] = useState<Array<{ id: string; name: string }>>([]);
  const [formPermissions, setFormPermissions] = useState({
    can_view_customers: true,
    can_view_all_notes: true,
    can_add_notes: true,
    can_edit_own_notes: true,
    can_view_restricted_notes: false,
  });
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const loadStaff = async () => {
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
        const userCtx = await getUserPersonalBusiness(db, uid, auth?.currentUser?.email);
        if (userCtx.entitlements) {
          setEntitlements(userCtx.entitlements);
        }

        let activeBusId = userCtx.business?.id || "";
        if (userCtx.business) {
          setBusiness(userCtx.business);
        } else {
          // Strict Privacy: Do not leak another user's staff roster
          setBusiness(null);
          setStaffList([]);
          setLoading(false);
          return;
        }

        if (activeBusId) {
          try {
            const staffSnap = await getDocs(
              query(collection(db, "staff"), where("business_id", "==", activeBusId))
            );
            const list = staffSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as Staff[];
            list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
            setStaffList(list);
          } catch {
            const staffRes = await authFetch("/api/staff", { cache: "no-store" }).catch(() => null);
            if (staffRes?.ok) {
              const sJson = await staffRes.json().catch(() => null);
              if (Array.isArray(sJson?.staff)) {
                setStaffList(sJson.staff);
              }
            }
          }

          if (userCtx.entitlements?.features?.staffWorkloadReports) {
            authFetch(`/api/analytics/report?businessId=${encodeURIComponent(activeBusId)}&range=ALL_TIME`, {
              cache: "no-store",
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (Array.isArray(d?.staffPerformance)) {
                  const map: Record<string, { totalAppointments: number; completed: number; revenue: number }> = {};
                  for (const sp of d.staffPerformance) {
                    map[sp.staffId] = {
                      totalAppointments: sp.totalAppointments || 0,
                      completed: sp.completed || 0,
                      revenue: sp.revenue || 0,
                    };
                  }
                  setStaffPerfMap(map);
                }
              })
              .catch(() => {});
          }
        }
      }
    } catch (e) {
      console.error("Error loading staff:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStaff();
    authFetch("/api/service")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.services)) {
          setServicesList(d.services.map((s: any) => ({ id: s.id, name: s.name || "Service" })));
        }
      })
      .catch(() => {});
  }, []);

  const openAddModal = () => {
    setEditingStaff(null);
    setFormName("");
    setFormEmail("");
    setFormPhone("");
    setFormRole("Specialist");
    setFormActive(true);
    setFormPermissions({
      can_view_customers: true,
      can_view_all_notes: true,
      can_add_notes: true,
      can_edit_own_notes: true,
      can_view_restricted_notes: false,
    });
    setErrorMsg("");
    setModalOpen(true);
  };

  const openEditModal = (s: Staff) => {
    setEditingStaff(s);
    setFormName(s.name || "");
    setFormEmail(s.email || "");
    setFormPhone(s.phone || "");
    setFormRole((s as any).role || "Specialist");
    setFormActive(s.is_active !== false);
    const sAny = s as any;
    setFormWeeklyHours(
      sAny.weekly_hours || {
        "1": { is_open: true, open_time: "09:00", close_time: "19:00" },
        "2": { is_open: true, open_time: "09:00", close_time: "19:00" },
        "3": { is_open: true, open_time: "09:00", close_time: "19:00" },
        "4": { is_open: true, open_time: "09:00", close_time: "19:00" },
        "5": { is_open: true, open_time: "09:00", close_time: "19:00" },
        "6": { is_open: true, open_time: "09:00", close_time: "19:00" },
        "0": { is_open: false, open_time: "09:00", close_time: "19:00" },
      }
    );
    setFormBreaks(Array.isArray(sAny.breaks) ? sAny.breaks : []);
    setFormLeaveDates(Array.isArray(sAny.leave_dates) ? sAny.leave_dates : []);
    setFormPartialLeaves(Array.isArray(sAny.partial_leaves) ? sAny.partial_leaves : []);
    setFormUnavailablePeriods(Array.isArray(sAny.unavailable_periods) ? sAny.unavailable_periods : []);
    setFormServiceIds(Array.isArray(sAny.service_ids) ? sAny.service_ids : []);
    const p = s.permissions || {};
    setFormPermissions({
      can_view_customers: p.can_view_customers !== false,
      can_view_all_notes: p.can_view_all_notes !== false,
      can_add_notes: p.can_add_notes !== false,
      can_edit_own_notes: p.can_edit_own_notes !== false,
      can_view_restricted_notes: p.can_view_restricted_notes === true,
    });
    setErrorMsg("");
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !business?.id) return;

    setSaving(true);
    setErrorMsg("");

    try {
      const payload = {
        business_id: business.id,
        name: formName.trim(),
        email: formEmail.trim().toLowerCase(),
        phone: formPhone.trim(),
        role: formRole.trim(),
        is_active: formActive,
        permissions: formPermissions,
        weekly_hours: formWeeklyHours,
        breaks: formBreaks,
        leave_dates: formLeaveDates,
        partial_leaves: formPartialLeaves,
        unavailable_periods: formUnavailablePeriods,
        service_ids: formServiceIds,
      };

      let res: Response;
      if (editingStaff?.id) {
        res = await authFetch(`/api/staff/${editingStaff.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        res = await authFetch("/api/staff", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to save staff record.");
      }

      setModalOpen(false);
      await loadStaff();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to save staff record.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to remove this staff member?")) return;
    try {
      const res = await authFetch(`/api/staff/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to delete staff member.");
      setStaffList((prev) => prev.filter((s) => s.id !== id));
    } catch (e: any) {
      alert(e.message || "Error deleting staff");
    }
  };

  const handleToggleActive = async (s: Staff) => {
    try {
      const nextActive = !s.is_active;
      const res = await authFetch(`/api/staff/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to update staff status.");

      setStaffList((prev) =>
        prev.map((item) => (item.id === s.id ? { ...item, is_active: nextActive } : item))
      );
    } catch (e: any) {
      console.error("Error toggling active status:", e);
      alert(e.message || "Error toggling staff status.");
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[500px] text-navy-600">
        <LoadingText label="Loading" className="font-mono text-xs" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-navy-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-black uppercase text-navy-950">
            Staff & Employee Roster
          </h1>
          <p className="text-xs sm:text-sm text-navy-600 mt-1">
            Automated load-balancing dispatch • {staffList.length}
            {entitlements?.maxStaff ? ` / ${entitlements.maxStaff}` : ""} team members
            {entitlements?.planLabel ? ` (${entitlements.planLabel} Unlocked)` : ""}
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="px-5 py-2.5 rounded-xl bg-gold-400 hover:brightness-110 text-navy-950 text-xs font-mono font-bold shadow-gold flex items-center gap-2 self-start md:self-auto transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Add Team Member</span>
        </button>
      </div>

      {/* Staff Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {staffList.length === 0 ? (
          <div className="col-span-full p-12 text-center text-navy-500 rounded-3xl bg-white border border-navy-200 space-y-3">
            <UserCheck className="w-8 h-8 mx-auto text-navy-300" />
            <p className="text-sm font-semibold">No staff members enrolled yet.</p>
            <p className="text-xs">Add employees so the booking engine can assign incoming appointments.</p>
            <button
              onClick={openAddModal}
              className="mt-2 px-4 py-2 rounded-xl bg-navy-950 text-gold-400 text-xs font-mono font-bold"
            >
              + Add First Member
            </button>
          </div>
        ) : (
          staffList.map((s) => (
            <div
              key={s.id}
              className={`p-6 rounded-3xl bg-white border transition-all flex flex-col justify-between space-y-4 ${
                s.is_active !== false
                  ? "border-navy-200 shadow-sm hover:border-gold-400"
                  : "border-navy-200 opacity-60 bg-navy-50/50"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-2xl bg-navy-950 text-gold-400 font-bold flex items-center justify-center text-sm">
                    {(s.name || "S")[0].toUpperCase()}
                  </div>
                  <button
                    onClick={() => handleToggleActive(s)}
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      s.is_active !== false
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-navy-100 text-navy-600"
                    }`}
                  >
                    {s.is_active !== false ? "Active for Booking" : "On Leave / Inactive"}
                  </button>
                </div>

                <div>
                  <h3 className="font-display font-bold text-base text-navy-950">{s.name}</h3>
                  <div className="text-xs font-mono text-gold-700 font-semibold">
                    {(s as any).role || "Specialist"}
                  </div>
                </div>

                <div className="space-y-1 pt-2 border-t border-navy-100 text-xs text-navy-600">
                  {s.email && (
                    <div className="flex items-center gap-2 truncate">
                      <Mail className="w-3.5 h-3.5 text-navy-400 shrink-0" />
                      <span className="truncate">{s.email}</span>
                    </div>
                  )}
                  {s.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-navy-400 shrink-0" />
                      <span>{s.phone}</span>
                    </div>
                  )}
                  {entitlements?.features?.staffWorkloadReports && staffPerfMap[s.id] && (
                    <div className="pt-2 mt-2 border-t border-navy-100 grid grid-cols-3 gap-1.5 text-[10px] font-mono">
                      <div className="p-1.5 rounded-lg bg-navy-50 text-center">
                        <div className="text-navy-400">BOOKED</div>
                        <div className="font-bold text-navy-950">{staffPerfMap[s.id].totalAppointments}</div>
                      </div>
                      <div className="p-1.5 rounded-lg bg-emerald-50 text-center">
                        <div className="text-emerald-600">DONE</div>
                        <div className="font-bold text-emerald-800">{staffPerfMap[s.id].completed}</div>
                      </div>
                      <div className="p-1.5 rounded-lg bg-amber-50 text-center">
                        <div className="text-amber-700">VALUE</div>
                        <div className="font-bold text-amber-900">₹{staffPerfMap[s.id].revenue.toLocaleString("en-IN")}</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-navy-100 flex items-center justify-between">
                <button
                  onClick={() => openEditModal(s)}
                  className="font-mono text-xs font-bold text-navy-700 hover:text-navy-950 flex items-center gap-1"
                >
                  <Edit2 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  onClick={() => handleDelete(s.id)}
                  className="font-mono text-xs text-red-600 hover:text-red-800 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Staff Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-lg p-6 sm:p-8 rounded-3xl bg-white border border-navy-200 shadow-xl space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-navy-100">
              <h2 className="font-display text-xl font-black uppercase text-navy-950">
                {editingStaff ? "Edit Staff Member" : "Add Team Member"}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-xl text-navy-400 hover:text-navy-950 hover:bg-navy-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-navy-600 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder={`e.g. ${randomExample.staffName}`}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-4 py-2.5 text-xs bg-navy-50/50 border border-navy-200 rounded-xl text-navy-950 focus:outline-none focus:border-gold-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-navy-600 mb-1">
                    Role / Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Lead Stylist"
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                    className="w-full px-4 py-2.5 text-xs bg-navy-50/50 border border-navy-200 rounded-xl text-navy-950 focus:outline-none focus:border-gold-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-navy-600 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    placeholder={`e.g. ${randomExample.phone}`}
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full px-4 py-2.5 text-xs bg-navy-50/50 border border-navy-200 rounded-xl text-navy-950 focus:outline-none focus:border-gold-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-navy-600 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  placeholder="staff@business.com"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  className="w-full px-4 py-2.5 text-xs bg-navy-50/50 border border-navy-200 rounded-xl text-navy-950 focus:outline-none focus:border-gold-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="staffActiveCheck"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="rounded text-gold-500 focus:ring-gold-400"
                />
                <label htmlFor="staffActiveCheck" className="text-xs text-navy-700 font-medium">
                  Staff member is on-duty and eligible for automated appointment assignment
                </label>
              </div>

              <div className="p-3.5 rounded-2xl bg-navy-50/70 border border-navy-100 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-navy-700">
                  <Shield className="w-3.5 h-3.5 text-gold-600" />
                  <span>Customer CRM &amp; Private Notes Permissions</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-navy-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formPermissions.can_view_customers}
                      onChange={(e) =>
                        setFormPermissions((p) => ({ ...p, can_view_customers: e.target.checked }))
                      }
                    />
                    <span>View Customer Profiles</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formPermissions.can_view_all_notes}
                      onChange={(e) =>
                        setFormPermissions((p) => ({ ...p, can_view_all_notes: e.target.checked }))
                      }
                    />
                    <span>View Team Private Notes</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formPermissions.can_add_notes}
                      onChange={(e) =>
                        setFormPermissions((p) => ({ ...p, can_add_notes: e.target.checked }))
                      }
                    />
                    <span>Add Private Notes</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formPermissions.can_edit_own_notes}
                      onChange={(e) =>
                        setFormPermissions((p) => ({ ...p, can_edit_own_notes: e.target.checked }))
                      }
                    />
                    <span>Edit Own Notes</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={formPermissions.can_view_restricted_notes}
                      onChange={(e) =>
                        setFormPermissions((p) => ({
                          ...p,
                          can_view_restricted_notes: e.target.checked,
                        }))
                      }
                    />
                    <span>Access Owner-Restricted Private Notes</span>
                  </label>
                </div>
              </div>

              {/* Schedule & Leave Controls */}
              <div className="pt-4 border-t border-navy-100 space-y-4">
                <div className="text-xs font-mono font-bold uppercase tracking-wider text-navy-700">
                  Weekly Schedule, Breaks & Leave
                </div>

                {/* Weekly Hours */}
                <div className="space-y-1.5">
                  {[
                    ["1", "Mon"],
                    ["2", "Tue"],
                    ["3", "Wed"],
                    ["4", "Thu"],
                    ["5", "Fri"],
                    ["6", "Sat"],
                    ["0", "Sun"],
                  ].map(([dayKey, label]) => {
                    const d = formWeeklyHours[dayKey] || { is_open: true, open_time: "09:00", close_time: "19:00" };
                    return (
                      <div key={dayKey} className="flex flex-wrap items-center gap-2 text-xs">
                        <label className="w-16 flex items-center gap-1.5 font-medium">
                          <input
                            type="checkbox"
                            checked={d.is_open !== false}
                            onChange={(e) =>
                              setFormWeeklyHours((prev) => ({
                                ...prev,
                                [dayKey]: { ...d, is_open: e.target.checked },
                              }))
                            }
                          />
                          <span>{label}</span>
                        </label>
                        {d.is_open !== false && (
                          <>
                            <input
                              type="time"
                              value={d.open_time || "09:00"}
                              onChange={(e) =>
                                setFormWeeklyHours((prev) => ({
                                  ...prev,
                                  [dayKey]: { ...d, open_time: e.target.value },
                                }))
                              }
                              className="px-2 py-1 rounded border text-xs"
                            />
                            <span>–</span>
                            <input
                              type="time"
                              value={d.close_time || "19:00"}
                              onChange={(e) =>
                                setFormWeeklyHours((prev) => ({
                                  ...prev,
                                  [dayKey]: { ...d, close_time: e.target.value },
                                }))
                              }
                              className="px-2 py-1 rounded border text-xs"
                            />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Breaks */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Daily Breaks</span>
                    <button
                      type="button"
                      onClick={() => setFormBreaks((prev) => [...prev, { start_time: "13:00", end_time: "14:00" }])}
                      className="px-2 py-1 rounded border text-[11px] hover:bg-navy-50"
                    >
                      + Add Break
                    </button>
                  </div>
                  {formBreaks.map((b, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs">
                      <input
                        type="time"
                        value={b.start_time}
                        onChange={(e) =>
                          setFormBreaks((prev) => prev.map((x, i) => (i === idx ? { ...x, start_time: e.target.value } : x)))
                        }
                        className="px-2 py-1 rounded border"
                      />
                      <span>–</span>
                      <input
                        type="time"
                        value={b.end_time}
                        onChange={(e) =>
                          setFormBreaks((prev) => prev.map((x, i) => (i === idx ? { ...x, end_time: e.target.value } : x)))
                        }
                        className="px-2 py-1 rounded border"
                      />
                      <button
                        type="button"
                        onClick={() => setFormBreaks((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-600 text-[11px]"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>

                {/* Full-Day Leave */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold">Full-Day Leave Dates</div>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={newLeaveDate}
                      onChange={(e) => setNewLeaveDate(e.target.value)}
                      className="px-2 py-1 rounded border text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (newLeaveDate && !formLeaveDates.includes(newLeaveDate)) {
                          setFormLeaveDates((prev) => [...prev, newLeaveDate]);
                          setNewLeaveDate("");
                        }
                      }}
                      className="px-2.5 py-1 rounded border text-xs hover:bg-navy-50"
                    >
                      Add Leave
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {formLeaveDates.map((d) => (
                      <span key={d} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px]">
                        {d}
                        <button
                          type="button"
                          onClick={() => setFormLeaveDates((prev) => prev.filter((x) => x !== d))}
                          className="text-red-600 font-bold"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Partial-Day Leave */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Partial-Day Leave / Unavailable Periods</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFormPartialLeaves((prev) => [
                          ...prev,
                          { date: new Date().toISOString().slice(0, 10), start_time: "14:00", end_time: "16:00", reason: "", is_active: true },
                        ])
                      }
                      className="px-2 py-1 rounded border text-[11px] hover:bg-navy-50"
                    >
                      + Add Partial Leave
                    </button>
                  </div>
                  {formPartialLeaves.map((pl, idx) => (
                    <div key={idx} className="flex flex-wrap items-center gap-2 text-xs">
                      <input
                        type="date"
                        value={pl.date}
                        onChange={(e) =>
                          setFormPartialLeaves((prev) => prev.map((x, i) => (i === idx ? { ...x, date: e.target.value } : x)))
                        }
                        className="px-2 py-1 rounded border"
                      />
                      <input
                        type="time"
                        value={pl.start_time}
                        onChange={(e) =>
                          setFormPartialLeaves((prev) => prev.map((x, i) => (i === idx ? { ...x, start_time: e.target.value } : x)))
                        }
                        className="px-2 py-1 rounded border"
                      />
                      <span>–</span>
                      <input
                        type="time"
                        value={pl.end_time}
                        onChange={(e) =>
                          setFormPartialLeaves((prev) => prev.map((x, i) => (i === idx ? { ...x, end_time: e.target.value } : x)))
                        }
                        className="px-2 py-1 rounded border"
                      />
                      <button
                        type="button"
                        onClick={() => setFormPartialLeaves((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-600 text-[11px]"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                {/* Assigned Services */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold">Assigned Services (leave all unchecked for all services)</div>
                  {servicesList.length === 0 ? (
                    <p className="text-[11px] text-navy-500">No services found for this business.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                      {servicesList.map((srv) => {
                        const checked = formServiceIds.includes(srv.id);
                        return (
                          <label key={srv.id} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setFormServiceIds((prev) =>
                                  e.target.checked ? [...prev, srv.id] : prev.filter((id) => id !== srv.id)
                                );
                              }}
                            />
                            <span className="truncate">{srv.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-navy-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-mono text-navy-600 hover:bg-navy-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-xl bg-gold-400 hover:brightness-110 text-navy-950 text-xs font-mono font-bold shadow-gold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? "Saving to Firestore..." : "Save Member"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
