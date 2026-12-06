"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  UserPlus,
  Search,
  Phone,
  CheckCircle2,
  AlertCircle,
  WifiOff,
  RefreshCw,
  ChevronRight,
  Users,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import { CustomerProfileView } from "@/components/customers/CustomerProfileView";
import { useRandomExample } from "@/lib/examplePlaceholders";

interface WalkInCustomerRecord {
  id: string;
  customer_code?: string;
  full_name: string;
  phone: string;
  normalized_phone?: string;
  total_appointments?: number;
  upcoming_appointments?: number;
  completed_appointments?: number;
  is_returning_customer?: boolean;
  customer_label?: string;
  offlinePending?: boolean;
}

interface OfflineWalkInDraft {
  localId: string;
  businessId: string;
  full_name: string;
  phone: string;
  normalized_phone: string;
  created_at: string;
}

function normalizePhone10(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

export function WalkInCustomerQuickBar({
  businessId,
}: {
  businessId?: string | null;
}) {
  const randomExample = useRandomExample();
  const [customers, setCustomers] = useState<WalkInCustomerRecord[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<OfflineWalkInDraft[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [syncing, setSyncing] = useState(false);

  // Add Walk-In Form state (Name + Mobile only)
  const [showAddForm, setShowAddForm] = useState(false);
  const [walkInName, setWalkInName] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "offline" | "existing" | "error";
    text: string;
  } | null>(null);

  // Search & Profile Drawer
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  const cacheKey = businessId ? `visroslot_offline_customers_${businessId}` : "";
  const queueKey = businessId ? `visroslot_offline_customers_queue_${businessId}` : "";

  const loadLocalCacheAndQueue = useCallback(() => {
    if (typeof window === "undefined" || !businessId) return;
    try {
      const rawCache = window.localStorage.getItem(cacheKey);
      if (rawCache) {
        const parsed = JSON.parse(rawCache);
        if (Array.isArray(parsed)) setCustomers(parsed);
      }
      const rawQueue = window.localStorage.getItem(queueKey);
      if (rawQueue) {
        const parsedQ = JSON.parse(rawQueue);
        if (Array.isArray(parsedQ)) setOfflineQueue(parsedQ);
      }
    } catch {}
  }, [businessId, cacheKey, queueKey]);

  const fetchCustomersOnline = useCallback(async () => {
    if (!businessId || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    try {
      const res = await authFetch(
        `/api/customers?businessId=${encodeURIComponent(businessId)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.customers)) {
        setCustomers(data.customers);
        try {
          window.localStorage.setItem(cacheKey, JSON.stringify(data.customers));
        } catch {}
      }
    } catch {}
  }, [businessId, cacheKey]);

  const syncOfflineQueue = useCallback(async () => {
    if (!businessId || typeof navigator === "undefined" || !navigator.onLine || !queueKey) return;
    let queue: OfflineWalkInDraft[] = [];
    try {
      const raw = window.localStorage.getItem(queueKey);
      queue = raw ? JSON.parse(raw) : [];
    } catch {
      queue = [];
    }
    if (!Array.isArray(queue) || queue.length === 0) return;

    setSyncing(true);
    const remaining: OfflineWalkInDraft[] = [];
    let syncedCount = 0;

    for (const item of queue) {
      try {
        const res = await authFetch("/api/customers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            businessId: item.businessId || businessId,
            full_name: item.full_name,
            phone: item.phone,
          }),
        });
        if (res.ok) {
          syncedCount++;
        } else {
          remaining.push(item);
        }
      } catch {
        remaining.push(item);
      }
    }

    try {
      window.localStorage.setItem(queueKey, JSON.stringify(remaining));
    } catch {}
    setOfflineQueue(remaining);
    setSyncing(false);

    if (syncedCount > 0) {
      setNotice({
        type: "success",
        text: `Synced ${syncedCount} offline customer record${syncedCount > 1 ? "s" : ""} online cleanly.`,
      });
      await fetchCustomersOnline();
    }
  }, [businessId, queueKey, fetchCustomersOnline]);

  useEffect(() => {
    loadLocalCacheAndQueue();
    fetchCustomersOnline();
    syncOfflineQueue();

    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [loadLocalCacheAndQueue, fetchCustomersOnline, syncOfflineQueue]);

  const combinedCustomers = useMemo(() => {
    const knownPhones = new Set(
      customers
        .map((c) => normalizePhone10(c.normalized_phone || c.phone))
        .filter(Boolean)
    );
    const pendingMapped: WalkInCustomerRecord[] = offlineQueue
      .filter((q) => !knownPhones.has(normalizePhone10(q.normalized_phone || q.phone)))
      .map((q) => ({
        id: q.localId,
        customer_code: "OFFLINE",
        full_name: q.full_name,
        phone: q.phone,
        normalized_phone: q.normalized_phone,
        total_appointments: 0,
        upcoming_appointments: 0,
        completed_appointments: 0,
        customer_label: "New Customer (Offline)",
        offlinePending: true,
      }));
    return [...pendingMapped, ...customers];
  }, [customers, offlineQueue]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    const q10 = qDigits.length >= 10 ? qDigits.slice(-10) : qDigits;
    if (!q) return [];
    return combinedCustomers
      .filter((c) => {
        const nameMatch = (c.full_name || "").toLowerCase().includes(q);
        const pDigits = (c.phone || "").replace(/\D/g, "");
        const p10 = normalizePhone10(c.phone);
        const phoneMatch =
          (c.phone || "").toLowerCase().includes(q) ||
          (qDigits.length >= 3 && (pDigits.includes(qDigits) || (q10.length >= 3 && p10.includes(q10))));
        const idMatch = (c.customer_code || "").toLowerCase().includes(q);
        return nameMatch || phoneMatch || idMatch;
      })
      .slice(0, 8);
  }, [combinedCustomers, searchQuery]);

  const handleSaveWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || saving) return;

    const cleanName = walkInName.trim();
    const cleanPhone = walkInPhone.trim();
    const normPhone = normalizePhone10(cleanPhone);

    if (cleanName.length < 2) {
      setNotice({ type: "error", text: "Please enter the customer's name." });
      return;
    }
    if (normPhone.length < 10) {
      setNotice({ type: "error", text: "Please enter a valid 10-digit mobile number." });
      return;
    }

    setSaving(true);
    setNotice(null);

    const saveOfflineFallback = () => {
      const existingCached = combinedCustomers.find(
        (c) => normalizePhone10(c.normalized_phone || c.phone) === normPhone
      );
      if (existingCached) {
        setShowAddForm(false);
        setWalkInName("");
        setWalkInPhone("");
        setSearchQuery(existingCached.phone || cleanPhone);
        if (!existingCached.offlinePending) {
          setSelectedCustomerId(existingCached.id);
        }
        setNotice({
          type: "existing",
          text: `Mobile ${cleanPhone} is already registered for ${existingCached.full_name} — showing existing record (no duplicate created).`,
        });
        return;
      }

      const draft: OfflineWalkInDraft = {
        localId: `offline_${Date.now()}`,
        businessId,
        full_name: cleanName,
        phone: `+91 ${normPhone.slice(0, 5)} ${normPhone.slice(5)}`,
        normalized_phone: normPhone,
        created_at: new Date().toISOString(),
      };
      const nextQ = [draft, ...offlineQueue];
      setOfflineQueue(nextQ);
      try {
        window.localStorage.setItem(queueKey, JSON.stringify(nextQ));
      } catch {}
      setShowAddForm(false);
      setWalkInName("");
      setWalkInPhone("");
      setSearchQuery(normPhone);
      setNotice({
        type: "offline",
        text: `Saved ${cleanName} (${cleanPhone}) offline. It will sync online automatically when connected.`,
      });
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      saveOfflineFallback();
      setSaving(false);
      return;
    }

    try {
      const res = await authFetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId,
          full_name: cleanName,
          phone: cleanPhone,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status >= 500) {
          saveOfflineFallback();
          return;
        }
        throw new Error(data.message || data.error || "Unable to save customer.");
      }

      await fetchCustomersOnline();
      setShowAddForm(false);
      setWalkInName("");
      setWalkInPhone("");
      if (data.customer?.id) {
        setSelectedCustomerId(data.customer.id);
      }
      setNotice({
        type: data.alreadyExists ? "existing" : "success",
        text: data.alreadyExists
          ? `Registered mobile number found (${data.customer?.full_name || cleanName}) — opened existing account without recreating profile.`
          : `Saved ${cleanName} (${cleanPhone}). Future online bookings with this mobile number will show in this same account.`,
      });
    } catch {
      saveOfflineFallback();
    } finally {
      setSaving(false);
    }
  };

  if (!businessId) return null;

  return (
    <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#202923] dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
              <span>Shop Walk-In &amp; Customer Lookup</span>
            </h2>
            {!isOnline && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                <WifiOff className="w-3 h-3" />
                Offline Mode
              </span>
            )}
            {offlineQueue.length > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                disabled={syncing || !isOnline}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 hover:bg-amber-200 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`} />
                <span>{offlineQueue.length} Pending Sync</span>
              </button>
            )}
          </div>
          <p className="text-xs text-[#66736A] dark:text-navy-400 mt-0.5">
            Save a new shop customer by Name &amp; Mobile Number (works offline &amp; online), or search any registered mobile number/name to view all booking records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setShowAddForm((v) => !v);
            }}
            className="px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{showAddForm ? "Close Form" : "+ Add New Customer"}</span>
          </button>
          <Link
            href="/app/customers"
            className="px-3.5 py-2 rounded-xl border border-[#E8EDE9] dark:border-navy-700 text-xs font-semibold text-[#202923] dark:text-white hover:bg-slate-50 dark:hover:bg-navy-800"
          >
            All Customers ({combinedCustomers.length})
          </Link>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            notice.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : notice.type === "offline" || notice.type === "existing"
              ? "bg-amber-50 border-amber-200 text-amber-900"
              : "bg-emerald-50 border-emerald-200 text-emerald-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleSaveWalkIn}
          className="p-4 rounded-xl bg-[#F8FAF8] dark:bg-navy-950 border border-[#E8EDE9] dark:border-navy-800 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-mono font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
              Customer Name
            </label>
            <input
              type="text"
              required
              placeholder={`e.g. ${randomExample.name}`}
              value={walkInName}
              onChange={(e) => setWalkInName(e.target.value)}
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-700 text-[#202923] dark:text-white focus:outline-none focus:border-[#046A38]"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-mono font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
              Mobile Number
            </label>
            <input
              type="tel"
              required
              placeholder={`e.g. ${randomExample.phone}`}
              value={walkInPhone}
              onChange={(e) => setWalkInPhone(e.target.value)}
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-700 text-[#202923] dark:text-white focus:outline-none focus:border-[#046A38]"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2 px-4 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      )}

      {/* Search by Mobile Number or Name */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          placeholder="Search registered customer by mobile number or name to view all booking records..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-10 py-2.5 text-xs rounded-xl bg-[#F8FAF8] dark:bg-navy-950 border border-[#E8EDE9] dark:border-navy-700 text-[#202923] dark:text-white focus:outline-none focus:border-[#046A38]"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            aria-label="Clear customer search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {searchQuery.trim() && (
        <div className="space-y-2">
          {filteredMatches.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#F8FAF8] dark:bg-navy-950 border border-[#E8EDE9] dark:border-navy-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>No customer found matching &ldquo;{searchQuery}&rdquo;.</span>
              <button
                type="button"
                onClick={() => {
                  const isDigits = /^\+?\d[\d\s-]{4,}$/.test(searchQuery.trim());
                  setWalkInPhone(isDigits ? searchQuery.trim() : "");
                  setWalkInName(!isDigits ? searchQuery.trim() : "");
                  setShowAddForm(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#046A38] text-white font-semibold text-[11px] cursor-pointer"
              >
                + Add &ldquo;{searchQuery.trim()}&rdquo; as Walk-In Customer
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E8EDE9] dark:divide-navy-800 rounded-xl border border-[#E8EDE9] dark:border-navy-800 overflow-hidden">
              {filteredMatches.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    if (!c.offlinePending) {
                      setSelectedCustomerId(c.id);
                    }
                  }}
                  className="w-full p-3.5 text-left bg-white dark:bg-navy-900 hover:bg-[#F8FAF8] dark:hover:bg-navy-800 flex flex-wrap items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-[#202923] dark:text-white">
                        {c.full_name}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {c.customer_code}
                      </span>
                      {c.offlinePending && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                          Saved Offline
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-[#66736A] dark:text-navy-300 flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-[#046A38]" />
                      <span>{c.phone}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-[#046A38] font-mono font-bold text-[11px]">
                      {c.total_appointments ?? 0} total ({c.upcoming_appointments ?? 0} upcoming)
                    </span>
                    {!c.offlinePending && (
                      <span className="text-[#046A38] font-semibold inline-flex items-center gap-0.5 text-[11px]">
                        <span>View Records</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Customer All-Records Drawer Modal */}
      {selectedCustomerId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 p-4 sm:p-6 shadow-2xl">
            <CustomerProfileView
              customerId={selectedCustomerId}
              compactDrawer={true}
              onClose={() => setSelectedCustomerId(null)}
              onMergedOrUpdated={fetchCustomersOnline}
            />
          </div>
        </div>
      )}
    </div>
  );
}
