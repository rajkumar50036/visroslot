"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Copy,
  Inbox,
  Mail,
  MailOpen,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  useAdminContactInbox,
  type AdminContactMessage,
} from "@/components/super-admin/AdminContactAlertProvider";

type FilterKey = "all" | "new" | "unread" | "read" | "resolved";

function formatRelativeTime(isoString?: string | null): string {
  if (!isoString) return "—";
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return isoString;
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 45) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFullTimestamp(isoString?: string | null): string {
  if (!isoString) return "—";
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return isoString;
  return new Date(ts).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function AdminMessagesInboxContent() {
  const searchParams = useSearchParams();
  const deepLinkedId = searchParams.get("id");

  const {
    messages,
    counts,
    loading,
    realtimeMode,
    soundEnabled,
    soundUnlocked,
    autoplayBlocked,
    newlyArrivedIds,
    toggleSound,
    enableSound,
    testSound,
    acknowledgeToast,
    refreshMessages,
    updateMessage,
    deleteMessage,
  } = useAdminContactInbox();

  const [filter, setFilter] = useState<FilterKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingAction, setSavingAction] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [pushSupported, setPushSupported] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const appliedDeepLinkRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const supported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setPushSupported(supported);
    if (!supported) return;

    navigator.serviceWorker
      .getRegistration("/sw.js")
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setPushSubscribed(true);
      })
      .catch(() => {});
  }, []);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    return messages.filter((item) => {
      if (filter === "new" && item.status !== "NEW") return false;
      if (filter === "unread" && item.read_status !== "UNREAD") return false;
      if (filter === "read" && item.read_status !== "READ") return false;
      if (filter === "resolved" && item.status !== "RESOLVED") return false;
      if (q) {
        const hay = `${item.customer_name} ${item.phone} ${item.message}`.toLowerCase();
        const phoneDigits = String(item.phone || "").replace(/\D/g, "");
        if (!hay.includes(q) && (!qDigits || !phoneDigits.includes(qDigits))) return false;
      }
      return true;
    });
  }, [messages, filter, searchQuery]);

  useEffect(() => {
    if (
      deepLinkedId &&
      appliedDeepLinkRef.current !== deepLinkedId &&
      messages.some((m) => m.id === deepLinkedId)
    ) {
      appliedDeepLinkRef.current = deepLinkedId;
      setSelectedId(deepLinkedId);
      return;
    }
    if (selectedId && filteredMessages.some((m) => m.id === selectedId)) {
      return;
    }
    if (filteredMessages.length > 0 && typeof window !== "undefined" && window.innerWidth >= 1024) {
      setSelectedId(filteredMessages[0].id);
    } else if (!filteredMessages.some((m) => m.id === selectedId)) {
      setSelectedId(null);
    }
  }, [deepLinkedId, filteredMessages, messages, selectedId]);

  const selectedMessage: AdminContactMessage | null = useMemo(
    () => messages.find((m) => m.id === selectedId) || null,
    [messages, selectedId]
  );

  useEffect(() => {
    setNoteDraft(selectedMessage?.admin_response || "");
    setConfirmDeleteId(null);
    setCopiedPhone(false);
  }, [selectedMessage?.id, selectedMessage?.admin_response]);

  const runAction = async (
    id: string,
    action: "mark_read" | "mark_unread" | "resolve" | "reopen" | "save_response",
    adminResponse?: string
  ) => {
    setSavingAction(action);
    setActionBanner(null);
    try {
      const updated = await updateMessage(id, action, adminResponse);
      if (!updated) {
        setActionBanner({ type: "err", text: "Could not update message." });
        return;
      }
      acknowledgeToast();
      setActionBanner({
        type: "ok",
        text:
          action === "mark_read"
            ? "Marked as read."
            : action === "mark_unread"
            ? "Marked as unread."
            : action === "resolve"
            ? "Marked as resolved."
            : action === "reopen"
            ? "Message reopened."
            : "Internal note saved.",
      });
    } finally {
      setSavingAction(null);
    }
  };

  const handleDelete = async (id: string) => {
    setSavingAction("delete");
    setActionBanner(null);
    try {
      const ok = await deleteMessage(id);
      if (ok) {
        setConfirmDeleteId(null);
        setSelectedId(null);
        setActionBanner({ type: "ok", text: "Message deleted." });
      } else {
        setActionBanner({ type: "err", text: "Failed to delete message." });
      }
    } finally {
      setSavingAction(null);
    }
  };

  const handleCopyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    } catch {}
  };

  const handleEnableBackgroundPush = async () => {
    if (!pushSupported || pushBusy) return;
    setPushBusy(true);
    setActionBanner(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setActionBanner({
          type: "err",
          text: "Browser notification permission was not granted.",
        });
        return;
      }
      const keyRes = await fetch("/api/push/subscribe", { cache: "no-store" });
      const keyData = await keyRes.json();
      if (!keyRes.ok || !keyData.publicKey) {
        setActionBanner({
          type: "err",
          text: "Push notification keys are not configured on the server.",
        });
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ||
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.publicKey) as BufferSource,
        }));

      const saveRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: subscription.toJSON(),
          businessId: "visroslot_admin_inbox",
        }),
      });
      if (!saveRes.ok) {
        const err = await saveRes.json().catch(() => ({}));
        setActionBanner({
          type: "err",
          text: err?.error || "Could not save push subscription.",
        });
        return;
      }
      setPushSubscribed(true);
      setActionBanner({
        type: "ok",
        text: "Background push notifications enabled for this admin browser.",
      });
    } catch {
      setActionBanner({
        type: "err",
        text: "Could not register background push on this browser.",
      });
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div className="space-y-5 text-[#202923]">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-[#D5DDD7] pb-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-bold tracking-tight text-[#202923]">
              Admin Message Inbox
            </h1>
            {counts.newCount > 0 && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#046A38] text-white">
                {counts.newCount} New
              </span>
            )}
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border border-[#D5DDD7] bg-white text-[#4A5A50]">
              {realtimeMode === "firestore"
                ? "Realtime Firestore Listener"
                : "Live Inbox Sync"}
            </span>
          </div>
          <p className="text-sm text-[#58685E] mt-1">
            Contact Us inquiries persisted in Firestore with real-time audible alerts.
          </p>
        </div>

        {/* Sound & Sync Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {!soundUnlocked || autoplayBlocked ? (
            <button
              type="button"
              onClick={() => void enableSound()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#046A38] text-white hover:bg-[#034D2B] transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Enable notification sound
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => void toggleSound()}
            data-testid="toggle-contact-sound"
            className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              soundEnabled
                ? "bg-[#EBF4EE] border-[#A7D2B8] text-[#046A38]"
                : "bg-white border-[#D5DDD7] text-[#58685E]"
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>New message notification sound:</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                soundEnabled
                  ? "bg-[#046A38] text-white"
                  : "bg-[#E2E8E4] text-[#58685E]"
              }`}
            >
              {soundEnabled ? "ON" : "OFF"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void testSound()}
            data-testid="test-contact-sound"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white border border-[#D5DDD7] text-[#202923] hover:bg-[#F3F6F4] transition-colors"
          >
            <Bell className="w-3.5 h-3.5 text-[#046A38]" />
            Test sound
          </button>

          {pushSupported && (
            <button
              type="button"
              disabled={pushBusy || pushSubscribed}
              onClick={() => void handleEnableBackgroundPush()}
              title="Receive Web Push alerts when browser supports background notifications"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                pushSubscribed
                  ? "bg-[#EBF4EE] border-[#A7D2B8] text-[#046A38] cursor-default"
                  : "bg-white border-[#D5DDD7] text-[#202923] hover:bg-[#F3F6F4]"
              }`}
            >
              {pushSubscribed ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <BellOff className="w-3.5 h-3.5 text-[#58685E]" />
              )}
              {pushSubscribed ? "Background Push Ready" : "Enable Background Push"}
            </button>
          )}

          <button
            type="button"
            onClick={() => void refreshMessages()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white border border-[#D5DDD7] text-[#202923] hover:bg-[#F3F6F4] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "Total", value: counts.total, key: "all" as FilterKey },
          { label: "New", value: counts.newCount, key: "new" as FilterKey, accent: true },
          { label: "Unread", value: counts.unreadCount, key: "unread" as FilterKey },
          { label: "Read", value: counts.readCount, key: "read" as FilterKey },
          { label: "Resolved", value: counts.resolvedCount, key: "resolved" as FilterKey },
        ].map((stat) => (
          <button
            key={stat.key}
            type="button"
            onClick={() => setFilter(stat.key)}
            className={`text-left px-4 py-3 rounded-xl border transition-colors ${
              filter === stat.key
                ? "border-[#046A38] bg-[#EBF4EE]"
                : "border-[#D5DDD7] bg-white hover:bg-[#F8FAF8]"
            }`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58685E]">
              {stat.label}
            </div>
            <div
              className={`text-2xl font-bold mt-0.5 tabular-nums ${
                stat.accent && stat.value > 0 ? "text-[#046A38]" : "text-[#202923]"
              }`}
            >
              {stat.value}
            </div>
          </button>
        ))}
      </div>

      {actionBanner && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between ${
            actionBanner.type === "ok"
              ? "bg-[#EBF4EE] border-[#A7D2B8] text-[#034D2B]"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-current opacity-70 hover:opacity-100 ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { key: "all", label: `All (${counts.total})` },
              { key: "new", label: `New (${counts.newCount})` },
              { key: "unread", label: `Unread (${counts.unreadCount})` },
              { key: "read", label: `Read (${counts.readCount})` },
              { key: "resolved", label: `Resolved (${counts.resolvedCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filter === tab.key
                  ? "bg-[#046A38] text-white"
                  : "bg-white border border-[#D5DDD7] text-[#4A5A50] hover:bg-[#F3F6F4]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#6B7A70] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, phone, message..."
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-white border border-[#D5DDD7] text-xs text-[#202923] placeholder:text-[#7B8B81] focus:outline-none focus:border-[#046A38]"
          />
        </div>
      </div>

      {/* Main Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <div
          className={`lg:col-span-5 bg-white border border-[#D5DDD7] rounded-xl overflow-hidden ${
            selectedMessage ? "hidden lg:block" : "block"
          }`}
        >
          <div className="px-4 py-3 border-b border-[#D5DDD7] bg-[#F8FAF8] flex items-center justify-between">
            <span className="text-xs font-semibold text-[#4A5A50]">
              {filteredMessages.length} {filteredMessages.length === 1 ? "message" : "messages"}
            </span>
            {counts.unreadCount > 0 && (
              <span className="text-[11px] font-semibold text-[#046A38]">
                {counts.unreadCount} unread
              </span>
            )}
          </div>

          {loading && messages.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7A70]">
              <LoadingText label="Loading" />
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="p-10 text-center">
              <Inbox className="w-8 h-8 text-[#96A59B] mx-auto mb-2" />
              <div className="text-sm font-semibold text-[#202923]">
                No matching messages
              </div>
              <p className="text-xs text-[#6B7A70] mt-1">
                New Contact Us submissions appear here automatically.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E6ECE7] max-h-[620px] overflow-y-auto">
              {filteredMessages.map((item) => {
                const isSelected = selectedMessage?.id === item.id;
                const isUnread = item.read_status === "UNREAD";
                const isAlarmFresh = newlyArrivedIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors flex flex-col gap-1.5 ${
                      isSelected
                        ? "bg-[#EBF4EE] border-l-4 border-l-[#046A38]"
                        : isUnread
                        ? "bg-[#FAFDFB] hover:bg-[#F3F8F4]"
                        : "bg-white hover:bg-[#F8FAF8]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold text-[#202923] truncate">
                          {item.customer_name}
                        </span>
                        {isUnread && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#EBF4EE] text-[#046A38] shrink-0">
                            Unread
                          </span>
                        )}
                        {item.status === "NEW" && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#046A38] text-white shrink-0">
                            New
                          </span>
                        )}
                        {item.status === "RESOLVED" && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#E6ECE7] text-[#4A5A50] shrink-0">
                            Resolved
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#6B7A70] shrink-0">
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>

                    <div className="text-xs font-medium text-[#4A5A50]">
                      {item.phone}
                    </div>

                    <p className="text-xs text-[#202923] line-clamp-2 leading-relaxed">
                      &ldquo;{item.message}&rdquo;
                    </p>

                    <div className="flex items-center gap-2 pt-0.5 text-[11px]">
                      <span
                        className={`font-semibold ${
                          isUnread ? "text-[#046A38]" : "text-[#6B7A70]"
                        }`}
                      >
                        {isUnread ? "Unread" : "Read"}
                      </span>
                      {isAlarmFresh && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EBF4EE] text-[#046A38] font-medium">
                          <Volume2 className="w-3 h-3" />
                          Alarm triggered
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detail Pane */}
        <div
          className={`lg:col-span-7 bg-white border border-[#D5DDD7] rounded-xl overflow-hidden ${
            selectedMessage ? "block" : "hidden lg:block"
          }`}
        >
          {!selectedMessage ? (
            <div className="p-12 text-center">
              <Mail className="w-9 h-9 text-[#96A59B] mx-auto mb-2.5" />
              <div className="text-sm font-semibold text-[#202923]">
                Select a message to view details
              </div>
              <p className="text-xs text-[#6B7A70] mt-1">
                Review the customer&apos;s inquiry, call back directly, record internal notes, or mark it resolved.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E6ECE7]">
              {/* Detail Header */}
              <div className="p-5 bg-[#F8FAF8] flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="lg:hidden text-xs font-semibold text-[#046A38] mb-2 inline-flex items-center gap-1"
                  >
                    &larr; Back to inbox
                  </button>

                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold text-[#202923]">
                      {selectedMessage.customer_name}
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        selectedMessage.status === "RESOLVED"
                          ? "bg-[#E6ECE7] text-[#4A5A50]"
                          : "bg-[#046A38] text-white"
                      }`}
                    >
                      {selectedMessage.status}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                        selectedMessage.read_status === "UNREAD"
                          ? "bg-white border-[#046A38] text-[#046A38]"
                          : "bg-white border-[#D5DDD7] text-[#58685E]"
                      }`}
                    >
                      {selectedMessage.read_status}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap pt-0.5">
                    <a
                      href={`tel:${selectedMessage.phone.replace(/\s+/g, "")}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#046A38] text-white text-xs font-semibold hover:bg-[#034D2B] transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Call {selectedMessage.phone}
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyPhone(selectedMessage.phone)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#D5DDD7] text-xs font-medium text-[#202923] hover:bg-[#F3F6F4]"
                    >
                      <Copy className="w-3.5 h-3.5 text-[#58685E]" />
                      {copiedPhone ? "Copied" : "Copy number"}
                    </button>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  {selectedMessage.read_status === "UNREAD" ? (
                    <button
                      type="button"
                      disabled={Boolean(savingAction)}
                      onClick={() => void runAction(selectedMessage.id, "mark_read")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D5DDD7] text-xs font-semibold text-[#202923] hover:bg-[#F3F6F4]"
                    >
                      <MailOpen className="w-3.5 h-3.5 text-[#046A38]" />
                      Mark as Read
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(savingAction)}
                      onClick={() => void runAction(selectedMessage.id, "mark_unread")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D5DDD7] text-xs font-medium text-[#4A5A50] hover:bg-[#F3F6F4]"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Mark Unread
                    </button>
                  )}

                  {selectedMessage.status !== "RESOLVED" ? (
                    <button
                      type="button"
                      disabled={Boolean(savingAction)}
                      onClick={() => void runAction(selectedMessage.id, "resolve")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#046A38] text-white text-xs font-semibold hover:bg-[#034D2B]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Resolved
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(savingAction)}
                      onClick={() => void runAction(selectedMessage.id, "reopen")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D5DDD7] text-xs font-semibold text-[#202923] hover:bg-[#F3F6F4]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reopen
                    </button>
                  )}
                </div>
              </div>

              {/* Message Body */}
              <div className="p-5 space-y-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58685E] mb-2">
                    Customer Inquiry
                  </div>
                  <div className="p-4 rounded-xl bg-[#F8FAF8] border border-[#E2E8E4] text-sm text-[#202923] whitespace-pre-wrap leading-relaxed">
                    {selectedMessage.message}
                  </div>
                </div>

                {/* Timestamps */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="px-3 py-2.5 rounded-lg bg-[#F8FAF8] border border-[#E6ECE7]">
                    <div className="text-[10px] uppercase tracking-wider text-[#6B7A70] font-semibold">
                      Submitted
                    </div>
                    <div className="font-medium text-[#202923] mt-0.5">
                      {formatFullTimestamp(selectedMessage.created_at)}
                    </div>
                  </div>
                  <div className="px-3 py-2.5 rounded-lg bg-[#F8FAF8] border border-[#E6ECE7]">
                    <div className="text-[10px] uppercase tracking-wider text-[#6B7A70] font-semibold">
                      First Opened
                    </div>
                    <div className="font-medium text-[#202923] mt-0.5">
                      {formatFullTimestamp(selectedMessage.opened_at)}
                    </div>
                  </div>
                  <div className="px-3 py-2.5 rounded-lg bg-[#F8FAF8] border border-[#E6ECE7]">
                    <div className="text-[10px] uppercase tracking-wider text-[#6B7A70] font-semibold">
                      Resolved
                    </div>
                    <div className="font-medium text-[#202923] mt-0.5">
                      {formatFullTimestamp(selectedMessage.resolved_at)}
                    </div>
                  </div>
                </div>

                {/* Admin Response / Note */}
                <div className="space-y-2 pt-1">
                  <label
                    htmlFor="admin-response-note"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#58685E]"
                  >
                    Internal Admin Response / Follow-up Note
                  </label>
                  <textarea
                    id="admin-response-note"
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Add call notes, follow-up details, or response summary..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#D5DDD7] text-xs text-[#202923] placeholder:text-[#7B8B81] focus:outline-none focus:border-[#046A38]"
                  />
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <button
                      type="button"
                      disabled={Boolean(savingAction)}
                      onClick={() =>
                        void runAction(selectedMessage.id, "save_response", noteDraft)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#046A38] text-white text-xs font-semibold hover:bg-[#034D2B] disabled:opacity-60"
                    >
                      Save Note
                    </button>

                    {/* Delete confirmation */}
                    {confirmDeleteId === selectedMessage.id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-red-700 font-medium">
                          Delete permanently?
                        </span>
                        <button
                          type="button"
                          disabled={Boolean(savingAction)}
                          onClick={() => void handleDelete(selectedMessage.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-[#D5DDD7] text-xs text-[#4A5A50] hover:bg-[#F3F6F4]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedMessage.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminMessagesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-[#58685E]">
          <LoadingText label="Loading" />
        </div>
      }
    >
      <AdminMessagesInboxContent />
    </Suspense>
  );
}
