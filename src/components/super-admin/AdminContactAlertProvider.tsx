"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { collection, onSnapshot } from "firebase/firestore";
import { BellRing, Mail, Volume2, VolumeX, X, ArrowRight } from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import {
  playContactMessageChime,
  unlockNotificationAudio,
} from "@/lib/sound/soundEffects";

export interface AdminContactMessage {
  id: string;
  customer_name: string;
  phone: string;
  phone_digits?: string;
  message: string;
  status: "NEW" | "IN_PROGRESS" | "RESOLVED" | string;
  read_status: "UNREAD" | "READ" | string;
  admin_response?: string | null;
  created_at: string;
  updated_at?: string;
  opened_at?: string | null;
  resolved_at?: string | null;
}

export interface ContactCounts {
  total: number;
  newCount: number;
  unreadCount: number;
  readCount: number;
  resolvedCount: number;
}

interface AdminContactContextValue {
  messages: AdminContactMessage[];
  counts: ContactCounts;
  loading: boolean;
  realtimeMode: "firestore" | "api_sync";
  soundEnabled: boolean;
  soundUnlocked: boolean;
  autoplayBlocked: boolean;
  newlyArrivedIds: Set<string>;
  activeToast: AdminContactMessage | null;
  toggleSound: () => Promise<void>;
  enableSound: () => Promise<boolean>;
  testSound: () => Promise<void>;
  acknowledgeToast: () => void;
  refreshMessages: () => Promise<void>;
  updateMessage: (
    id: string,
    action: "mark_read" | "mark_unread" | "resolve" | "reopen" | "save_response",
    adminResponse?: string
  ) => Promise<AdminContactMessage | null>;
  deleteMessage: (id: string) => Promise<boolean>;
}

const AdminContactContext = createContext<AdminContactContextValue | null>(null);

const SOUND_PREF_KEY = "visro_admin_contact_sound_enabled";
const SEEN_IDS_KEY = "visro_admin_seen_contact_ids_v1";

function loadSeenIdsFromStorage(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(SEEN_IDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.map(String));
    }
  } catch {}
  return new Set();
}

function persistSeenIds(ids: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    const trimmed = Array.from(ids).slice(-500);
    window.localStorage.setItem(SEEN_IDS_KEY, JSON.stringify(trimmed));
  } catch {}
}

export function AdminContactAlertProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  const [messages, setMessages] = useState<AdminContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [realtimeMode, setRealtimeMode] = useState<"firestore" | "api_sync">("api_sync");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [soundUnlocked, setSoundUnlocked] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [activeToast, setActiveToast] = useState<AdminContactMessage | null>(null);
  const [newlyArrivedIds, setNewlyArrivedIds] = useState<Set<string>>(new Set());

  const soundEnabledRef = useRef(true);
  const isBaselineSeededRef = useRef(false);
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window === "undefined") return;
    seenIdsRef.current = loadSeenIdsFromStorage();
    try {
      const savedPref = window.localStorage.getItem(SOUND_PREF_KEY);
      const isOff = savedPref === "false";
      setSoundEnabled(!isOff);
      soundEnabledRef.current = !isOff;
    } catch {}
  }, []);

  // Any first pointer/keyboard gesture unlocks browser WebAudio cleanly
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const handleUnlock = async () => {
      const ok = await unlockNotificationAudio();
      if (ok) {
        setSoundUnlocked(true);
        setAutoplayBlocked(false);
      }
    };
    window.addEventListener("pointerdown", handleUnlock, { once: true });
    window.addEventListener("keydown", handleUnlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", handleUnlock);
      window.removeEventListener("keydown", handleUnlock);
    };
  }, [enabled]);

  const enableSound = useCallback(async () => {
    const ok = await unlockNotificationAudio();
    setSoundUnlocked(ok);
    if (ok) {
      setAutoplayBlocked(false);
      setSoundEnabled(true);
      soundEnabledRef.current = true;
      try {
        window.localStorage.setItem(SOUND_PREF_KEY, "true");
      } catch {}
    }
    return ok;
  }, []);

  const toggleSound = useCallback(async () => {
    const next = !soundEnabledRef.current;
    setSoundEnabled(next);
    soundEnabledRef.current = next;
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, next ? "true" : "false");
    } catch {}
    if (next) {
      const ok = await unlockNotificationAudio();
      setSoundUnlocked(ok);
      if (ok) setAutoplayBlocked(false);
    } else {
      setAutoplayBlocked(false);
    }
  }, []);

  const testSound = useCallback(async () => {
    await unlockNotificationAudio();
    const res = await playContactMessageChime({ volume: 0.7, vibrate: true });
    if (res.played) {
      setSoundUnlocked(true);
      setAutoplayBlocked(false);
    } else if (res.blockedByAutoplay) {
      setAutoplayBlocked(true);
    }
  }, []);

  const acknowledgeToast = useCallback(() => {
    setActiveToast(null);
  }, []);

  const reconcileMessages = useCallback((incomingList: AdminContactMessage[]) => {
    const sorted = [...incomingList].sort((a, b) =>
      String(b.created_at || "").localeCompare(String(a.created_at || ""))
    );

    if (!isBaselineSeededRef.current) {
      // Initial page load / refresh: mark loaded messages as known so existing messages never trigger alarms
      for (const m of sorted) {
        seenIdsRef.current.add(m.id);
      }
      persistSeenIds(seenIdsRef.current);
      isBaselineSeededRef.current = true;
      setMessages(sorted);
      setLoading(false);
      return;
    }

    const freshArrivals: AdminContactMessage[] = [];
    for (const m of sorted) {
      if (!seenIdsRef.current.has(m.id)) {
        seenIdsRef.current.add(m.id);
        const isUnread = String(m.read_status || "UNREAD").toUpperCase() === "UNREAD";
        const isNew = String(m.status || "NEW").toUpperCase() === "NEW";
        if (isUnread && isNew) {
          freshArrivals.push(m);
        }
      }
    }

    if (freshArrivals.length > 0) {
      persistSeenIds(seenIdsRef.current);
      const newest = freshArrivals[0];
      setActiveToast(newest);
      setNewlyArrivedIds((prev) => {
        const next = new Set(prev);
        for (const f of freshArrivals) next.add(f.id);
        return next;
      });

      if (soundEnabledRef.current) {
        playContactMessageChime({ volume: 0.7, vibrate: true }).then((res) => {
          if (res.played) {
            setSoundUnlocked(true);
            setAutoplayBlocked(false);
          } else if (res.blockedByAutoplay) {
            setAutoplayBlocked(true);
          }
        });
      }
    }

    setMessages(sorted);
    setLoading(false);
  }, []);

  const refreshMessages = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetch("/api/super-admin/messages", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.messages)) {
        reconcileMessages(data.messages);
      }
    } catch {
      setLoading(false);
    }
  }, [enabled, reconcileMessages]);

  // Real-time subscription: Firebase onSnapshot when authenticated client token exists,
  // paired with visible-tab API sync for mobile+passcode sessions.
  useEffect(() => {
    if (!enabled) return;

    refreshMessages();

    let unsubscribeSnapshot: (() => void) | null = null;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;

    const startApiSyncFallback = () => {
      setRealtimeMode("api_sync");
      if (fallbackTimer) return;
      fallbackTimer = setInterval(() => {
        if (typeof document !== "undefined" && document.visibilityState === "visible") {
          refreshMessages();
        }
      }, 15000);
    };

    const { auth, db, isConfigured } = getFirebaseClient();
    if (isConfigured && db && auth?.currentUser) {
      try {
        unsubscribeSnapshot = onSnapshot(
          collection(db, "contact_messages"),
          (snap) => {
            setRealtimeMode("firestore");
            const liveDocs = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as any),
            })) as AdminContactMessage[];
            reconcileMessages(liveDocs);
          },
          () => {
            // If rules block client read (e.g. mobile+passcode without Firebase auth), fall back cleanly
            startApiSyncFallback();
          }
        );
      } catch {
        startApiSyncFallback();
      }
    } else {
      startApiSyncFallback();
    }

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        refreshMessages();
      }
    };
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    return () => {
      if (unsubscribeSnapshot) unsubscribeSnapshot();
      if (fallbackTimer) clearInterval(fallbackTimer);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [enabled, reconcileMessages, refreshMessages]);

  const updateMessage = useCallback(
    async (
      id: string,
      action: "mark_read" | "mark_unread" | "resolve" | "reopen" | "save_response",
      adminResponse?: string
    ): Promise<AdminContactMessage | null> => {
      try {
        const res = await fetch(`/api/super-admin/messages/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, adminResponse }),
        });
        const data = await res.json();
        if (!res.ok || !data?.message) return null;
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? data.message : m))
        );
        if (activeToast?.id === id && (action === "mark_read" || action === "resolve")) {
          setActiveToast(null);
        }
        return data.message;
      } catch {
        return null;
      }
    },
    [activeToast]
  );

  const deleteMessage = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/super-admin/messages/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        if (!res.ok) return false;
        setMessages((prev) => prev.filter((m) => m.id !== id));
        if (activeToast?.id === id) setActiveToast(null);
        return true;
      } catch {
        return false;
      }
    },
    [activeToast]
  );

  const counts = useMemo<ContactCounts>(() => {
    let newCount = 0;
    let unreadCount = 0;
    let readCount = 0;
    let resolvedCount = 0;
    for (const m of messages) {
      const st = String(m.status || "NEW").toUpperCase();
      const rs = String(m.read_status || "UNREAD").toUpperCase();
      if (st === "NEW") newCount++;
      if (rs === "UNREAD") unreadCount++;
      else readCount++;
      if (st === "RESOLVED") resolvedCount++;
    }
    return {
      total: messages.length,
      newCount,
      unreadCount,
      readCount,
      resolvedCount,
    };
  }, [messages]);

  const value: AdminContactContextValue = {
    messages,
    counts,
    loading,
    realtimeMode,
    soundEnabled,
    soundUnlocked,
    autoplayBlocked,
    newlyArrivedIds,
    activeToast,
    toggleSound,
    enableSound,
    testSound,
    acknowledgeToast,
    refreshMessages,
    updateMessage,
    deleteMessage,
  };

  return (
    <AdminContactContext.Provider value={value}>
      {children}

      {/* Non-blocking Real-Time Incoming Contact Message Notification */}
      {enabled && activeToast && (
        <div className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-xl bg-white border border-[#046A38]/40 shadow-lg p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#046A38]/10 text-[#046A38] flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#046A38]">
                    New Message
                  </span>
                  {soundEnabled && !autoplayBlocked && (
                    <span className="text-[10px] text-[#66736A]">• Alarm triggered</span>
                  )}
                </div>
                <div className="text-sm font-semibold text-[#202923] truncate">
                  {activeToast.customer_name}
                </div>
                <div className="text-[11px] font-mono text-[#66736A]">
                  {activeToast.phone}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={acknowledgeToast}
              aria-label="Acknowledge notification"
              className="p-1 rounded-lg text-[#66736A] hover:text-[#202923] hover:bg-[#F8FAF8] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-[#202923] line-clamp-2 bg-[#F8FAF8] border border-[#E8EDE9] rounded-lg px-2.5 py-2">
            &ldquo;{activeToast.message}&rdquo;
          </p>

          {autoplayBlocked && soundEnabled && (
            <button
              type="button"
              onClick={enableSound}
              className="w-full py-1.5 px-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Browser blocked autoplay — click to enable sound</span>
            </button>
          )}

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={acknowledgeToast}
              className="px-3 py-1.5 rounded-lg border border-[#D5DDD7] text-xs font-medium text-[#202923] hover:bg-[#F8FAF8] cursor-pointer"
            >
              Acknowledge
            </button>
            <Link
              href={`/super-admin/messages?id=${encodeURIComponent(activeToast.id)}`}
              onClick={acknowledgeToast}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Open Message</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      )}
    </AdminContactContext.Provider>
  );
}

export function useAdminContactInbox() {
  const ctx = useContext(AdminContactContext);
  if (!ctx) {
    throw new Error("useAdminContactInbox must be used inside AdminContactAlertProvider");
  }
  return ctx;
}
