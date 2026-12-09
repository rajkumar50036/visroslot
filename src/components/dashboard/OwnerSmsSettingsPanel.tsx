"use client";

import React, { useEffect, useState } from "react";
import { MessageSquare, CheckCircle2, AlertCircle, Clock, Loader2 } from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";

interface SmsSettingsState {
  enabled: boolean;
  bookingConfirmation: boolean;
  reminders: boolean;
  cancellation: boolean;
  rescheduling: boolean;
  completion: boolean;
  ownerAlerts: boolean;
  reminder24h: boolean;
  reminder1h: boolean;
}

export function OwnerSmsSettingsPanel() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [settings, setSettings] = useState<SmsSettingsState>({
    enabled: true,
    bookingConfirmation: true,
    reminders: true,
    cancellation: true,
    rescheduling: true,
    completion: false,
    ownerAlerts: true,
    reminder24h: true,
    reminder1h: true,
  });
  const [summary, setSummary] = useState({
    total: 0,
    delivered: 0,
    pending: 0,
    failed: 0,
    estimatedCostInr: 0,
    provider: "sandbox",
  });
  const [logs, setLogs] = useState<any[]>([]);

  useEffect(() => {
    authFetch("/api/sms/settings")
      .then((r) => r.json())
      .then((d) => {
        if (d?.settings) setSettings(d.settings);
        if (d?.summary) setSummary(d.summary);
        if (Array.isArray(d?.logs)) setLogs(d.logs.slice(0, 10));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleToggle = async (key: keyof SmsSettingsState) => {
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await authFetch("/api/sms/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      if (res.ok) setSavedMsg("SMS settings saved.");
    } catch {
      setSavedMsg("Failed to save SMS settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 rounded-3xl bg-white border border-slate-200 flex items-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading SMS Settings...
      </div>
    );
  }

  const toggles: { key: keyof SmsSettingsState; label: string; desc: string }[] = [
    { key: "enabled", label: "Automatic SMS Notifications", desc: "Master switch for all automated customer & owner SMS." },
    { key: "bookingConfirmation", label: "Booking Confirmation SMS", desc: "Send confirmation with booking link & QR code link." },
    { key: "reminders", label: "Appointment Reminder SMS", desc: "Send automatic reminders before the appointment." },
    { key: "reminder24h", label: "24-Hour Reminder", desc: "Send reminder 24 hours before appointment time." },
    { key: "reminder1h", label: "1-Hour Reminder", desc: "Send reminder 1 hour before appointment time." },
    { key: "rescheduling", label: "Rescheduling SMS", desc: "Notify customer when appointment date/time changes." },
    { key: "cancellation", label: "Cancellation SMS", desc: "Notify customer when appointment is cancelled." },
    { key: "completion", label: "Completion SMS", desc: "Send thank-you SMS when appointment is completed." },
    { key: "ownerAlerts", label: "Owner SMS Alerts", desc: "Receive SMS on your business phone for new/cancelled bookings." },
  ];

  return (
    <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 space-y-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#043D2E] text-white flex items-center justify-center">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Automatic SMS Notifications
            </h3>
            <p className="text-xs text-slate-500">
              Mode: <span className="font-mono font-bold uppercase">{summary.provider}</span>{" "}
              {summary.provider === "sandbox" ? "(Free Sandbox — no SMS charges)" : ""}
            </p>
          </div>
        </div>
        {saving && <span className="text-xs text-slate-500">Saving...</span>}
        {!saving && savedMsg && <span className="text-xs text-emerald-700 font-medium">{savedMsg}</span>}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
          <div className="text-slate-500">Delivered / Logged</div>
          <div className="text-lg font-black text-emerald-700 flex items-center gap-1">
            <CheckCircle2 className="w-4 h-4" /> {summary.delivered}
          </div>
        </div>
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
          <div className="text-slate-500">Pending</div>
          <div className="text-lg font-black text-amber-700 flex items-center gap-1">
            <Clock className="w-4 h-4" /> {summary.pending}
          </div>
        </div>
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
          <div className="text-slate-500">Failed</div>
          <div className="text-lg font-black text-red-600 flex items-center gap-1">
            <AlertCircle className="w-4 h-4" /> {summary.failed}
          </div>
        </div>
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
          <div className="text-slate-500">Est. Cost</div>
          <div className="text-lg font-black text-slate-900">
            ₹{summary.estimatedCostInr.toFixed(2)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {toggles.map((t) => (
          <label
            key={t.key}
            className="flex items-start justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 hover:bg-slate-50 cursor-pointer"
          >
            <div>
              <div className="text-xs font-bold text-slate-900">{t.label}</div>
              <div className="text-[11px] text-slate-500">{t.desc}</div>
            </div>
            <input
              type="checkbox"
              checked={settings[t.key]}
              onChange={() => handleToggle(t.key)}
              className="mt-0.5 h-4 w-4 accent-[#043D2E]"
            />
          </label>
        ))}
      </div>

      {logs.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-700 uppercase font-mono">Recent SMS History</div>
          <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-2xl divide-y divide-slate-100 text-xs">
            {logs.map((l) => (
              <div key={l.id} className="p-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-slate-800">{l.event_type}</span>{" "}
                  <span className="text-slate-500">→ {l.recipient_phone}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-100 text-slate-700">
                  {l.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
