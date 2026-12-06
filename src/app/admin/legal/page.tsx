"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileText,
  History,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";

type DocKey =
  | "terms"
  | "privacy-policy"
  | "cookie-policy"
  | "data-deletion"
  | "grievance-redressal";

const DOC_LABELS: Record<DocKey, string> = {
  terms: "Terms & Conditions",
  "privacy-policy": "Privacy Policy (DPDP)",
  "cookie-policy": "Cookie Policy",
  "data-deletion": "Data Deletion Info",
  "grievance-redressal": "Grievance Redressal",
};

export default function AdminLegalManagementPage() {
  const [tab, setTab] = useState<"documents" | "details" | "requests" | "incidents" | "retention">("documents");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [settings, setSettings] = useState<any>({});
  const [documents, setDocuments] = useState<Record<string, any>>({});
  const [drafts, setDrafts] = useState<Record<string, any>>({});
  const [versions, setVersions] = useState<any[]>([]);
  const [privacyRequests, setPrivacyRequests] = useState<any[]>([]);
  const [requestMetrics, setRequestMetrics] = useState<any>({});
  const [incidents, setIncidents] = useState<any[]>([]);
  const [acceptances, setAcceptances] = useState<any[]>([]);
  const [cookieConsentRecords, setCookieConsentRecords] = useState<any[]>([]);
  const [cookieMetrics, setCookieMetrics] = useState<{ total: number; acceptAll: number; rejectOptional: number }>({
    total: 0,
    acceptAll: 0,
    rejectOptional: 0,
  });
  const [retentionConfig, setRetentionConfig] = useState<any>({});

  // Document Editor State
  const [selectedDocKey, setSelectedDocKey] = useState<DocKey>("terms");
  const [editorDoc, setEditorDoc] = useState<any | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Privacy Request Review State
  const [reviewingReq, setReviewingReq] = useState<any | null>(null);
  const [reviewStatus, setReviewStatus] = useState("UNDER_REVIEW");
  const [reviewNotes, setReviewNotes] = useState("");

  // Incident Form State
  const [newIncident, setNewIncident] = useState({
    incidentType: "UNAUTHORIZED_ACCESS_SUSPECTED",
    severity: "MEDIUM",
    summary: "",
    affectedSystems: "",
    dataCategories: "",
    containmentActions: "",
    reportingDeadlineHours: "72",
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/legal", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unauthorized or failed to load Admin Legal Centre");
      setSettings(data.settings || {});
      setDocuments(data.documents || {});
      setDrafts(data.drafts || {});
      setVersions(data.versions || []);
      setPrivacyRequests(data.privacyRequests || []);
      setRequestMetrics(data.requestMetrics || {});
      setIncidents(data.incidents || []);
      setAcceptances(data.acceptances || []);
      setCookieConsentRecords(data.cookieConsentRecords || []);
      setCookieMetrics(data.cookieMetrics || { total: 0, acceptAll: 0, rejectOptional: 0 });
      setRetentionConfig(data.retentionConfig || {});
    } catch (err: any) {
      setError(err.message || "Failed to load Admin Legal Management Centre.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const activeDraft = drafts[selectedDocKey];
    const activePub = documents[selectedDocKey];
    if (activeDraft || activePub) {
      setEditorDoc(JSON.parse(JSON.stringify(activeDraft || activePub)));
    }
  }, [selectedDocKey, documents, drafts]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch("/api/admin/legal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_legal_settings", settings }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || json.error || "Validation failed");
      setToast({ type: "success", text: "Legal entity details saved and validated cleanly." });
      await loadAll();
    } catch (err: any) {
      setToast({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDraftOrPublish = async (mode: "save_document_draft" | "publish_document") => {
    if (!editorDoc) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch("/api/admin/legal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode,
          key: selectedDocKey,
          document: editorDoc,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || json.error || "Operation failed");
      setToast({
        type: "success",
        text:
          mode === "publish_document"
            ? `${DOC_LABELS[selectedDocKey]} published cleanly (previous version archived).`
            : `${DOC_LABELS[selectedDocKey]} draft saved.`,
      });
      await loadAll();
    } catch (err: any) {
      setToast({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePrivacyRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingReq) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch("/api/admin/legal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_privacy_request",
          requestId: reviewingReq.requestId || reviewingReq.id,
          status: reviewStatus,
          resolutionNotes: reviewNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update request");
      setReviewingReq(null);
      setReviewNotes("");
      setToast({ type: "success", text: "Privacy request updated cleanly." });
      await loadAll();
    } catch (err: any) {
      setToast({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIncident.summary.trim()) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch("/api/super-admin/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_INCIDENT",
          ...newIncident,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to log incident");
      setNewIncident({
        incidentType: "UNAUTHORIZED_ACCESS_SUSPECTED",
        severity: "MEDIUM",
        summary: "",
        affectedSystems: "",
        dataCategories: "",
        containmentActions: "",
        reportingDeadlineHours: "72",
      });
      setToast({ type: "success", text: "Security incident logged cleanly." });
      await loadAll();
    } catch (err: any) {
      setToast({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateIncidentStatus = async (incidentId: string, patch: Record<string, any>) => {
    setBusy(true);
    try {
      const res = await fetch("/api/super-admin/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_INCIDENT",
          incidentId,
          ...patch,
        }),
      });
      if (res.ok) await loadAll();
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col items-center justify-center gap-3 text-slate-600">
        <LoadingText label="Loading" className="font-mono text-xs" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="max-w-md p-6 rounded-2xl bg-white border border-rose-200 text-center space-y-3">
          <Lock className="w-8 h-8 text-rose-500 mx-auto" />
          <h1 className="font-display text-lg font-bold text-slate-900">Admin Access Required</h1>
          <p className="text-xs text-slate-600">{error}</p>
          <Link
            href="/super-admin/login?next=/admin/legal"
            className="inline-block px-4 py-2 rounded-xl bg-[#046A38] text-white text-xs font-bold"
          >
            Go to Super Admin Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1E293B] font-sans">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#046A38]/10 text-[#046A38] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-black text-slate-900">
              VISRO Legal &amp; DPDP Management Centre
            </h1>
            <p className="text-xs text-slate-500">
              Manage published policies, legal entity metadata, privacy requests, incidents &amp; retention rules
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/super-admin"
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ← Back to Super Admin
          </Link>
          <Link
            href="/privacy-policy"
            target="_blank"
            className="px-3.5 py-2 rounded-xl bg-[#046A38] text-white text-xs font-bold"
          >
            View Live Policies
          </Link>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-8 space-y-6">
        {toast && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
              toast.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast.text}</span>
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "documents", label: "Legal Documents & Versions", icon: FileText },
              { id: "details", label: "Legal Entity Details", icon: Settings },
              { id: "requests", label: `Privacy Requests (${requestMetrics.total || 0})`, icon: ClipboardList },
              { id: "incidents", label: `Security Incidents (${incidents.length})`, icon: ShieldAlert },
              { id: "retention", label: "Retention & Acceptances", icon: History },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  tab === t.id
                    ? "bg-[#046A38] text-white"
                    : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: DOCUMENTS & VERSIONING */}
        {tab === "documents" && editorDoc && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 space-y-4">
              <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-2">
                <h2 className="font-mono text-xs font-bold uppercase text-slate-500">
                  Select Document
                </h2>
                {(Object.keys(DOC_LABELS) as DocKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSelectedDocKey(k)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between cursor-pointer ${
                      selectedDocKey === k
                        ? "bg-[#046A38] text-white"
                        : "bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span>{DOC_LABELS[k]}</span>
                    {drafts[k] && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[10px] font-bold">
                        Draft
                      </span>
                    )}
                  </button>
                ))}
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-2">
                <h3 className="font-mono text-xs font-bold uppercase text-slate-500">
                  Publication Version History
                </h3>
                {versions.filter((v) => v.document_key === selectedDocKey).length === 0 ? (
                  <p className="text-xs text-slate-400">No archived versions yet.</p>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto text-[11px]">
                    {versions
                      .filter((v) => v.document_key === selectedDocKey)
                      .map((v) => (
                        <div key={v.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                          <div className="font-bold">Version {v.version}</div>
                          <div className="text-slate-500 font-mono">
                            Effective: {v.effective_date || "N/A"} • Published:{" "}
                            {new Date(v.published_at).toLocaleDateString("en-IN")}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-8 p-6 rounded-2xl bg-white border border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Edit {DOC_LABELS[selectedDocKey]}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Publishing validates mandatory legal details and archives the previous version cleanly.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> Preview
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSaveDraftOrPublish("save_document_draft")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" /> Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSaveDraftOrPublish("publish_document")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#046A38] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Publish Update
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Document Title</label>
                  <input
                    type="text"
                    value={editorDoc.title || ""}
                    onChange={(e) => setEditorDoc({ ...editorDoc, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Version Tag</label>
                  <input
                    type="text"
                    value={editorDoc.version || ""}
                    onChange={(e) => setEditorDoc({ ...editorDoc, version: e.target.value })}
                    placeholder="v2.1"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Effective Date</label>
                  <input
                    type="date"
                    value={editorDoc.effectiveDate || ""}
                    onChange={(e) => setEditorDoc({ ...editorDoc, effectiveDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editorDoc.requiresReacceptance)}
                  onChange={(e) =>
                    setEditorDoc({ ...editorDoc, requiresReacceptance: e.target.checked })
                  }
                />
                <span>Prompt active users for renewed acknowledgment when materially updated</span>
              </label>

              <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                {(editorDoc.sections || []).map((sec: any, idx: number) => (
                  <div key={idx} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <input
                      type="text"
                      value={sec.heading || ""}
                      onChange={(e) => {
                        const next = [...editorDoc.sections];
                        next[idx] = { ...next[idx], heading: e.target.value };
                        setEditorDoc({ ...editorDoc, sections: next });
                      }}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                    />
                    <textarea
                      rows={3}
                      value={(sec.body || []).join("\n\n")}
                      onChange={(e) => {
                        const next = [...editorDoc.sections];
                        next[idx] = {
                          ...next[idx],
                          body: e.target.value.split(/\n{2,}/).filter(Boolean),
                        };
                        setEditorDoc({ ...editorDoc, sections: next });
                      }}
                      className="w-full p-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: EDITABLE LEGAL OPERATOR & CONFIDENTIAL GRIEVANCE RECORDS */}
        {tab === "details" && (
          <form onSubmit={handleSaveSettings} className="p-6 rounded-2xl bg-white border border-slate-200 space-y-5">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Service Operator, Business Registration &amp; Grievance Channel
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Keep legal operator status accurate. Personal Grievance Officer contact details are stored privately in admin-only records and are never published on public pages.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-slate-900">Business Registration Status</div>
                  <p className="text-slate-600 mt-0.5">
                    {settings.isRegisteredEntity
                      ? "Registered Legal Entity enabled — official entity name, registration number, and office address will be shown."
                      : "Unregistered SaaS Business — operates under the VISRO SLOT brand without claiming Pvt. Ltd. / LLP corporate status."}
                  </p>
                </div>
                <select
                  value={settings.isRegisteredEntity ? "registered" : "unregistered"}
                  onChange={(e) => {
                    const registered = e.target.value === "registered";
                    setSettings({
                      ...settings,
                      isRegisteredEntity: registered,
                      registrationType: registered
                        ? settings.registrationType && settings.registrationType !== "Unregistered SaaS Business"
                          ? settings.registrationType
                          : "Private Limited Company"
                        : "Unregistered SaaS Business",
                    });
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                >
                  <option value="unregistered">Unregistered SaaS Business (Brand: VISRO SLOT)</option>
                  <option value="registered">Registered Legal Entity (Future Incorporation)</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">Public Brand Name *</label>
                <input
                  type="text"
                  required
                  value={settings.brandName || "VISRO SLOT"}
                  onChange={(e) => setSettings({ ...settings, brandName: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Website URL *</label>
                <input
                  type="url"
                  required
                  value={settings.websiteUrl || ""}
                  onChange={(e) => setSettings({ ...settings, websiteUrl: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                />
              </div>

              {settings.isRegisteredEntity && (
                <>
                  <div>
                    <label className="block font-semibold mb-1">Legal Entity / Company Name *</label>
                    <input
                      type="text"
                      required
                      value={settings.entityName || ""}
                      onChange={(e) => setSettings({ ...settings, entityName: e.target.value })}
                      placeholder="Official registered business name"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Entity Type &amp; Registration Number (Optional)</label>
                    <input
                      type="text"
                      value={settings.registrationNumber || ""}
                      onChange={(e) => setSettings({ ...settings, registrationNumber: e.target.value })}
                      placeholder="e.g. CIN / LLPIN / Udyam / GSTIN"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold mb-1">Registered Office Address *</label>
                    <input
                      type="text"
                      required
                      value={settings.registeredAddress || ""}
                      onChange={(e) => setSettings({ ...settings, registeredAddress: e.target.value })}
                      placeholder="Full registered office address in India"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block font-semibold mb-1">Official Support Email *</label>
                <input
                  type="email"
                  required
                  value={settings.supportEmail || ""}
                  onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Official Privacy Contact Email *</label>
                <input
                  type="email"
                  required
                  value={settings.privacyEmail || ""}
                  onChange={(e) => setSettings({ ...settings, privacyEmail: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Public Official Grievance Channel Name *</label>
                <input
                  type="text"
                  required
                  value={settings.officialGrievanceChannel || "VISRO SLOT Privacy & Grievance Desk"}
                  onChange={(e) =>
                    setSettings({ ...settings, officialGrievanceChannel: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Official Grievance Channel Email *</label>
                <input
                  type="email"
                  required
                  value={settings.grievanceOfficerEmail || ""}
                  onChange={(e) =>
                    setSettings({ ...settings, grievanceOfficerEmail: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Effective Date *</label>
                <input
                  type="date"
                  required
                  value={settings.effectiveDate || ""}
                  onChange={(e) => setSettings({ ...settings, effectiveDate: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                />
              </div>

              <div className="sm:col-span-2 mt-2 p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-3">
                <div className="font-bold text-emerald-950 flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                  Private Grievance Officer Record (Admin-Only — Never Published)
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold mb-1 text-slate-700">Officer Full Name (Private)</label>
                    <input
                      type="text"
                      value={settings.grievanceOfficerName || ""}
                      onChange={(e) =>
                        setSettings({ ...settings, grievanceOfficerName: e.target.value })
                      }
                      placeholder="Stored privately for compliance"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-slate-700">Private Personal Phone</label>
                    <input
                      type="text"
                      value={settings.grievanceOfficerPersonalPhone || ""}
                      onChange={(e) =>
                        setSettings({ ...settings, grievanceOfficerPersonalPhone: e.target.value })
                      }
                      placeholder="Never published publicly"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-slate-700">Private Personal Email</label>
                    <input
                      type="email"
                      value={settings.grievanceOfficerPersonalEmail || ""}
                      onChange={(e) =>
                        setSettings({ ...settings, grievanceOfficerPersonalEmail: e.target.value })
                      }
                      placeholder="Never published publicly"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Privacy Request Deadline (Days — Configurable per DPDP Rules)
                </label>
                <input
                  type="number"
                  min={1}
                  value={settings.privacyRequestSlaDays ?? ""}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      privacyRequestSlaDays: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  placeholder="e.g. 30 or 90 per counsel"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Breach Notification Window (Hours — Configurable)
                </label>
                <input
                  type="number"
                  min={1}
                  value={settings.breachNotificationWindowHours ?? ""}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      breachNotificationWindowHours: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  placeholder="e.g. 72 per rules"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-6 py-2.5 rounded-xl bg-[#046A38] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              Save &amp; Validate Legal Entity Details
            </button>
          </form>
        )}

        {/* TAB 3: PRIVACY REQUESTS DASHBOARD */}
        {tab === "requests" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: "Total", val: requestMetrics.total || 0 },
                { label: "Pending", val: requestMetrics.pending || 0 },
                { label: "Under Review", val: requestMetrics.underReview || 0 },
                { label: "Completed", val: requestMetrics.completed || 0 },
                { label: "Overdue", val: requestMetrics.overdue || 0 },
                { label: "Grievances", val: requestMetrics.grievances || 0 },
                { label: "Deletions", val: requestMetrics.deletions || 0 },
              ].map((m) => (
                <div key={m.label} className="p-3.5 rounded-2xl bg-white border border-slate-200">
                  <div className="text-[10px] font-mono uppercase text-slate-400">{m.label}</div>
                  <div className="font-display text-xl font-black text-slate-900 mt-0.5">{m.val}</div>
                </div>
              ))}
            </div>

            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
              <h2 className="font-display text-base font-bold">Submitted Privacy &amp; Grievance Requests</h2>
              {privacyRequests.length === 0 ? (
                <p className="text-xs text-slate-400">No requests recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {privacyRequests.map((r) => (
                    <div
                      key={r.requestId || r.id}
                      className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#046A38]">
                            {r.requestId || r.id}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold">
                            {r.status}
                          </span>
                          <span className="text-slate-500">{r.requestType}</span>
                        </div>
                        <div className="font-semibold">
                          {r.fullName} ({r.email} • {r.phone})
                        </div>
                        <p className="text-slate-600">{r.details}</p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setReviewingReq(r);
                          setReviewStatus(r.status || "UNDER_REVIEW");
                          setReviewNotes(r.resolution_notes || "");
                        }}
                        className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Review / Respond
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: DATA BREACH & SECURITY INCIDENT MANAGEMENT */}
        {tab === "incidents" && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleCreateIncident}
              className="lg:col-span-5 p-5 rounded-2xl bg-white border border-slate-200 space-y-3 text-xs"
            >
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Log Security Incident / Suspected Breach</span>
              </h2>
              <div>
                <label className="block font-semibold mb-1">Incident Type</label>
                <input
                  type="text"
                  value={newIncident.incidentType}
                  onChange={(e) => setNewIncident({ ...newIncident, incidentType: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Severity</label>
                  <select
                    value={newIncident.severity}
                    onChange={(e) => setNewIncident({ ...newIncident, severity: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Window (Hours)</label>
                  <input
                    type="number"
                    value={newIncident.reportingDeadlineHours}
                    onChange={(e) =>
                      setNewIncident({ ...newIncident, reportingDeadlineHours: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Affected Systems</label>
                <input
                  type="text"
                  value={newIncident.affectedSystems}
                  onChange={(e) => setNewIncident({ ...newIncident, affectedSystems: e.target.value })}
                  placeholder="e.g. Booking API, Customer CRM"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Data Categories Impacted</label>
                <input
                  type="text"
                  value={newIncident.dataCategories}
                  onChange={(e) => setNewIncident({ ...newIncident, dataCategories: e.target.value })}
                  placeholder="e.g. Contact phones, emails"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Incident Summary *</label>
                <textarea
                  required
                  rows={2}
                  value={newIncident.summary}
                  onChange={(e) => setNewIncident({ ...newIncident, summary: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Initial Containment Actions</label>
                <textarea
                  rows={2}
                  value={newIncident.containmentActions}
                  onChange={(e) =>
                    setNewIncident({ ...newIncident, containmentActions: e.target.value })
                  }
                  className="w-full p-2.5 rounded-xl border border-slate-200"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Register Security Incident
              </button>
            </form>

            <div className="lg:col-span-7 p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
              <h2 className="font-display text-base font-bold">Recorded Security Incidents</h2>
              {incidents.length === 0 ? (
                <p className="text-xs text-slate-400">No security incidents logged.</p>
              ) : (
                <div className="space-y-2.5">
                  {incidents.map((inc) => (
                    <div key={inc.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-rose-700">
                          {inc.incident_id || inc.id}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 font-bold text-[10px]">
                          {inc.severity} • {inc.status}
                        </span>
                      </div>
                      <p className="font-semibold">{inc.summary}</p>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Detected: {new Date(inc.detected_at).toLocaleString("en-IN")}
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateIncidentStatus(inc.incident_id || inc.id, {
                              regulatorNotified: !inc.regulator_notified,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold"
                        >
                          Regulator Notified: {inc.regulator_notified ? "YES" : "NO"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateIncidentStatus(inc.incident_id || inc.id, {
                              principalsNotified: !inc.principals_notified,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold"
                        >
                          Affected Users Notified: {inc.principals_notified ? "YES" : "NO"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateIncidentStatus(inc.incident_id || inc.id, {
                              status: "RESOLVED",
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold"
                        >
                          Mark Contained / Resolved
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: RETENTION CONFIG & ACCEPTANCE HISTORY */}
        {tab === "retention" && (
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4 text-xs">
              <h2 className="font-display text-base font-bold">Configured Data Retention Schedules</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Analytics Retention (Days)</label>
                  <input
                    type="number"
                    value={retentionConfig.analytics_retention_days || 90}
                    onChange={(e) =>
                      setRetentionConfig({
                        ...retentionConfig,
                        analytics_retention_days: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Tax &amp; Invoice Ledger (Years)</label>
                  <input
                    type="number"
                    value={retentionConfig.financial_tax_retention_years || 7}
                    onChange={(e) =>
                      setRetentionConfig({
                        ...retentionConfig,
                        financial_tax_retention_years: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await fetch("/api/admin/legal", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "save_retention_config", ...retentionConfig }),
                    });
                    setBusy(false);
                    setToast({ type: "success", text: "Retention configuration saved." });
                  }}
                  className="px-4 py-2 rounded-xl bg-[#046A38] text-white font-bold"
                >
                  Save Retention Rules
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await fetch("/api/super-admin/security", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "RUN_RETENTION_SWEEP" }),
                    });
                    setBusy(false);
                    setToast({ type: "success", text: "Retention cleanup sweep executed cleanly." });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Run Retention Sweep
                </button>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3 text-xs">
              <h2 className="font-display text-base font-bold">Recent Legal Document Acceptances</h2>
              {acceptances.length === 0 ? (
                <p className="text-slate-400">No acceptance logs recorded yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {acceptances.map((a) => (
                    <div key={a.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex justify-between gap-2">
                      <span>
                        <strong>{a.document_name}</strong> ({a.version}) • {a.user_email || a.user_id}
                      </span>
                      <span className="font-mono text-slate-400">
                        {new Date(a.accepted_at).toLocaleDateString("en-IN")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-2 p-5 rounded-2xl bg-white border border-slate-200 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold">
                  Cookie &amp; Privacy Consent Records (Accept All vs Reject Optional)
                </h2>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                    Total: {cookieMetrics.total}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                    Accept All: {cookieMetrics.acceptAll}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-semibold">
                    Reject Optional: {cookieMetrics.rejectOptional}
                  </span>
                </div>
              </div>
              {cookieConsentRecords.length === 0 ? (
                <p className="text-slate-400">No cookie accept/reject records logged yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {cookieConsentRecords.map((rec) => {
                    const isAcceptAll = String(rec.choice || "").toUpperCase() === "ACCEPT_ALL";
                    return (
                      <div
                        key={rec.id}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isAcceptAll
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {isAcceptAll ? "Accept All" : "Reject Optional"}
                          </span>
                          <span className="font-semibold text-slate-800">
                            {rec.user_email || rec.user_id || rec.visitor_id || "Anonymous Visitor"}
                          </span>
                          <span className="text-slate-500">
                            {rec.page || "/"} • {rec.source || "COOKIE_BANNER"}
                          </span>
                        </div>
                        <span className="font-mono text-slate-400">
                          {rec.recorded_at
                            ? new Date(rec.recorded_at).toLocaleString("en-IN")
                            : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Preview Modal */}
      {previewOpen && editorDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-3xl bg-white p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-display text-lg font-bold">{editorDoc.title}</h3>
                <p className="text-xs font-mono text-slate-400">
                  Preview • Version {editorDoc.version} • Effective {editorDoc.effectiveDate}
                </p>
              </div>
              <button type="button" onClick={() => setPreviewOpen(false)} className="p-1.5">
                <X className="w-4 h-4" />
              </button>
            </div>
            {(editorDoc.sections || []).map((s: any, i: number) => (
              <div key={i} className="space-y-1 text-xs">
                <h4 className="font-bold text-slate-900">{s.heading}</h4>
                {(s.body || []).map((p: string, pi: number) => (
                  <p key={pi} className="text-slate-600">{p}</p>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Review Privacy Request Modal */}
      {reviewingReq && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleUpdatePrivacyRequest}
            className="w-full max-w-md rounded-3xl bg-white p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-display text-base font-bold">
                Review {reviewingReq.requestId || reviewingReq.id}
              </h3>
              <button type="button" onClick={() => setReviewingReq(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Status</label>
              <select
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              >
                <option value="SUBMITTED">Submitted</option>
                <option value="VERIFICATION_REQUIRED">Verification Required</option>
                <option value="UNDER_REVIEW">Under Review</option>
                <option value="ADDITIONAL_INFO_REQUIRED">Additional Information Required</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected with Reason</option>
                <option value="COMPLETED">Completed</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Resolution / Response Note</label>
              <textarea
                rows={3}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Explain action taken or rejection reason..."
                className="w-full p-2.5 rounded-xl border border-slate-200"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#046A38] text-white font-bold"
            >
              Update Privacy Request
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
