"use client";

import React, { useEffect, useState } from "react";

export interface AvailableSlotItem {
  startTime: string;
  endTime: string;
  formattedTime: string;
  remainingSpots?: number;
  maxCapacity?: number;
  statusLabel?: string;
}

interface AvailableSlotsPickerProps {
  businessId?: string | null;
  date?: string | null;
  serviceId?: string | null;
  serviceDuration?: number | null;
  staffId?: string | null;
  excludeAppointmentId?: string | null;
  selectedStartTime?: string | null;
  onSelectSlot: (slot: { startTime: string; endTime: string }) => void;
}

function getReasonMessage(reason?: string | null): string {
  if (!reason) return "No open slots found for this date. You can still set a custom time below.";
  if (reason === "PAST_DATE") {
    return "Selected date is in the past. Choose today or a future date to view open slots, or set a custom time below.";
  }
  if (reason === "BEYOND_ADVANCE_LIMIT") {
    return "Selected date is beyond the online advance booking window, or set a custom time below.";
  }
  return `${reason} You can still enter a custom time below.`;
}

export function AvailableSlotsPicker({
  businessId,
  date,
  serviceId,
  serviceDuration,
  staffId,
  excludeAppointmentId,
  selectedStartTime,
  onSelectSlot,
}: AvailableSlotsPickerProps) {
  const [loading, setLoading] = useState(false);
  const [slots, setSlots] = useState<AvailableSlotItem[]>([]);
  const [reason, setReason] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!businessId || !date) {
      setSlots([]);
      setReason(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    async function loadSlots() {
      setLoading(true);
      setErrorMsg(null);
      setReason(null);
      try {
        const params = new URLSearchParams();
        params.set("businessId", String(businessId));
        params.set("date", String(date));
        if (serviceId) params.set("serviceId", String(serviceId));
        if (serviceDuration && serviceDuration > 0) {
          params.set("serviceDuration", String(serviceDuration));
        }
        if (staffId) params.set("staffId", String(staffId));
        if (excludeAppointmentId) {
          params.set("excludeAppointmentId", String(excludeAppointmentId));
        }

        const res = await fetch(`/api/book/slots?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;

        if (!res.ok) {
          setSlots([]);
          setErrorMsg(json.message || json.error || "Unable to fetch available slots.");
          return;
        }

        setSlots(Array.isArray(json.slots) ? json.slots : []);
        setReason(json.reason || null);
      } catch (err: any) {
        if (!cancelled && err?.name !== "AbortError") {
          setSlots([]);
          setErrorMsg("Unable to fetch available slots right now.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadSlots();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [businessId, date, serviceId, serviceDuration, staffId, excludeAppointmentId]);

  const normalizedSelected = (selectedStartTime || "").slice(0, 5);

  return (
    <div className="space-y-2 rounded-2xl bg-slate-50/90 dark:bg-navy-950/70 border border-slate-200 dark:border-navy-800 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
          Available Slots ({loading ? "..." : slots.length})
        </span>
        <span className="text-[10px] text-slate-500 dark:text-slate-400">
          Click a slot to fill time
        </span>
      </div>

      {loading ? (
        <div className="py-3 text-center text-xs font-mono text-slate-500 dark:text-slate-400">
          Loading available slots...
        </div>
      ) : errorMsg ? (
        <div className="py-2 text-xs text-amber-700 dark:text-amber-300">
          {errorMsg} You can still set Start &amp; End Time manually below.
        </div>
      ) : slots.length === 0 ? (
        <div className="py-2 text-xs text-slate-500 dark:text-slate-400">
          {getReasonMessage(reason)}
        </div>
      ) : (
        <div className="max-h-36 overflow-y-auto pr-1 grid grid-cols-3 sm:grid-cols-4 gap-1.5">
          {slots.map((slot) => {
            const slotStart5 = (slot.startTime || "").slice(0, 5);
            const slotEnd5 = (slot.endTime || "").slice(0, 5);
            const isSelected = normalizedSelected === slotStart5;
            return (
              <button
                key={`${slot.startTime}-${slot.endTime}`}
                type="button"
                onClick={() => onSelectSlot({ startTime: slotStart5, endTime: slotEnd5 })}
                className={`px-2 py-1.5 rounded-xl border text-center transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#C49A46] border-[#C49A46] text-white font-bold shadow-2xs"
                    : "bg-white dark:bg-navy-900 border-slate-200 dark:border-navy-700 text-slate-800 dark:text-slate-200 hover:border-[#C49A46] hover:bg-[#FAF6EC] dark:hover:bg-navy-800"
                }`}
              >
                <div className="text-[11px] font-semibold leading-tight">
                  {slot.formattedTime || slotStart5}
                </div>
                {typeof slot.remainingSpots === "number" &&
                  typeof slot.maxCapacity === "number" &&
                  slot.maxCapacity > 1 && (
                    <div
                      className={`text-[9px] leading-tight mt-0.5 ${
                        isSelected ? "text-white/90" : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {slot.remainingSpots} left
                    </div>
                  )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
