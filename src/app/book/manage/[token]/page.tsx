"use client";

import React, { useState, useEffect } from "react";
import { CompletedAppointmentReviewModal } from "@/components/booking/CompletedAppointmentReviewModal";
import Link from "next/link";
import {
  CalendarCheck2,
  Clock,
  MapPin,
  Phone,
  Mail,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
  XCircle,
  RefreshCw,
  Star,
  ShieldCheck,
  ChevronRight,
} from "lucide-react";
import { VisroSlotLogo, VisroContactPhone } from "@/components/brand/VisroSlotLogo";
import {
  AnimatedOtpVerification,
  type OtpVerificationStatus,
} from "@/components/ui/AnimatedOtpVerification";
import { LoadingText } from "@/components/ui/LoadingText";
import { useRandomExample } from "@/lib/examplePlaceholders";

export default function ManageAppointmentPage({ params }: { params: { token: string } }) {
  const { token } = params;
  const randomExample = useRandomExample();

  const [appointment, setAppointment] = useState<any | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [cancelling, setCancelling] = useState(false);

  // Reschedule picker state
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [newDate, setNewDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split("T")[0];
  });
  const [slots, setSlots] = useState<Array<{ startTime: string; endTime: string; formattedTime: string; available: boolean }>>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<{ startTime: string; endTime: string; formattedTime: string } | null>(null);
  const [rescheduling, setRescheduling] = useState(false);

  // Contact verification / update state
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyPhone, setVerifyPhone] = useState("");
  const [verifyEmail, setVerifyEmail] = useState("");
  const [verifyOtpCode, setVerifyOtpCode] = useState("");
  const [verifyCodeSent, setVerifyCodeSent] = useState(false);
  const [verifyOtpStatus, setVerifyOtpStatus] = useState<OtpVerificationStatus>("idle");
  const [verifyingBusy, setVerifyingBusy] = useState(false);

  useEffect(() => {
    async function loadAppt() {
      setLoading(true);
      try {
        const res = await fetch(`/api/book/manage?token=${encodeURIComponent(token)}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Unable to load appointment record");
        }
        setAppointment(data.appointment);
        setBusinessName(data.businessName);
      } catch (e: any) {
        setErrorMsg(e.message || "Failed to load appointment");
      } finally {
        setLoading(false);
      }
    }

    if (token) {
      loadAppt();
    }
  }, [token]);

  const handleCancel = async () => {
    if (!confirm("Are you sure you want to cancel this appointment?")) return;

    setCancelling(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/book/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action: "cancel" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cancellation failed");
      setActionSuccess("Your appointment has been cancelled successfully.");
      setRescheduleOpen(false);
      setAppointment((prev: any) => ({ ...prev, status: "CANCELLED" }));
    } catch (e: any) {
      setErrorMsg(e.message || "Cancellation error");
    } finally {
      setCancelling(false);
    }
  };

  useEffect(() => {
    async function loadSlots() {
      if (!rescheduleOpen || !appointment?.business_id || !appointment?.service_id || !newDate) return;
      setLoadingSlots(true);
      setSelectedSlot(null);
      try {
        const staffParam = appointment.staff_id ? `&staffId=${encodeURIComponent(appointment.staff_id)}` : "";
        const url = `/api/book/slots?businessId=${encodeURIComponent(appointment.business_id)}&serviceId=${encodeURIComponent(
          appointment.service_id
        )}&date=${encodeURIComponent(newDate)}&serviceDuration=${appointment.duration_minutes || 30}${staffParam}`;
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();
        setSlots(
          (data.slots || []).filter(
            (s: any) => s.available !== false && (s.remainingSpots ?? 1) > 0
          )
        );
      } catch {
        setSlots([]);
      } finally {
        setLoadingSlots(false);
      }
    }
    loadSlots();
  }, [rescheduleOpen, appointment?.business_id, appointment?.service_id, appointment?.duration_minutes, appointment?.staff_id, newDate]);

  const handleReschedule = async () => {
    if (!selectedSlot) return;
    setRescheduling(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/book/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          action: "reschedule",
          newDate,
          newStartTime: selectedSlot.startTime,
          newEndTime: selectedSlot.endTime,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reschedule failed");
      setActionSuccess(`Rescheduled cleanly to ${newDate} at ${selectedSlot.formattedTime}.`);
      setAppointment((prev: any) => ({
        ...prev,
        appointment_date: newDate,
        start_time: selectedSlot.startTime,
        end_time: selectedSlot.endTime,
        status: "CONFIRMED",
      }));
      setRescheduleOpen(false);
    } catch (e: any) {
      setErrorMsg(e.message || "Reschedule error");
    } finally {
      setRescheduling(false);
    }
  };

  const handleRequestContactOtp = async () => {
    setVerifyingBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/customers/verify-contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request-code",
          managementToken: token,
          newPhone: verifyPhone.trim() || undefined,
          newEmail: verifyEmail.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || "Failed to send verification code");
      setVerifyCodeSent(true);
      setActionSuccess("Verification code sent to your email address.");
    } catch (e: any) {
      setErrorMsg(e.message || "Failed to request verification code");
    } finally {
      setVerifyingBusy(false);
    }
  };

  const handleConfirmContactOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyingBusy(true);
    setVerifyOtpStatus("verifying");
    setErrorMsg("");
    try {
      const res = await fetch("/api/customers/verify-contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          managementToken: token,
          newPhone: verifyPhone.trim() || undefined,
          newEmail: verifyEmail.trim() || undefined,
          verificationCode: verifyOtpCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || "Verification failed");
      setVerifyOtpStatus("verified");
      await new Promise((r) => setTimeout(r, 1450));
      setAppointment((prev: any) => ({ ...prev, phone_verified: true }));
      setVerifyOpen(false);
      setVerifyCodeSent(false);
      setVerifyOtpStatus("idle");
      setVerifyOtpCode("");
      setActionSuccess("Your mobile contact has been securely verified.");
    } catch (e: any) {
      setVerifyOtpStatus("error");
      setErrorMsg(e.message || "Verification failed");
    } finally {
      setVerifyingBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#043D2E] text-white flex flex-col items-center justify-center p-6">
        <LoadingText label="Loading" className="text-slate-200" />
      </div>
    );
  }

  if (errorMsg || !appointment) {
    return (
      <div className="min-h-screen bg-[#043D2E] text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-3xl bg-[#0B1425] border border-[#046A38]/30 text-[#046A38] flex items-center justify-center mb-4">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h1 className="font-display text-2xl font-black uppercase text-white">
          Appointment Not Found
        </h1>
        <p className="mt-2 text-xs text-slate-300 max-w-sm">
          {errorMsg || "The appointment token is invalid or has expired."}
        </p>
        <Link
          href="/"
          className="mt-6 px-6 py-2.5 rounded-full bg-[#046A38] text-white hover:bg-[#043D2E] font-mono text-xs font-bold"
        >
          VisroSlot Home
        </Link>
      </div>
    );
  }

  const isCompleted = (appointment.status || "").toUpperCase() === "COMPLETED";
  const isCancelled = (appointment.status || "").toUpperCase() === "CANCELLED";

  return (
    <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] text-slate-900 dark:text-white font-sans py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-[#D8DED8]/20">
          <VisroSlotLogo size="sm" href="/" />
          <VisroContactPhone showIcon={true} />
        </div>

        {actionSuccess && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {/* In-App Review Invitation Card for Completed Appointments */}
        {isCompleted && (
          <div className="p-6 rounded-3xl bg-emerald-50 dark:bg-[#043D2E] border-2 border-[#046A38]/40 dark:border-[#9EF6B6]/30 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-[#046A38]">
              <Star className="w-5 h-5 fill-[#046A38]" />
              <span className="font-mono text-xs font-bold uppercase tracking-wider">
                Appointment Completed • Rate Your Visit
              </span>
            </div>
            <h3 className="font-display text-lg font-black text-slate-900 dark:text-white">
              How was your experience at {businessName}?
            </h3>
            <p className="text-xs text-slate-600 dark:text-navy-300">
              Your feedback is verified and helps future clients choose the best service.
            </p>
            <div className="pt-2">
              <Link
                href={`/review/${token}`}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#043D2E] text-white font-mono text-xs font-bold uppercase tracking-wider shadow-sm transition-all"
              >
                <span>Write a Review (1 - 5 Stars)</span>
                <ChevronRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}

        {/* Appointment Card */}
        <div className="p-8 rounded-3xl bg-white dark:bg-[#043D2E] border border-slate-200 dark:border-[#D8DED8]/20 shadow-sm space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-[#D8DED8]/20">
            <div>
              <span className="font-mono text-[10px] uppercase font-bold text-slate-400">
                MANAGE APPOINTMENT
              </span>
              <h1 className="font-display text-2xl font-black uppercase text-slate-900 dark:text-white mt-1">
                {appointment.service_name}
              </h1>
              <p className="text-xs text-slate-600 dark:text-navy-300 font-semibold">{businessName}</p>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-mono font-bold ${
                appointment.status === "CONFIRMED"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : appointment.status === "COMPLETED"
                  ? "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                  : appointment.status === "CANCELLED"
                  ? "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                  : "bg-slate-100 text-slate-800 dark:bg-[#043D2E]/80 dark:text-navy-200"
              }`}
            >
              {appointment.status}
            </span>
          </div>

          <div className="p-5 rounded-2xl bg-[#FAF9F3] dark:bg-[#10251D] border border-slate-200 dark:border-[#D8DED8]/20 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-mono uppercase">Booking Reference</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {appointment.booking_reference}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-mono uppercase">Date & Time</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {appointment.appointment_date} at {appointment.start_time}
              </span>
            </div>
            {appointment.staff_name && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-mono uppercase">Assigned Staff</span>
                <span className="font-bold text-[#046A38]">{appointment.staff_name}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-mono uppercase">Client Name</span>
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {appointment.customer_name}
                {appointment.phone_verified ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    Verified Contact
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setVerifyOpen((v) => !v)}
                    className="text-[11px] font-semibold text-[#046A38] hover:underline"
                  >
                    Verify / Update Contact
                  </button>
                )}
              </span>
            </div>
            {verifyOpen && (
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#043D2E] border border-slate-200 dark:border-[#D8DED8]/20 space-y-2.5">
                <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Verify or update your mobile number via email OTP
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="tel"
                    placeholder={`Mobile number (e.g. ${randomExample.phone})`}
                    value={verifyPhone}
                    onChange={(e) => setVerifyPhone(e.target.value)}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#D8DED8]/20 bg-slate-50 dark:bg-[#10251D]"
                  />
                  <input
                    type="email"
                    placeholder="Email (optional override)"
                    value={verifyEmail}
                    onChange={(e) => setVerifyEmail(e.target.value)}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#D8DED8]/20 bg-slate-50 dark:bg-[#10251D]"
                  />
                </div>
                {verifyCodeSent ? (
                  <form onSubmit={handleConfirmContactOtp} className="space-y-3">
                    <AnimatedOtpVerification
                      length={6}
                      value={verifyOtpCode}
                      onChange={(code) => {
                        setVerifyOtpCode(code);
                        if (verifyOtpStatus === "error") setVerifyOtpStatus("idle");
                      }}
                      status={verifyOtpStatus}
                      title="Verify your contact"
                      subtitle="Enter the 6-digit code sent to your email."
                      verifiedTitle="All set"
                      verifiedSubtitle="Your phone number is confirmed."
                      verifiedBadgeText="Confirmed and locked"
                      onResend={handleRequestContactOtp}
                      resending={verifyingBusy}
                      disabled={verifyingBusy}
                      compact
                    />
                    <button
                      type="submit"
                      disabled={verifyingBusy || verifyOtpCode.trim().length < 4}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#046A38] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {verifyingBusy ? "Verifying..." : "Confirm OTP"}
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    disabled={verifyingBusy}
                    onClick={handleRequestContactOtp}
                    className="px-3.5 py-2 rounded-lg bg-[#046A38] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {verifyingBusy ? "Sending..." : "Send Verification Code"}
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center justify-between pt-1 border-t border-slate-200/60 dark:border-[#D8DED8]/20">
              <span className="text-slate-400 font-mono uppercase">Price</span>
              <span className="font-display font-black text-[#046A38] text-sm">
                ₹{Number(appointment.service_price || 0).toLocaleString("en-IN")}
              </span>
            </div>
          </div>

          {/* Reschedule & Cancellation Options (Only permitted before completion or cancellation) */}
          {isCompleted && appointment.business_id && (
            <CompletedAppointmentReviewModal
              businessId={appointment.business_id}
              businessName={appointment.business_name || "this store"}
              bookingReference={appointment.booking_reference || ""}
              customerName={appointment.customer_name || "Verified Customer"}
              serviceName={appointment.service_name || "Appointment"}
            />
          )}
          {!isCancelled && !isCompleted && (
            <div className="space-y-4 pt-2">
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => setRescheduleOpen((prev) => !prev)}
                  className="flex-1 py-3 px-4 rounded-xl bg-[#046A38] hover:bg-[#043D2E] text-white font-mono text-xs font-bold uppercase transition-all cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{rescheduleOpen ? "Close Reschedule" : "Reschedule Slot"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={cancelling}
                  className="flex-1 py-3 px-4 rounded-xl border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 font-mono text-xs font-bold uppercase transition-all disabled:opacity-50 cursor-pointer"
                >
                  {cancelling ? "Cancelling..." : "Cancel Appointment"}
                </button>
              </div>

              {rescheduleOpen && (
                <div className="p-4 rounded-2xl bg-[#FAF9F3] dark:bg-[#10251D] border border-slate-200 dark:border-[#D8DED8]/20 space-y-3">
                  <div>
                    <label className="block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1">
                      Select New Date
                    </label>
                    <input
                      type="date"
                      value={newDate}
                      min={new Date().toISOString().split("T")[0]}
                      onChange={(e) => setNewDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-[#043D2E] border border-slate-200 dark:border-[#D8DED8]/20 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <div className="text-[11px] font-mono font-bold uppercase text-slate-500 mb-1.5">
                      Available Time Slots
                    </div>
                    {loadingSlots ? (
                      <div className="py-4 text-center text-xs text-slate-400">Loading available slots...</div>
                    ) : slots.length === 0 ? (
                      <div className="py-3 text-xs text-slate-500">No slots open on this date. Please pick another day.</div>
                    ) : (
                      <div className="grid grid-cols-3 gap-2 max-h-44 overflow-y-auto">
                        {slots.map((slot: any) => (
                          <button
                            key={slot.startTime}
                            type="button"
                            onClick={() => setSelectedSlot(slot)}
                            className={`py-2 px-2 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                              selectedSlot?.startTime === slot.startTime
                                ? "bg-[#046A38] text-white border-[#046A38]"
                                : "bg-white dark:bg-[#043D2E] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-[#D8DED8]/20 hover:border-[#046A38]"
                            }`}
                          >
                            <span>{slot.formattedTime}</span>
                            {slot.statusLabel && slot.statusLabel !== "Available" && (
                              <span
                                className={`text-[10px] ${
                                  selectedSlot?.startTime === slot.startTime
                                    ? "text-emerald-100"
                                    : "text-amber-600 dark:text-amber-400"
                                }`}
                              >
                                {slot.statusLabel}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!selectedSlot || rescheduling}
                    onClick={handleReschedule}
                    className="w-full py-2.5 rounded-xl bg-[#046A38] hover:bg-[#043D2E] text-white font-mono text-xs font-bold uppercase disabled:opacity-50 cursor-pointer"
                  >
                    {rescheduling ? "Updating..." : "Confirm New Time Slot"}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-[#D8DED8]/20 text-center">
            <Link
              href="/"
              className="text-xs font-mono font-bold text-slate-500 hover:text-slate-900 dark:text-navy-400 dark:hover:text-white"
            >
              ← Return to VisroSlot
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
