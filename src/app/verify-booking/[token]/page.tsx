"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Clock, ShieldCheck, Loader2 } from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";

export default function VerifyBookingQrPage({ params }: { params: { token: string } }) {
  const { token } = params;
  const [loading, setLoading] = useState(true);
  const [appt, setAppt] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkinMsg, setCheckinMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/book/verify-qr?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) {
          setError(d?.error || "Appointment not found");
        } else {
          setAppt(d.appointment);
        }
      })
      .catch(() => setError("Unable to verify QR code"))
      .finally(() => setLoading(false));
  }, [token]);

  const handleOwnerCheckIn = async () => {
    setCheckingIn(true);
    setCheckinMsg(null);
    try {
      const res = await authFetch("/api/book/verify-qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCheckinMsg(data?.message || data?.error || "Owner login required to check in");
      } else {
        setAppt((prev: any) => ({ ...prev, status: "COMPLETED", checked_in_at: data.checked_in_at }));
        setCheckinMsg("Checked in and marked Completed!");
      }
    } catch {
      setCheckinMsg("Failed to check in");
    } finally {
      setCheckingIn(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6F5] p-4">
        <Loader2 className="w-7 h-7 animate-spin text-[#043D2E]" />
      </div>
    );
  }

  if (error || !appt) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6F5] p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-6 border border-red-200 text-center space-y-2 shadow-sm">
          <XCircle className="w-10 h-10 text-red-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Invalid Appointment QR</h1>
          <p className="text-xs text-slate-600">{error || "This QR code could not be verified."}</p>
        </div>
      </div>
    );
  }

  const isCancelled = appt.status === "CANCELLED";
  const isCompleted = appt.status === "COMPLETED";

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F4F6F5] p-4">
      <div className="max-w-md w-full bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#043D2E] text-white flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-slate-900">{appt.business_name}</h1>
            <p className="text-xs text-slate-500">Appointment QR Verification</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">Booking ID</span>
            <span className="font-mono font-bold text-slate-900">{appt.booking_reference}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Service</span>
            <span className="font-semibold text-slate-900">{appt.service_name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Date & Time</span>
            <span className="font-semibold text-slate-900">
              {appt.appointment_date} • {appt.start_time}
            </span>
          </div>
          <div className="flex justify-between items-center pt-1">
            <span className="text-slate-500">Status</span>
            <span
              className={`px-2.5 py-0.5 rounded-full font-mono font-bold text-[11px] inline-flex items-center gap-1 ${
                isCancelled
                  ? "bg-red-100 text-red-700"
                  : isCompleted
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {isCancelled ? <XCircle className="w-3 h-3" /> : isCompleted ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
              {appt.status}
            </span>
          </div>
        </div>

        {!isCancelled && !isCompleted && (
          <button
            type="button"
            onClick={handleOwnerCheckIn}
            disabled={checkingIn}
            className="w-full py-3 rounded-2xl bg-[#043D2E] hover:bg-[#032e22] text-white text-xs font-mono font-bold cursor-pointer disabled:opacity-50"
          >
            {checkingIn ? "Verifying..." : "Owner: Verify & Check-In"}
          </button>
        )}

        {checkinMsg && (
          <p className="text-xs text-center font-medium text-slate-700">{checkinMsg}</p>
        )}
      </div>
    </div>
  );
}
