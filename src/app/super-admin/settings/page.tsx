"use client";

import React, { useEffect, useState } from "react";
import { Settings, ShieldCheck, User, Key, Lock, Bell, CheckCircle2, RefreshCw, Send } from "lucide-react";

export default function SuperAdminSettingsPage() {
  const [notificationEmail, setNotificationEmail] = useState("rajkumar50036@gmail.com");
  const [saved, setSaved] = useState(false);
  const [releaseForm, setReleaseForm] = useState({
    webVersion: "2.3.3",
    releaseTitle: "VISROSLOT Live Update",
    releaseNotes: "Latest features, billing updates, and booking improvements are live.",
    exeVersionNum: 2330,
    apkVersionCode: 7,
    isMajorUpdate: false,
    requiresNativeUpdate: false,
  });
  const [publishingUpdate, setPublishingUpdate] = useState(false);
  const [publishStatus, setPublishStatus] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/app-version")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.success) {
          setReleaseForm({
            webVersion: String(d.webVersion || "2.3.3"),
            releaseTitle: String(d.releaseTitle || `VISROSLOT v${d.webVersion || "2.3.3"}`),
            releaseNotes: String(d.releaseNotes || ""),
            exeVersionNum: Number(d.exeVersionNum) || 2330,
            apkVersionCode: Number(d.apkVersionCode) || 7,
            isMajorUpdate: Boolean(d.isMajorUpdate),
            requiresNativeUpdate: Boolean(d.requiresNativeUpdate),
          });
        }
      })
      .catch(() => {});
  }, []);

  const handlePublishClientUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishingUpdate(true);
    setPublishStatus(null);
    try {
      const res = await fetch("/api/app-version", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(releaseForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to publish client update.");
      setPublishStatus(data.message || "Live update notification pushed to all connected clients.");
    } catch (err: any) {
      setPublishStatus(err?.message || "Error publishing client update.");
    } finally {
      setPublishingUpdate(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
          Super Admin Settings
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Identity authorization, cryptographic credentials and security policies.
        </p>
      </div>

      {saved && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          <span>Preferences updated successfully.</span>
        </div>
      )}

      {/* Account Profile Card */}
      <div className="p-6 rounded-3xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800 space-y-4">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <User className="w-4 h-4 text-[#C49A46]" />
          <span>Administrator Identity</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 rounded-2xl bg-[#F7F5F0] dark:bg-navy-950/60 border border-slate-200/70 dark:border-navy-800">
            <span className="text-slate-400 font-mono text-[10px] uppercase">Primary Email</span>
            <div className="font-semibold text-slate-900 dark:text-white mt-1">
              rajkumar50036@gmail.com
            </div>
            <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
              Verified Primary Super Admin
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F7F5F0] dark:bg-navy-950/60 border border-slate-200/70 dark:border-navy-800">
            <span className="text-slate-400 font-mono text-[10px] uppercase">Immutable Firebase UID</span>
            <div className="font-mono text-slate-900 dark:text-white mt-1 text-[11px] truncate">
              vMZQTGlYSfM8adohQAZmSE3cNX02
            </div>
            <div className="text-[10px] text-[#C49A46] mt-0.5 font-mono">
              Custom Claim: super_admin=true
            </div>
          </div>
        </div>
      </div>

      {/* Security Policies */}
      <div className="p-6 rounded-3xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800 space-y-4">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          <span>Security & Authorization Model</span>
        </h2>

        <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/40 border border-slate-200 dark:border-navy-800 flex items-start gap-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                Server-Side Cookie Verification
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Every Super Admin request is cryptographically validated on the server using HTTP-only cookies and Firebase Admin SDK tokens.
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/40 border border-slate-200 dark:border-navy-800 flex items-start gap-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                Zero Frontend Hardcoded Secrets
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Admin permissions and Firestore rules enforce UID-level constraints. No passwords or tokens are stored in database records.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Push Live Update Notification to All PC / Android / Web Clients */}
      <form
        onSubmit={handlePublishClientUpdate}
        className="p-6 rounded-3xl bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-navy-800 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-[#046A38] dark:text-[#C49A46]" />
              <span>Push App Update &amp; Client Notification</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Whenever you deploy or publish changes here, all active PC, Android, and Web clients immediately get notified to update.
            </p>
          </div>
        </div>

        {publishStatus && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
            {publishStatus}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="block font-semibold text-slate-700 dark:text-slate-300">
            App Version
            <input
              type="text"
              value={releaseForm.webVersion}
              onChange={(e) => setReleaseForm({ ...releaseForm, webVersion: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-[#FAF9F6] dark:bg-navy-950 font-mono"
              placeholder="2.1.1"
            />
          </label>
          <label className="block font-semibold text-slate-700 dark:text-slate-300">
            Update Notification Title
            <input
              type="text"
              value={releaseForm.releaseTitle}
              onChange={(e) => setReleaseForm({ ...releaseForm, releaseTitle: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-[#FAF9F6] dark:bg-navy-950"
              placeholder="New VISROSLOT Update Available"
            />
          </label>
        </div>

        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          What Changed (Shown to Clients on Major Updates)
          <textarea
            rows={2}
            value={releaseForm.releaseNotes}
            onChange={(e) => setReleaseForm({ ...releaseForm, releaseNotes: e.target.value })}
            className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-[#FAF9F6] dark:bg-navy-950"
            placeholder="Describe new features or fixes..."
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-navy-700 bg-[#FAF9F6] dark:bg-navy-950 cursor-pointer">
            <input
              type="checkbox"
              checked={releaseForm.isMajorUpdate}
              onChange={(e) => setReleaseForm({ ...releaseForm, isMajorUpdate: e.target.checked })}
              className="mt-0.5 accent-[#046A38]"
            />
            <div>
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Big / Major Update (Show Popup)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Leave unchecked to deliver features automatically without any update popup.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-navy-700 bg-[#FAF9F6] dark:bg-navy-950 cursor-pointer">
            <input
              type="checkbox"
              checked={releaseForm.requiresNativeUpdate}
              onChange={(e) =>
                setReleaseForm({ ...releaseForm, requiresNativeUpdate: e.target.checked })
              }
              className="mt-0.5 accent-[#046A38]"
            />
            <div>
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Require Native APK/EXE Update
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Only turn on when desktop EXE or Android APK wrapper binaries changed.
              </div>
            </div>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={publishingUpdate}
            className="px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#03522B] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{publishingUpdate ? "Publishing..." : "Notify Clients of Update"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
