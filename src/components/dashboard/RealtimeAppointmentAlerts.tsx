"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { playBookingChime, synthesizeChime } from "@/lib/sound/soundEffects";
import { BellRing, Volume2, VolumeX, X } from "lucide-react";
import Link from "next/link";

interface RealtimeAlertProps {
  businessId: string;
}

interface ActiveBookingAlarm {
  id: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  time: string;
  date: string;
  bookingReference: string;
}

export function RealtimeAppointmentAlerts({ businessId }: RealtimeAlertProps) {
  const [activeAlarm, setActiveAlarm] = useState<ActiveBookingAlarm | null>(null);
  const [isRinging, setIsRinging] = useState(false);

  const isFirstSnapshot = useRef(true);
  const pollSeededRef = useRef(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const mountTimeRef = useRef(new Date().toISOString());
  const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringCountRef = useRef(0);

  const stopAlarmLoop = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
    ringCountRef.current = 0;
    setIsRinging(false);
  }, []);

  const dismissAlarm = useCallback(() => {
    stopAlarmLoop();
    setActiveAlarm(null);
  }, [stopAlarmLoop]);

  const isSoundEnabled = () => {
    if (typeof window === "undefined") return true;
    try {
      return localStorage.getItem("visroslot_booking_sound") !== "false";
    } catch {
      return true;
    }
  };

  const playSingleRing = useCallback(() => {
    if (!isSoundEnabled()) return;
    playBookingChime({ volume: 1.0, vibrate: true }).catch(() => {
      synthesizeChime(0.8);
    });
  }, []);

  const startAlarmLoop = useCallback(() => {
    stopAlarmLoop();
    if (!isSoundEnabled()) return;

    setIsRinging(true);
    playSingleRing();
    ringCountRef.current = 1;

    ringIntervalRef.current = setInterval(() => {
      ringCountRef.current += 1;
      if (ringCountRef.current > 12 || !isSoundEnabled()) {
        stopAlarmLoop();
        return;
      }
      playSingleRing();
    }, 2500);
  }, [playSingleRing, stopAlarmLoop]);

  const triggerNewBookingAlarm = useCallback(
    (docId: string, data: any) => {
      if (!docId || seenIdsRef.current.has(docId)) return;
      seenIdsRef.current.add(docId);

      // Ignore historical records created before owner opened the dashboard
      if (data?.created_at && data.created_at < mountTimeRef.current) {
        return;
      }

      const customerName =
        data?.customer_name || data?.customer?.name || data?.customerName || "New Customer";
      const customerPhone =
        data?.customer_phone || data?.customer?.phone || "";
      const serviceName =
        data?.service_name || data?.service?.name || "Appointment";
      const time = data?.start_time || data?.startTime || "Scheduled Time";
      const date = data?.appointment_date || "Today";
      const bookingReference = data?.booking_reference || "";

      setActiveAlarm({
        id: docId,
        customerName,
        customerPhone,
        serviceName,
        time,
        date,
        bookingReference,
      });

      startAlarmLoop();

      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        try {
          new Notification("New Appointment Booked!", {
            body: `${customerName} booked ${serviceName} for ${date} at ${time}.`,
            icon: "/assets/visroslot-circle-logo.png",
          });
        } catch {}
      }
    },
    [startAlarmLoop]
  );

  // Pre-unlock browser AudioContext on first user interaction anywhere in dashboard
  useEffect(() => {
    if (typeof window === "undefined") return;
    const unlock = () => {
      try {
        const Ctx = window.AudioContext || (window as any).webkitAudioContext;
        if (Ctx) {
          const ctx = new Ctx();
          if (ctx.state === "suspended") ctx.resume().catch(() => {});
          ctx.close().catch(() => {});
        }
      } catch {}
    };
    window.addEventListener("pointerdown", unlock, { once: true, passive: true });
    window.addEventListener("keydown", unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Dual detection: 1) Firestore live listener + 2) Reliable 6s server polling fallback
  useEffect(() => {
    if (!businessId) return;

    seenIdsRef.current.clear();
    isFirstSnapshot.current = true;
    pollSeededRef.current = false;
    mountTimeRef.current = new Date().toISOString();

    let unsubscribe: () => void = () => {};
    const { db, isConfigured } = getFirebaseClient();

    if (isConfigured && db) {
      try {
        const q = query(
          collection(db, "appointments"),
          where("business_id", "==", businessId)
        );
        unsubscribe = onSnapshot(
          q,
          (snapshot) => {
            if (isFirstSnapshot.current) {
              isFirstSnapshot.current = false;
              snapshot.docs.forEach((d) => seenIdsRef.current.add(d.id));
              return;
            }
            snapshot.docChanges().forEach((change) => {
              if (change.type === "added") {
                triggerNewBookingAlarm(change.doc.id, change.doc.data());
              }
            });
          },
          (err) => {
            console.warn("[Realtime Appt Alert Listener Fallback]:", err);
          }
        );
      } catch (e) {
        console.warn("[Realtime Alert Setup Warning]:", e);
      }
    }

    const pollLatestAppointments = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const res = await fetch(
          `/api/appointment?businessId=${encodeURIComponent(businessId)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const json = await res.json();
        const list: any[] = json?.appointments || [];

        if (!pollSeededRef.current) {
          list.forEach((a) => {
            if (a?.id) seenIdsRef.current.add(a.id);
          });
          pollSeededRef.current = true;
          return;
        }

        for (const a of list) {
          if (a?.id && !seenIdsRef.current.has(a.id)) {
            triggerNewBookingAlarm(a.id, a);
          }
        }
      } catch {}
    };

    pollLatestAppointments();
    const pollInterval = setInterval(pollLatestAppointments, 60000);

    return () => {
      unsubscribe();
      clearInterval(pollInterval);
      stopAlarmLoop();
    };
  }, [businessId, triggerNewBookingAlarm, stopAlarmLoop]);

  if (!activeAlarm) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed bottom-6 right-6 z-50 animate-in slide-in-from-bottom-5 duration-300 max-w-sm w-[calc(100vw-2rem)] sm:w-full bg-[#123C30] text-white p-5 rounded-2xl border-2 border-[#C6A15B] shadow-2xl flex items-start gap-3.5"
    >
      <div className="w-11 h-11 rounded-xl bg-[#C6A15B]/20 text-[#C6A15B] border border-[#C6A15B]/40 flex items-center justify-center shrink-0">
        <BellRing className={`w-5 h-5 ${isRinging ? "animate-bounce" : ""}`} />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-bold text-[#C6A15B]">
            {isRinging ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>New Appointment Booked</span>
          </span>
          <button
            type="button"
            onClick={dismissAlarm}
            aria-label="Close booking alarm"
            className="text-white/70 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-base font-bold text-white truncate mt-1">
          {activeAlarm.customerName}
          {activeAlarm.customerPhone ? ` · ${activeAlarm.customerPhone}` : ""}
        </p>
        <p className="text-xs text-white/85 truncate mt-0.5">
          {activeAlarm.serviceName} · {activeAlarm.date} at {activeAlarm.time}
        </p>
        {activeAlarm.bookingReference && (
          <p className="text-[11px] text-[#C6A15B] font-medium mt-0.5">
            Ref: {activeAlarm.bookingReference}
          </p>
        )}

        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {isRinging && (
            <button
              type="button"
              onClick={stopAlarmLoop}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#C6A15B] text-[#161B18] hover:brightness-105 transition-all cursor-pointer"
            >
              Stop Alarm
            </button>
          )}
          <Link
            href="/app/appointments"
            onClick={dismissAlarm}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-white text-[#123C30] hover:bg-[#FAF9F6] transition-colors inline-block"
          >
            View Booking
          </Link>
          <button
            type="button"
            onClick={dismissAlarm}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-white/80 hover:text-white transition-colors cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
