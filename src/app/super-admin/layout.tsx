"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  BarChart3,
  IndianRupee,
  Building2,
  Repeat,
  CreditCard,
  Share2,
  Activity,
  ShieldAlert,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Bell,
  Calendar,
  Menu,
  X,
  ExternalLink,
  ShieldCheck,
  User,
  Users,
  Star,
  Mail,
  Volume2,
  VolumeX,
  MessageSquareQuote,
} from "lucide-react";
import { VisroSlotLogo } from "@/components/brand/VisroSlotLogo";
import {
  AdminContactAlertProvider,
  useAdminContactInbox,
} from "@/components/super-admin/AdminContactAlertProvider";

const navItems = [
  { name: "Overview", href: "/super-admin", icon: LayoutDashboard },
  { name: "Users & Controls", href: "/super-admin/users", icon: Users },
  { name: "Website Analytics", href: "/super-admin/analytics", icon: BarChart3 },
  { name: "Sales & Revenue", href: "/super-admin/revenue", icon: IndianRupee },
  { name: "Businesses", href: "/super-admin/businesses", icon: Building2 },
  { name: "Subscriptions", href: "/super-admin/subscriptions", icon: Repeat },
  { name: "Payments", href: "/super-admin/payments", icon: CreditCard },
  { name: "Messages", href: "/super-admin/messages", icon: Mail },
  { name: "Feedback Reports", href: "/super-admin/feedback", icon: MessageSquareQuote },
  { name: "Review Moderation", href: "/super-admin/reviews", icon: Star },
  { name: "Marketing Sources", href: "/super-admin/marketing", icon: Share2 },
  { name: "System Health", href: "/super-admin/health", icon: Activity },
  { name: "Legal & DPDP", href: "/admin/legal", icon: ShieldCheck },
  { name: "Audit Logs", href: "/super-admin/audit", icon: ShieldAlert },
  { name: "Settings", href: "/super-admin/settings", icon: Settings },
];

function AdminMessagesNavBadge({ collapsed }: { collapsed: boolean }) {
  const { counts } = useAdminContactInbox();
  if (counts.unreadCount <= 0) return null;
  if (collapsed) {
    return (
      <span className="ml-auto text-[10px] font-bold text-[#046A38]" aria-label={`${counts.unreadCount} unread messages`}>
        {counts.unreadCount > 9 ? "9+" : counts.unreadCount}
      </span>
    );
  }
  return (
    <span className="ml-auto px-1.5 py-0.5 rounded-full bg-[#046A38] text-white text-[10px] font-bold tabular-nums">
      {counts.unreadCount > 99 ? "99+" : counts.unreadCount}
    </span>
  );
}

function AdminHeaderInboxControls() {
  const { counts, soundEnabled, toggleSound } = useAdminContactInbox();
  return (
    <div className="flex items-center gap-2">
      <Link
        href="/super-admin/messages"
        className={`text-xs font-medium flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors ${
          counts.unreadCount > 0
            ? "bg-[#EBF4EE] border-[#A7D2B8] text-[#046A38] font-semibold"
            : "border-slate-200 text-slate-700 hover:bg-slate-50"
        }`}
        title="Contact Us Admin Inbox"
      >
        <Mail className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Inbox</span>
        {counts.unreadCount > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-[#046A38] text-white text-[10px] font-bold leading-none tabular-nums">
            {counts.unreadCount}
          </span>
        )}
      </Link>

      <button
        type="button"
        onClick={() => void toggleSound()}
        title="Toggle new message notification sound"
        className={`text-xs font-medium flex items-center gap-1 px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
          soundEnabled
            ? "bg-[#EBF4EE] border-[#A7D2B8] text-[#046A38]"
            : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
        }`}
      >
        {soundEnabled ? (
          <Volume2 className="w-3.5 h-3.5" />
        ) : (
          <VolumeX className="w-3.5 h-3.5" />
        )}
        <span className="hidden md:inline">{soundEnabled ? "Sound ON" : "Sound OFF"}</span>
      </button>
    </div>
  );
}

function AdminBellContactSummary({ onClose }: { onClose: () => void }) {
  const { messages, counts } = useAdminContactInbox();
  const unreadMessages = messages.filter((m) => m.read_status === "UNREAD").slice(0, 3);
  if (unreadMessages.length === 0) return null;
  return (
    <div className="border-b border-slate-200 bg-[#F4F9F5]">
      <div className="px-4 py-2 flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#046A38]">
          Contact Messages ({counts.unreadCount} Unread)
        </span>
        <Link
          href="/super-admin/messages"
          onClick={onClose}
          className="text-[11px] font-semibold text-[#046A38] hover:underline"
        >
          Open Inbox
        </Link>
      </div>
      <div className="divide-y divide-[#E2ECE4]">
        {unreadMessages.map((msg) => (
          <Link
            key={msg.id}
            href={`/super-admin/messages?id=${encodeURIComponent(msg.id)}`}
            onClick={onClose}
            className="block px-4 py-2.5 hover:bg-[#EBF4EE] transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#202923] truncate">
                {msg.customer_name}
              </span>
              <span className="text-[10px] font-semibold text-[#046A38] shrink-0">
                {msg.phone}
              </span>
            </div>
            <div className="text-[11px] text-[#4A5A50] truncate mt-0.5">
              {msg.message}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  // If on login page, render children directly without dashboard shell
  const isLoginPage = pathname === "/super-admin/login";

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [adminUser, setAdminUser] = useState<{ email: string; uid: string } | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Notification Center state
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<
    Array<{
      id: string;
      title: string;
      detail: string;
      time: string;
      href: string;
      tone: "gold" | "emerald" | "rose";
    }>
  >([]);
  const notifContainerRef = useRef<HTMLDivElement>(null);

  // Enforce clean Light Theme inside the Super Admin portal
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.remove("dark");
    document.documentElement.classList.add("light");
  }, [pathname]);

  // Restore read notification IDs
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem("visro_admin_read_notifs_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setReadNotifIds(parsed);
      }
    } catch {}
  }, []);

  const loadAdminNotifications = async () => {
    setNotifLoading(true);
    try {
      const res = await fetch("/api/super-admin/data?range=7d", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const items: Array<{
        id: string;
        title: string;
        detail: string;
        time: string;
        href: string;
        tone: "gold" | "emerald" | "rose";
        sortTs: number;
      }> = [];

      const formatShort = (iso: any) => {
        if (!iso) return "Recent";
        const d = new Date(iso);
        return Number.isNaN(d.getTime())
          ? "Recent"
          : d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
      };

      const toMs = (iso: any) => {
        if (!iso) return 0;
        const t = new Date(iso).getTime();
        return Number.isNaN(t) ? 0 : t;
      };

      if (Array.isArray(data.planPurchases)) {
        for (const p of data.planPurchases.slice(0, 6)) {
          items.push({
            id: `purchase:${p.id}`,
            title: p.is_trial_authorization
              ? `Trial Mandate • ₹${p.amount}`
              : `Plan Purchase • ₹${p.amount}`,
            detail: `${p.business_name || p.customer_email} (${p.plan || "trial"})`,
            time: formatShort(p.created_at),
            href: "/super-admin/users",
            tone: p.status === "failed" ? "rose" : "emerald",
            sortTs: toMs(p.created_at),
          });
        }
      }

      if (Array.isArray(data.users)) {
        for (const u of data.users.slice(0, 5)) {
          items.push({
            id: `user:${u.id}`,
            title: `User Account • ${u.fullName || u.email}`,
            detail: `${u.businessName || "No business"} • Plan: ${String(u.plan || "trial").replace(/_/g, " ")}`,
            time: formatShort(u.created_at),
            href: "/super-admin/users",
            tone: u.suspended ? "rose" : "gold",
            sortTs: toMs(u.created_at),
          });
        }
      }

      if (Array.isArray(data.auditLogs)) {
        for (const log of data.auditLogs.slice(0, 4)) {
          items.push({
            id: `audit:${log.id}`,
            title: `Audit • ${String(log.action || "EVENT").replace(/_/g, " ")}`,
            detail: `${log.actorEmail || "Admin"} (${log.targetId || "platform"})`,
            time: formatShort(log.timestamp),
            href: "/super-admin/audit",
            tone: "gold",
            sortTs: toMs(log.timestamp),
          });
        }
      }

      items.sort((a, b) => b.sortTs - a.sortTs);
      setNotifications(items.slice(0, 12).map(({ sortTs: _s, ...rest }) => rest));
    } catch (e) {
      console.warn("Admin notifications fetch notice:", e);
    } finally {
      setNotifLoading(false);
    }
  };

  // Close notification dropdown on outside click
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  // Check admin session
  useEffect(() => {
    if (isLoginPage) return;

    fetch("/api/super-admin/session")
      .then((res) => {
        if (!res.ok) {
          router.replace("/super-admin/login");
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (data && data.authenticated) {
          setAdminUser({
            email: data.user?.email || data.email || "rajkumar50036@gmail.com",
            uid: data.user?.uid || data.uid || "",
          });
          loadAdminNotifications();
        }
      })
      .catch(() => {
        // Only redirect if error
      });
  }, [pathname, isLoginPage, router]);

  const unreadCount = notifications.filter((n) => !readNotifIds.includes(n.id)).length;

  const markAllNotificationsRead = () => {
    const allIds = notifications.map((n) => n.id);
    setReadNotifIds(allIds);
    try {
      window.localStorage.setItem("visro_admin_read_notifs_v1", JSON.stringify(allIds));
    } catch {}
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/super-admin/session", { method: "DELETE" });
      router.replace("/super-admin/login");
      router.refresh();
    } catch (e) {
      console.error("Logout error:", e);
      router.replace("/super-admin/login");
    } finally {
      setLoggingOut(false);
    }
  };

  if (isLoginPage) {
    return <>{children}</>;
  }

  return (
    <AdminContactAlertProvider enabled={!isLoginPage && Boolean(adminUser)}>
    <div className="min-h-screen bg-[#FAF9F6] text-slate-900 flex font-sans antialiased selection:bg-[#C49A46] selection:text-white">
      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/35 backdrop-blur-xs md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Sidebar (Light Theme) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 bg-white text-slate-800 transition-all duration-300 flex flex-col justify-between border-r border-slate-200/90 shadow-xs ${
          collapsed ? "w-20" : "w-64"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}
      >
        <div>
          {/* Brand Logo Header */}
          <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200/80">
            <Link href="/super-admin" className="flex items-center gap-3 overflow-hidden">
              <VisroSlotLogo variant="emblem" size="sm" href="" />
              {!collapsed && (
                <div className="flex flex-col">
                  <span className="font-display text-sm font-extrabold tracking-tight text-[#123C30]">
                    VISROSLOT
                  </span>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#C49A46] font-semibold">
                    Admin Portal
                  </span>
                </div>
              )}
            </Link>

            {/* Desktop collapse button */}
            <button
              onClick={() => setCollapsed(!collapsed)}
              className="hidden md:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>

            {/* Mobile close button */}
            <button
              onClick={() => setMobileOpen(false)}
              className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Items */}
          <nav className="p-3 space-y-1 overflow-y-auto max-h-[calc(100vh-140px)]">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href || (item.href !== "/super-admin" && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-all ${
                    isActive
                      ? "bg-[#123C30] text-white font-semibold shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                  title={collapsed ? item.name : undefined}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-[#C49A46]" : ""}`} />
                  {!collapsed && <span className="truncate">{item.name}</span>}
                  {item.href === "/super-admin/messages" && (
                    <AdminMessagesNavBadge collapsed={collapsed} />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer Account & Logout */}
        <div className="p-3 border-t border-slate-200/80 bg-[#FAF9F6]">
          <div className="flex items-center justify-between gap-2">
            {!collapsed && (
              <div className="min-w-0 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#123C30]/10 border border-[#C49A46]/40 flex items-center justify-center text-[#123C30] text-xs font-bold shrink-0">
                  A
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {adminUser?.email || "Super Admin"}
                  </div>
                  <div className="text-[10px] font-mono text-[#C49A46] font-semibold">Super Admin</div>
                </div>
              </div>
            )}
            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="p-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
              title="Secure Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className={`flex-1 flex flex-col min-h-screen transition-all duration-300 ${collapsed ? "md:pl-20" : "md:pl-64"}`}>
        {/* Top Header Bar (Light Theme) */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs font-semibold text-slate-700 hidden sm:inline">
              VISROSLOT Admin Console
            </span>
          </div>

          <div className="flex items-center gap-3">
            <AdminHeaderInboxControls />

            <Link
              href="/"
              target="_blank"
              className="text-xs text-slate-700 hover:text-[#123C30] font-medium flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              <span>View Live Site</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>

            <div className="h-4 w-px bg-slate-200" />

            {/* Interactive Admin Notification Center */}
            <div className="relative" ref={notifContainerRef}>
              <button
                type="button"
                aria-label="Admin notifications"
                onClick={() => {
                  const nextOpen = !notifOpen;
                  setNotifOpen(nextOpen);
                  if (nextOpen) loadAdminNotifications();
                }}
                className="p-2 rounded-xl text-slate-700 hover:bg-slate-100 border border-transparent hover:border-slate-200 transition-colors relative cursor-pointer"
                title="Platform Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C49A46] text-[#101A2B] text-[9px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-2xl bg-white border border-slate-200 shadow-xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-[#FAF9F6]">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Admin Notifications
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {unreadCount > 0 ? `${unreadCount} unread update(s)` : "All caught up"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={loadAdminNotifications}
                        className="text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {notifLoading ? "Loading..." : "Refresh"}
                      </button>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="text-[11px] font-semibold text-[#123C30] hover:underline cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>

                  <AdminBellContactSummary onClose={() => setNotifOpen(false)} />

                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifLoading && notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        Loading platform activity...
                      </div>
                    ) : notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        No recent alerts yet.
                      </div>
                    ) : (
                      notifications.map((item) => {
                        const isRead = readNotifIds.includes(item.id);
                        return (
                          <Link
                            key={item.id}
                            href={item.href}
                            onClick={() => setNotifOpen(false)}
                            className={`block px-4 py-3 hover:bg-slate-50 transition-colors ${
                              isRead ? "opacity-70" : "bg-amber-50/30"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className={`text-xs font-semibold ${
                                  item.tone === "rose"
                                    ? "text-rose-700"
                                    : item.tone === "emerald"
                                    ? "text-emerald-700"
                                    : "text-slate-900"
                                }`}
                              >
                                {item.title}
                              </span>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {item.time}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                              {item.detail}
                            </div>
                          </Link>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Dynamic Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
    </AdminContactAlertProvider>
  );
}
