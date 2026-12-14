"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import { downloadMonthlyStatementPdf } from "@/lib/export/pdfStatement";
import {
  CalendarCheck2,
  Users,
  Clock,
  TrendingUp,
  Copy,
  Check,
  ExternalLink,
  Phone,
  ArrowRight,
  Loader2,
  CalendarDays,
  CreditCard,
  LogOut,
  AlertCircle,
  Sparkles,
  Building2,
  Lock,
  Share2,
  QrCode,
  CheckCircle2,
  XCircle,
  UserX,
  ChevronRight,
  BarChart3,
  PieChart,
  UserCheck,
  Calendar,
  IndianRupee,
  Activity,
  Briefcase,
  Download,
  MessageCircle,
} from "lucide-react";
import QRCode from "qrcode";
import { getFirebaseClient } from "@/lib/firebase/client";
import { collection, query, where, getDocs, updateDoc, doc, getDoc } from "firebase/firestore";
import { Appointment, Business } from "@/types/database";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { getUserPersonalBusiness, OWNER_EMAIL } from "@/lib/auth/userBusiness";
import { BookingAlarmManager } from "@/components/dashboard/BookingAlarmManager";
import { WalkInCustomerQuickBar } from "@/components/customers/WalkInCustomerQuickBar";
import { LoadingText } from "@/components/ui/LoadingText";
import {
  buildOwnerDashboardGreeting,
  getMsUntilNextGreetingBoundary,
  resolveEffectiveTimezone,
  openWhatsAppShare,
  triggerBookingShare,
  downloadStoreQrPng,
} from "@/lib/utils/ownerGreetingAndShare";

export default function OverviewPage() {
  const router = useRouter();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [business, setBusiness] = useState<Business | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isFounder, setIsFounder] = useState(false);
  const [subscription, setSubscription] = useState<any>(null);
  const [entitlements, setEntitlements] = useState<any>(null);
  const [userData, setUserData] = useState<any>(null);
  const [authDisplayName, setAuthDisplayName] = useState<string | null>(null);
  const [hasServices, setHasServices] = useState(false);
  const [hasStaff, setHasStaff] = useState(false);
  const [storeQrDataUrl, setStoreQrDataUrl] = useState<string>("");
  const [downloadingQr, setDownloadingQr] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [savingDiscoveryToggle, setSavingDiscoveryToggle] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [liveTime, setLiveTime] = useState<Date>(() => new Date());

  // Hydration-safe real-time boundary scheduler (recomputes automatically at 5am, 12pm, 5pm, 9pm, midnight in business timezone)
  useEffect(() => {
    setMounted(true);
    setLiveTime(new Date());
    let timeoutId: number | null = null;

    const scheduleNextBoundary = () => {
      const ms = getMsUntilNextGreetingBoundary(new Date(), business?.timezone);
      timeoutId = window.setTimeout(() => {
        setLiveTime(new Date());
        scheduleNextBoundary();
      }, ms);
    };

    scheduleNextBoundary();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [business?.timezone]);

  const [reportMonth, setReportMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });

  useEffect(() => {
    async function loadOverview() {
      setLoading(true);

      const { auth, db, isConfigured } = getFirebaseClient();

      if (!isConfigured || !db) {
        setLoading(false);
        return;
      }

      try {
        if (auth && !auth.currentUser && typeof (auth as any).authStateReady === "function") {
          await (auth as any).authStateReady().catch(() => {});
        }
        const uid =
          auth?.currentUser?.uid ||
          (typeof document !== "undefined" &&
            (document.cookie.match(/visroslot_session=([^;]+)/)?.[1] ||
              document.cookie.match(/slotora_session=([^;]+)/)?.[1]));

        if (uid) {
          if (auth?.currentUser?.displayName) {
            setAuthDisplayName(auth.currentUser.displayName);
          }
          const [userSnap, userCtx] = await Promise.all([
            getDoc(doc(db, "users", uid)).catch(() => null),
            getUserPersonalBusiness(db, uid, auth?.currentUser?.email),
          ]);

          if (userSnap?.exists()) {
            setUserData(userSnap.data());
          } else if (userCtx.userData) {
            setUserData(userCtx.userData);
          }

          if (userCtx.isOwner || userCtx.userEmail === OWNER_EMAIL) {
            setIsFounder(true);
          }
          if (userCtx.entitlements) {
            setEntitlements(userCtx.entitlements);
          }

          if (userCtx.business) {
            const bId = userCtx.business.id;
            setBusiness(userCtx.business);

            try {
              const [apptsSnap, servicesSnap, staffSnap, subSnap] = await Promise.all([
                getDocs(query(collection(db, "appointments"), where("business_id", "==", bId))),
                getDocs(query(collection(db, "services"), where("business_id", "==", bId))),
                getDocs(query(collection(db, "staff"), where("business_id", "==", bId))),
                userCtx.subscription
                  ? Promise.resolve(null)
                  : getDocs(query(collection(db, "subscriptions"), where("business_id", "==", bId))),
              ]);

              setHasServices(!servicesSnap.empty);
              setHasStaff(!staffSnap.empty);

              const list = apptsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as Appointment[];
              list.sort((a, b) => {
                const dateDiff = (b.appointment_date || "").localeCompare(a.appointment_date || "");
                if (dateDiff !== 0) return dateDiff;
                return (b.start_time || "").localeCompare(a.start_time || "");
              });
              setAppointments(list);

              if (userCtx.subscription) {
                setSubscription(userCtx.subscription);
              } else if (subSnap && !subSnap.empty) {
                setSubscription(subSnap.docs[0].data());
              } else if (uid) {
                const userSubSnap = await getDocs(
                  query(collection(db, "subscriptions"), where("user_id", "==", uid))
                );
                if (!userSubSnap.empty) {
                  setSubscription(userSubSnap.docs[0].data());
                }
              }
            } catch {
              const ctxRes = await authFetch("/api/business/context?includeOverview=1", { cache: "no-store" }).catch(() => null);
              if (ctxRes?.ok) {
                const ctxJson = await ctxRes.json().catch(() => null);
                if (ctxJson?.userData) setUserData(ctxJson.userData);
                if (ctxJson?.subscription) setSubscription(ctxJson.subscription);
                setHasServices(Boolean(ctxJson?.hasServices));
                setHasStaff(Boolean(ctxJson?.hasStaff));
                const list = (ctxJson?.appointments || []) as Appointment[];
                list.sort((a, b) => {
                  const dateDiff = (b.appointment_date || "").localeCompare(a.appointment_date || "");
                  if (dateDiff !== 0) return dateDiff;
                  return (b.start_time || "").localeCompare(a.start_time || "");
                });
                setAppointments(list);
              }
            }
          } else {
            // Strict Privacy: Do not leak another user's business
            setBusiness(null);
            setAppointments([]);
            setSubscription(null);
            setHasServices(false);
            setHasStaff(false);
          }
        } else {
          // If no authenticated user, strictly redirect to login (tenant privacy)
          if (typeof window !== "undefined") {
            router.push("/login");
            return;
          }
        }
      } catch (err) {
        console.error("Error loading overview:", err);
      } finally {
        setLoading(false);
      }
    }

    loadOverview();
  }, [router]);

  // Sync live Razorpay AutoPay status (detect if AutoPay is still ON vs turned OFF in UPI app, or deducted after Day 7)
  const syncCheckedRef = React.useRef<string | null>(null);
  useEffect(() => {
    const busId = business?.id;
    if (!busId || syncCheckedRef.current === busId) return;
    const subSt = String(subscription?.subscriptionStatus || subscription?.status || (business as any)?.subscription_status || "").toUpperCase();
    const rzpSubId = String(subscription?.razorpay_subscription_id || subscription?.razorpaySubscriptionId || "");
    const expStr = subscription?.trialEndAt || subscription?.trial_end_at || subscription?.expires_at || (business as any)?.trial_ends_at || (business as any)?.subscription_expires_at;
    const expPassed = expStr && new Date(expStr).getTime() < Date.now();
    const isCurrentlyPaused = (business as any)?.publicBookingStatus === "PAUSED";
    const hasAutoPayMandate = rzpSubId.startsWith("sub_") || subSt === "TRIALING" || subSt === "TRIAL";
    if (hasAutoPayMandate || expPassed || isCurrentlyPaused) {
      syncCheckedRef.current = busId;
      authFetch("/api/subscription/sync-mandate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: busId }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (d?.success && d?.subscriptionStatus) {
            const mandateIsOff =
              d.mandateStatus === "REVOKED_VIA_UPI_APP" ||
              d.mandateStatus === "REVOKED_OR_UNPAID" ||
              d.mandateStatus === "HALTED" ||
              d.paused === true;
            setBusiness((prev: any) =>
              prev
                ? {
                    ...prev,
                    publicBookingStatus: d.paused ? "PAUSED" : "ACTIVE",
                    publicBookingPauseReason: d.paused ? (d.pauseReason || null) : null,
                    auto_debit_enabled: !mandateIsOff,
                    mandateStatus: d.mandateStatus || prev.mandateStatus,
                    subscription_status: String(d.subscriptionStatus || prev.subscription_status).toLowerCase(),
                  }
                : prev
            );
            setSubscription((prev: any) =>
              prev
                ? {
                    ...prev,
                    status: String(d.subscriptionStatus || prev.status).toLowerCase(),
                    subscriptionStatus: d.subscriptionStatus || prev.subscriptionStatus,
                    auto_debit_enabled: !mandateIsOff,
                    mandateStatus: d.mandateStatus || prev.mandateStatus,
                  }
                : prev
            );
          }
        })
        .catch(() => {});
    }
  }, [business?.id, subscription?.status, subscription?.subscriptionStatus, subscription?.razorpay_subscription_id]);

  // Key Calculations from Firestore Records (timezone-aware today key)
  const now = liveTime;
  const effectiveTimezone = resolveEffectiveTimezone(business?.timezone);
  const todayStr = (() => {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: effectiveTimezone }).format(now);
    } catch {
      return now.toISOString().split("T")[0];
    }
  })();

  const todayAppointments = appointments.filter((a) => a.appointment_date === todayStr);
  const todayCompletedRevenue = todayAppointments
    .filter((a) => a.status === "CONFIRMED" || a.status === "COMPLETED")
    .reduce((sum, a) => sum + (Number(a.service_price) || 0), 0);
  const todayBookedRevenue = todayAppointments
    .filter((a) => a.status !== "CANCELLED")
    .reduce((sum, a) => sum + (Number(a.service_price) || 0), 0);
  const upcomingAppointments = appointments.filter(
    (a) => a.appointment_date > todayStr && a.status !== "CANCELLED"
  );
  const completedAppointments = appointments.filter((a) => a.status === "COMPLETED");
  const cancelledAppointments = appointments.filter((a) => a.status === "CANCELLED");
  const noShowAppointments = appointments.filter((a) => a.status === "NO_SHOW");
  const pendingAppointments = appointments.filter((a) => a.status === "PENDING");
  const confirmedAppointments = appointments.filter((a) => a.status === "CONFIRMED");

  // Booked Service Value (Total valid pipeline) vs Collected Revenue (Completed)
  const bookedServiceValue = appointments
    .filter((a) => a.status !== "CANCELLED")
    .reduce((sum, a) => sum + (Number(a.service_price) || 0), 0);

  const collectedRevenue = appointments
    .filter((a) => a.status === "CONFIRMED" || a.status === "COMPLETED")
    .reduce((sum, a) => sum + (Number(a.service_price) || 0), 0);

  const pendingRevenue = appointments
    .filter((a) => a.status === "CONFIRMED" || a.status === "PENDING")
    .reduce((sum, a) => sum + (Number(a.service_price) || 0), 0);

  const uniqueClientsCount = new Set(
    appointments
      .map((a) => a.customer_phone || a.customer_email || a.customer_name)
      .filter(Boolean)
  ).size;

  // 7-Day Booking Trends (Last 7 Days)
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    const dStr = d.toISOString().split("T")[0];
    const dayName = d.toLocaleDateString("en-IN", { weekday: "short" });
    const dayAppts = appointments.filter((a) => a.appointment_date === dStr);
    const dayCompleted = dayAppts.filter((a) => a.status === "COMPLETED").length;
    const dayCancelled = dayAppts.filter((a) => a.status === "CANCELLED").length;
    return {
      dateStr: dStr,
      dayName,
      formattedDate: d.toLocaleDateString("en-IN", { month: "short", day: "numeric" }),
      count: dayAppts.length,
      completed: dayCompleted,
      cancelled: dayCancelled,
      isToday: dStr === todayStr,
    };
  });
  const maxDayCount = Math.max(1, ...last7Days.map((d) => d.count));

  // Service-wise appointment distribution
  const serviceDistribution = React.useMemo(() => {
    const map = new Map<string, { name: string; count: number; revenue: number }>();
    for (const a of appointments) {
      if (a.status === "CANCELLED") continue;
      const key = a.service_name || "Standard Consultation";
      const existing = map.get(key) || { name: key, count: 0, revenue: 0 };
      existing.count += 1;
      existing.revenue += Number(a.service_price) || 0;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [appointments]);

  // Staff-wise workload distribution
  const staffDistribution = React.useMemo(() => {
    const map = new Map<string, { name: string; count: number; completed: number }>();
    for (const a of appointments) {
      const key = a.staff_name || "Any Available Specialist";
      const existing = map.get(key) || { name: key, count: 0, completed: 0 };
      existing.count += 1;
      if (a.status === "COMPLETED") existing.completed += 1;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [appointments]);

  const handleCopyLink = () => {
    if (typeof window !== "undefined" && business?.slug) {
      navigator.clipboard.writeText(`${window.location.origin}/book/${business.slug}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const effectivePlan = (
    business?.plan ||
    (business as any)?.subscription_plan ||
    subscription?.plan ||
    subscription?.plan_id ||
    "professional"
  )
    .toString()
    .toLowerCase();

  const isLifetimeFree = isFounder || subscription?.lifetime_free || (business as any)?.lifetime_free;

  const isBusiness = Boolean(
    isFounder ||
      isLifetimeFree ||
      (entitlements
        ? entitlements.publicBookingUnlocked && entitlements.plan === "business"
        : effectivePlan.includes("business") ||
          effectivePlan.includes("999") ||
          effectivePlan === "enterprise" ||
          subscription?.amount === 999 ||
          subscription?.amount === 9990 ||
          subscription?.amount === 99900 ||
          (business as any)?.is_unlimited === true ||
          subscription?.is_unlimited === true)
  );

  const busStatus = (
    (business as any)?.subscription_status ||
    (business as any)?.subscriptionStatus ||
    ""
  ).toLowerCase();

  const subStatus = (
    subscription?.status ||
    ""
  ).toLowerCase();

  const isTrial = Boolean(
    subStatus === "trialing" ||
    busStatus === "trialing" ||
    subscription?.is_trial === true ||
    (business as any)?.is_trial === true ||
    subscription?.trialAppointmentLimit ||
    (business as any)?.trial_appointment_limit
  );

  const isStatusActive =
    subStatus === "active" ||
    subStatus === "trialing" ||
    subStatus === "captured" ||
    subStatus === "authenticated" ||
    busStatus === "active" ||
    busStatus === "trialing" ||
    busStatus === "captured";

  const isPaymentVerified = Boolean(
    isFounder ||
    isLifetimeFree ||
    userData?.paymentVerified ||
    userData?.payment_verified ||
    (business as any)?.paymentVerified ||
    (business as any)?.payment_verified ||
    (business as any)?.sharingLinkUnlocked ||
    (business as any)?.sharing_link_unlocked ||
    isStatusActive ||
    Boolean(business?.slug) ||
    Boolean(business?.name) ||
    appointments.length > 0
  );

  const hasPaidPlan =
    effectivePlan === "professional" ||
    effectivePlan === "business" ||
    effectivePlan.includes("pro") ||
    effectivePlan.includes("business") ||
    effectivePlan.includes("499") ||
    effectivePlan.includes("999");

  const isPaid = Boolean(
    isFounder ||
    isLifetimeFree ||
    isPaymentVerified ||
    isStatusActive ||
    Boolean(business?.slug) ||
    Boolean(business?.name) ||
    appointments.length > 0 ||
    (hasPaidPlan && busStatus !== "expired" && busStatus !== "cancelled" && subStatus !== "expired")
  );

  const activatedDate = subscription?.activated_at
    ? new Date(subscription.activated_at)
    : (business as any)?.subscription_activated_at
    ? new Date((business as any).subscription_activated_at)
    : (business as any)?.created_at
    ? new Date((business as any).created_at)
    : now;

  const rawExpiresAt =
    subscription?.trialEndAt ||
    subscription?.trial_end_at ||
    subscription?.expires_at ||
    subscription?.paid_through_date ||
    (business as any)?.trial_ends_at ||
    (business as any)?.subscription_expires_at ||
    (business as any)?.paid_through_date;

  const expiresDate = rawExpiresAt
    ? new Date(rawExpiresAt)
    : new Date(activatedDate.getTime() + (isTrial ? 7 : 30) * 86400000);

  const daysActive = Math.max(1, Math.floor((now.getTime() - activatedDate.getTime()) / (1000 * 60 * 60 * 24)) + 1);
  const daysRemaining = Math.max(1, Math.ceil((expiresDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
  const totalCycleDays = isTrial ? 7 : subscription?.billing_cycle === "yearly" || (business as any)?.billing_cycle === "yearly" ? 365 : 30;

  const isWithinActiveTrial = Boolean(
    !isFounder &&
      !isLifetimeFree &&
      isTrial &&
      expiresDate > now &&
      subStatus !== "active" &&
      busStatus !== "active"
  );

  const hasPaidVerifiedSignal = Boolean(
    isFounder ||
    isLifetimeFree ||
    isStatusActive ||
    (business as any)?.payment_verified === true ||
    (business as any)?.paymentVerified === true ||
    (business as any)?.sharing_link_unlocked === true ||
    (business as any)?.sharingLinkUnlocked === true ||
    userData?.payment_verified === true ||
    userData?.paymentVerified === true
  );

  const isTrialEndedUnpaid = Boolean(
    !isFounder &&
    !isLifetimeFree &&
    !isWithinActiveTrial &&
    isTrial &&
    rawExpiresAt &&
    new Date(rawExpiresAt) < now &&
    subStatus !== "active" &&
    busStatus !== "active" &&
    !(hasPaidVerifiedSignal && (!rawExpiresAt || new Date(rawExpiresAt) >= now))
  );

  const isPlanExpired =
    !isFounder &&
    !isLifetimeFree &&
    !isWithinActiveTrial &&
    !isStatusActive &&
    (isTrialEndedUnpaid ||
      ((subStatus === "expired" || busStatus === "expired") &&
        Boolean(!rawExpiresAt || new Date(rawExpiresAt) < now)));

  const isManuallyPaused =
    String((business as any)?.publicBookingStatus || "").toUpperCase() === "PAUSED" &&
    String((business as any)?.publicBookingPauseReason || "").toUpperCase() === "MANUALLY_PAUSED";

  // Mandate Revoked via UPI App / Paused Indicator — NEVER pause booking link when active payment is verified or during trial
  const isMandateCancelled =
    isManuallyPaused ||
    (!isFounder &&
      !isLifetimeFree &&
      !isWithinActiveTrial &&
      !isStatusActive &&
      (subStatus === "cancelled" ||
        busStatus === "cancelled" ||
        (business as any)?.mandateStatus === "REVOKED_VIA_UPI_APP"));

  const isBookingLinkPaused =
    isManuallyPaused || (!isWithinActiveTrial && !isStatusActive && (isPlanExpired || isMandateCancelled));

  // Active AutoPay users renew automatically and should NEVER see pre-expiry renew banners
  const mandateExplicitlyOff = Boolean(
    String(subscription?.mandateStatus || (business as any)?.mandateStatus || "").toUpperCase() === "REVOKED_VIA_UPI_APP" ||
      subscription?.auto_debit_enabled === false ||
      (business as any)?.auto_debit_enabled === false
  );

  const isAutoPayActive = Boolean(
    !isPlanExpired &&
      !isMandateCancelled &&
      !mandateExplicitlyOff &&
      (isTrial ||
        subscription?.auto_pay === true ||
        subscription?.auto_debit_enabled === true ||
        (business as any)?.auto_debit_enabled === true ||
        String(subscription?.mandateStatus || (business as any)?.mandateStatus || "").toUpperCase() === "AUTHORIZED" ||
        String(subscription?.razorpay_subscription_id || "").startsWith("sub_"))
  );

  // Last 2-Day Expiry Renew Alert — ONLY for old/direct-pay (non-AutoPay) users before plan expires
  const isExpiringSoon =
    !isFounder &&
    !isLifetimeFree &&
    !isPlanExpired &&
    !isMandateCancelled &&
    !isTrial &&
    !isAutoPayActive &&
    Boolean(rawExpiresAt) &&
    daysRemaining <= 2 &&
    daysRemaining > 0;

  const isProfileCompleted = Boolean(
    business &&
    business.name &&
    business.slug
  );

  const isBookingLinkUnlocked = Boolean(
    !isManuallyPaused &&
      (isFounder ||
        isLifetimeFree ||
        (isPaymentVerified && isProfileCompleted && !isBookingLinkPaused))
  );

  const formattedExpiryDate = expiresDate.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const bookingUrl =
    typeof window !== "undefined" && business?.slug
      ? `${window.location.origin}/book/${business.slug}`
      : business?.slug
      ? `https://visroslot.com/book/${business.slug}`
      : "";

  useEffect(() => {
    if (!bookingUrl) {
      setStoreQrDataUrl("");
      return;
    }
    QRCode.toDataURL(bookingUrl, {
      width: 300,
      margin: 2,
      errorCorrectionLevel: "H",
      color: { dark: "#123C30", light: "#FFFFFF" },
    })
      .then((url) => setStoreQrDataUrl(url))
      .catch(() => {});
  }, [bookingUrl]);

  const ownerRawName =
    userData?.full_name ||
    userData?.name ||
    (business as any)?.owner_name ||
    authDisplayName ||
    null;

  const greetingDisplay = mounted
    ? buildOwnerDashboardGreeting({
        ownerFullName: ownerRawName,
        businessName: business?.name,
        date: liveTime,
        timeZone: business?.timezone,
      })
    : {
        headline: "Welcome back",
        secondaryLine: business?.name ? `Welcome back to ${business.name}.` : null,
        dateLabel: "",
      };

  const handleNativeShare = async () => {
    if (!bookingUrl) return;
    await triggerBookingShare({
      url: bookingUrl,
      businessName: business?.name,
      onFallback: () => setShareMenuOpen((prev) => !prev),
    });
  };

  const handleDownloadStoreQr = async () => {
    if (!bookingUrl) return;
    try {
      setDownloadingQr(true);
      await downloadStoreQrPng({
        url: bookingUrl,
        businessName: business?.name,
        slug: business?.slug,
      });
    } finally {
      setDownloadingQr(false);
    }
  };

  const currentMonthStart = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1)).toISOString();
  const monthlySuccessfulAppointments = appointments.filter(
    (a) =>
      (a.status || "").toUpperCase() !== "CANCELLED" &&
      (a.created_at || `${a.appointment_date}T00:00:00Z`) >= currentMonthStart
  );
  const monthlyCount = monthlySuccessfulAppointments.length;
  const isQuotaReached = !isBusiness && !isFounder && monthlyCount >= 300;

  const handleSignOut = async () => {
    try {
      const { auth } = getFirebaseClient();
      if (auth) {
        const { signOut } = await import("firebase/auth");
        await signOut(auth);
      }
    } catch (e) {}

    if (typeof document !== "undefined") {
      document.cookie = "visroslot_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      document.cookie = "slotora_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    }

    try {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem("visroslot_session");
        window.localStorage.removeItem("slotora_session");
        window.sessionStorage.removeItem("visroslot_logo_3tap_v1");
      }
    } catch (e) {}

    try {
      await fetch("/auth/logout", { method: "POST", headers: { Accept: "application/json" } });
    } catch (e) {}

    if (typeof window !== "undefined") {
      window.location.replace("/login?logout=true");
    }
  };

  const handleToggleNearbyDiscovery = async () => {
    if (!business?.id || savingDiscoveryToggle) return;
    const currentlyEnabled = (business as any).discovery_enabled !== false;
    const nextEnabled = !currentlyEnabled;
    setSavingDiscoveryToggle(true);
    try {
      const res = await authFetch("/api/business/context", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: business.id,
          updates: { discovery_enabled: nextEnabled },
        }),
      }).catch(() => null);
      if (!res || !res.ok) {
        const { db } = getFirebaseClient();
        if (db) {
          await updateDoc(doc(db, "businesses", business.id), {
            discovery_enabled: nextEnabled,
            updated_at: new Date().toISOString(),
          });
        }
      }
      setBusiness((prev) => (prev ? ({ ...prev, discovery_enabled: nextEnabled } as any) : prev));
    } catch {
      // Keep UI unchanged on failure
    } finally {
      setSavingDiscoveryToggle(false);
    }
  };

  const handleStatusUpdate = async (id: string, newStatus: string) => {
    setUpdatingId(id);
    try {
      const res = await authFetch(`/api/appointment/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "status_update", status: newStatus }),
      });

      if (!res.ok) {
        // Fallback to direct client firestore update
        const { db } = getFirebaseClient();
        if (db) {
          const updateData: any = {
            status: newStatus,
            updated_at: new Date().toISOString(),
          };
          if (newStatus === "COMPLETED") updateData.completed_at = new Date().toISOString();
          if (newStatus === "CANCELLED") updateData.cancelled_at = new Date().toISOString();
          await updateDoc(doc(db, "appointments", id), updateData);
        }
      }

      setAppointments((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: newStatus as any } : a))
      );
    } catch (e) {
      console.error("Error updating status:", e);
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[500px] text-slate-500 dark:text-navy-400">
        <LoadingText label="Loading" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Editorial Personalized Dashboard Greeting (Card-free, minimal, timezone-aware) */}
      <section aria-label="Personalized dashboard greeting" className="pt-1 pb-2 space-y-1.5">
        <div className="flex items-center gap-3">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="w-6 h-6 shrink-0 text-[#046A38] dark:text-[#C49A46]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          >
            <path d="M12 2.5v4.5M12 17v4.5M2.5 12H7M17 12h4.5M5.3 5.3l3.2 3.2M15.5 15.5l3.2 3.2M18.7 5.3l-3.2 3.2M8.5 15.5l-3.2 3.2" />
          </svg>
          <h1 className="font-display text-2xl sm:text-[34px] font-semibold tracking-[-0.02em] leading-tight text-[#202923] dark:text-white">
            {greetingDisplay.headline}
          </h1>
        </div>
        {(greetingDisplay.secondaryLine || greetingDisplay.dateLabel) && (
          <div className="pl-9 space-y-0.5">
            {greetingDisplay.secondaryLine && (
              <p className="text-sm sm:text-[15px] text-[#66736A] dark:text-navy-300 font-normal">
                {greetingDisplay.secondaryLine}
              </p>
            )}
            {greetingDisplay.dateLabel && (
              <p className="text-xs text-[#66736A]/85 dark:text-navy-400">
                {greetingDisplay.dateLabel}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Workspace Controls & Status Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#E8EDE9] dark:border-navy-800">
        <div className="min-w-0 flex flex-wrap items-center gap-2.5">
          {(business?.logo_url || (business as any)?.logoUrl) && (
            <div className="w-10 h-10 rounded-full bg-white dark:bg-navy-900 border border-[#D5DDD7] dark:border-navy-700 flex items-center justify-center overflow-hidden shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={business?.logo_url || (business as any)?.logoUrl}
                alt={business?.name || "Business Logo"}
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <span className="font-display text-sm sm:text-base font-semibold text-[#202923] dark:text-white truncate">
            {business?.name || (isFounder ? "Platform Headquarters" : "Workspace Overview")}
          </span>
          {isFounder ? (
            <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#DDF3E5] text-[#046A38]">
              FOUNDER ACCESS
            </span>
          ) : isBusiness ? (
            <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#046A38] text-white">
              BUSINESS • UNLIMITED
            </span>
          ) : (
            <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#E8EDE9] text-[#202923] dark:bg-navy-900 dark:text-slate-200">
              STARTER • 300 CAP • 3 STAFF
            </span>
          )}
          {!isFounder && !isPlanExpired && formattedExpiryDate && (
            <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-medium bg-[#FAF9F3] dark:bg-navy-900 border border-[#D5DDD7] dark:border-navy-700 text-[#404944] dark:text-slate-300">
              {isAutoPayActive ? `Renews ${formattedExpiryDate}` : `Due ${formattedExpiryDate}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Real-time Web Audio API Booking Chime & Alarm */}
          <BookingAlarmManager businessId={business?.id} userId={business?.owner_id} />

          {/* Desktop Theme Selector */}
          <div className="hidden lg:inline-flex">
            <ThemeToggle variant="segmented" />
          </div>

          {/* Client Booking Sharing Link */}
          {!isBookingLinkUnlocked ? (
            <Link
              href="/app/subscription#plans"
              className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs font-mono font-bold flex items-center gap-1.5 hover:bg-amber-500/20 transition-all shadow-xs"
              title="Renew or activate your subscription plan to unlock your public booking link."
            >
              <Lock className="w-4 h-4 text-amber-500" />
              <span>Sharing Link Locked</span>
            </Link>
          ) : (
            <>
              <button
                type="button"
                onClick={handleCopyLink}
                className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-slate-800 dark:text-white text-xs font-mono font-bold hover:bg-slate-50 dark:hover:bg-navy-800 shadow-xs flex items-center gap-2 transition-all cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-400" />}
                <span>{copied ? "Link Copied!" : "Copy Booking URL"}</span>
              </button>

              <Link
                href={business?.slug ? `/book/${business.slug}` : "/app/settings"}
                target={business?.slug ? "_blank" : "_self"}
                className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-[#C49A46] hover:brightness-105 text-[#0B1425] text-xs font-mono font-bold shadow-xs flex items-center gap-2 transition-all cursor-pointer"
              >
                <span>{business?.slug ? "Live Booking" : "Setup Booking URL"}</span>
                <ExternalLink className="w-4 h-4" />
              </Link>

              <button
                type="button"
                onClick={handleNativeShare}
                className="px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-800 dark:text-white text-xs font-mono font-bold shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
                title="Share Booking URL"
              >
                <Share2 className="w-4 h-4 text-slate-500 dark:text-slate-300" />
                <span className="hidden sm:inline">Share</span>
              </button>
            </>
          )}

          {/* Sign Out Action */}
          <button
            type="button"
            onClick={handleSignOut}
            className="px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-slate-500 hover:text-red-600 dark:text-navy-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 text-xs font-mono font-bold shadow-xs flex items-center gap-1.5 transition-all"
            title="Sign out of VisroSlot"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Booking Sharing Card */}
      {bookingUrl ? (
        <div className="p-6 sm:p-7 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-sm space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              {isBookingLinkUnlocked ? (
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-mono text-xs font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Your VISROSLOT Booking Page Is Active</span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F8FAF8] dark:bg-navy-950 border border-[#D5DDD7] dark:border-navy-700 text-[11px] font-mono font-semibold text-[#046A38] dark:text-[#C49A46]">
                    {isFounder
                      ? "Founder Unlimited • All Features Unlocked"
                      : isBusiness
                      ? "Business Plan Unlocked • 10 Staff & Unlimited Bookings"
                      : "Starter Plan Unlocked • 3 Staff & 300 Bookings/mo"}
                  </span>
                </div>
              ) : (
                <Link
                  href="/app/subscription#plans"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-xs font-bold mb-2 hover:bg-amber-500/25 transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Sharing Link Locked — Renew Plan to Resume →</span>
                </Link>
              )}
              <h3 className="font-display text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                Share your booking link with clients to automate appointments 24/7.
              </h3>
              <p className="text-xs text-slate-600 dark:text-navy-300 mt-1">
                Clients select specialist, pick live available slots, and confirm appointments with automated notifications.
              </p>
            </div>

            {/* Dynamic QR Code */}
            <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 shadow-xs shrink-0">
              {storeQrDataUrl ? (
                <img
                  src={storeQrDataUrl}
                  alt="VISROSLOT Booking QR Code"
                  className="w-16 h-16 rounded-lg bg-white p-0.5 border border-slate-200"
                />
              ) : (
                <div className="w-16 h-16 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 flex items-center justify-center">
                  <QrCode className="w-7 h-7 text-slate-400" />
                </div>
              )}
              <div className="text-left space-y-1">
                <div className="text-[10px] font-mono font-bold uppercase text-slate-400">Store QR Code</div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">Instant Booking</div>
                <button
                  type="button"
                  onClick={handleDownloadStoreQr}
                  disabled={downloadingQr}
                  className="inline-flex items-center gap-1 text-[11px] text-[#046A38] dark:text-[#C49A46] hover:underline font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3 h-3" />
                  <span>{downloadingQr ? "Preparing PNG..." : "Download QR (PNG)"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Sharing URL & Action Buttons */}
          <div className="relative flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2">
            <div className="flex-1 p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 font-mono text-xs text-slate-800 dark:text-white font-semibold truncate select-all">
              {bookingUrl}
            </div>

            <button
              type="button"
              onClick={handleCopyLink}
              className="px-4 py-3 rounded-xl bg-[#101A2B] dark:bg-white text-white dark:text-[#101A2B] font-mono text-xs font-bold flex items-center justify-center gap-2 hover:opacity-95 shadow-xs cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400 dark:text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? "Link Copied!" : "Copy Link"}</span>
            </button>

            <button
              type="button"
              onClick={() => openWhatsAppShare(bookingUrl, business?.name)}
              className="px-4 py-3 rounded-xl bg-[#25D366] hover:brightness-95 text-white font-mono text-xs font-bold flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp</span>
            </button>

            <a
              href={business?.slug ? `/book/${business.slug}` : "/app/settings"}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-3 rounded-xl bg-slate-200 dark:bg-navy-800 text-slate-800 dark:text-white font-mono text-xs font-bold flex items-center justify-center gap-2 hover:bg-slate-300 dark:hover:bg-navy-700 cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Preview Page</span>
            </a>

            <button
              type="button"
              onClick={handleNativeShare}
              className="px-4 py-3 rounded-xl bg-[#C49A46] hover:brightness-105 text-[#0B1425] font-mono text-xs font-bold flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>Share</span>
            </button>

            {shareMenuOpen && (
              <div className="sm:absolute right-0 top-full mt-2 z-30 w-full sm:w-64 p-2 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 shadow-xl space-y-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    openWhatsAppShare(bookingUrl, business?.name);
                    setShareMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl text-left font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-2 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Send on WhatsApp</span>
                </button>
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(bookingUrl)}&text=${encodeURIComponent(`Book with ${business?.name || "us"} on VISROSLOT:`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShareMenuOpen(false)}
                  className="w-full px-3 py-2 rounded-xl text-left font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 flex items-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Share on Telegram</span>
                </a>
                <a
                  href={`sms:?body=${encodeURIComponent(`Book your appointment with ${business?.name || "us"}: ${bookingUrl}`)}`}
                  onClick={() => setShareMenuOpen(false)}
                  className="w-full px-3 py-2 rounded-xl text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2"
                >
                  <Phone className="w-4 h-4" />
                  <span>Send via SMS / Messages</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    handleCopyLink();
                    setShareMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2 cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  <span>Copy Booking URL</span>
                </button>
              </div>
            )}
          </div>

          {/* Show My Business in Nearby Discovery Quick Toggle */}
          <div className="pt-3 border-t border-slate-100 dark:border-navy-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Show My Business in Nearby Discovery
              </div>
              <p className="text-[11px] text-slate-500 dark:text-navy-300">
                {(business as any)?.discovery_enabled !== false
                  ? "ON — Eligible customers searching in your area can discover and book your store."
                  : "OFF — Hidden from Nearby Discovery. Your direct booking link remains active."}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={(business as any)?.discovery_enabled !== false}
                disabled={savingDiscoveryToggle}
                onChange={handleToggleNearbyDiscovery}
                className="w-4 h-4 accent-[#046A38] rounded cursor-pointer"
              />
              <span>{(business as any)?.discovery_enabled !== false ? "ON" : "OFF"}</span>
            </label>
          </div>
        </div>
      ) : (
        <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Complete your business setup
            </h3>
            <p className="text-xs text-slate-500 dark:text-navy-400 mt-1">
              Add your business name and details to generate your customer booking link and QR code.
            </p>
          </div>
          <Link
            href="/create-business-profile"
            className="px-5 py-2.5 rounded-xl bg-[#101A2B] hover:bg-navy-900 text-[#C49A46] font-mono text-xs font-bold uppercase tracking-wider shadow-sm flex items-center gap-2 cursor-pointer shrink-0"
          >
            <span>Create Business &amp; Booking Link →</span>
          </Link>
        </div>
      )}

      {/* Quick Setup Guide when Services or Staff are not added yet */}
      {isProfileCompleted && (!hasServices || !hasStaff) && (
        <div className="p-5 rounded-2xl bg-[#046A38]/10 border border-[#046A38]/30 dark:border-[#9EF6B6]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[11px] font-mono font-bold uppercase text-[#046A38] dark:text-[#9EF6B6]">
              Quick Setup • Start Taking Bookings
            </span>
            <p className="text-xs sm:text-sm text-[#10251D] dark:text-[#FFFFFF] font-semibold">
              Your booking link is live! Add your services and staff so customers can pick slots cleanly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!hasServices && (
              <Link
                href="/app/services"
                className="px-4 py-2 rounded-lg bg-[#046A38] hover:bg-[#03522b] text-white text-xs font-bold flex items-center gap-1.5"
              >
                <span>+ Add Services</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
            {!hasStaff && (
              <Link
                href="/app/staff"
                className="px-4 py-2 rounded-lg bg-[#10251D] dark:bg-white text-white dark:text-[#10251D] text-xs font-bold flex items-center gap-1.5"
              >
                <span>+ Add Staff ({isBusiness ? "Max 10" : "Max 3"})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Last 2 Days Renew Alert (Only for Old / Non-AutoPay Direct-Pay Users) */}
      {isExpiringSoon && (
        <div className="p-5 rounded-2xl bg-amber-500/10 dark:bg-amber-950/40 border-2 border-amber-500/60 dark:border-amber-500/50 text-amber-950 dark:text-amber-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-800 dark:text-amber-300 shrink-0">
              <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider bg-amber-500 text-white dark:bg-amber-400 dark:text-slate-900 px-2.5 py-0.5 rounded-full">
                  EXPIRES IN {daysRemaining} DAY{daysRemaining === 1 ? "" : "S"}
                </span>
                <span className="text-xs font-bold uppercase text-amber-900 dark:text-amber-200">
                  {isBusiness ? "Premium Plan (₹999/mo)" : "Starter Plan (₹499/mo)"} Due on {formattedExpiryDate}
                </span>
              </div>
              <p className="text-xs text-amber-900/90 dark:text-amber-300 mt-1 leading-relaxed">
                Your plan expires in {daysRemaining} day{daysRemaining === 1 ? "" : "s"} on {formattedExpiryDate}. Renew or upgrade your plan now to keep your public booking link active. All customer appointments and records stay 100% preserved.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/app/subscription#plans"
              className="px-5 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white font-mono text-xs font-bold uppercase shadow-sm flex items-center gap-2 cursor-pointer transition-all"
            >
              <span>Choose Plan</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}

      {/* Paused / Cancelled / Post-Trial Unpaid Alert Banner */}
      {isMandateCancelled && !isPlanExpired && (
        <div className="p-5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-400 dark:border-rose-600/50 text-rose-950 dark:text-rose-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-rose-200 text-rose-900 dark:bg-rose-900/60 dark:text-rose-200 shrink-0">
              <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider bg-rose-600 text-white px-2.5 py-0.5 rounded-full">
                  AUTOPAY IS OFF • BOOKING LINK PAUSED
                </span>
                <span className="text-xs font-bold uppercase text-rose-900 dark:text-rose-200">
                  Select a Plan to Unpause
                </span>
              </div>
              <p className="text-xs text-rose-900/80 dark:text-rose-300 mt-1 leading-relaxed">
                AutoPay is turned off in your UPI app (or recurring payment did not go through), so your public booking link is paused. All your customer records, appointments, staff, and business data are 100% preserved. Choose a plan manually to unpause immediately.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/app/subscription#plans"
              className="px-5 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white font-mono text-xs font-bold uppercase shadow-sm flex items-center gap-2 cursor-pointer transition-all"
            >
              <span>Choose Plan</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}

      {/* Plan Expired / Trial Ended Unpaid Warning Banner */}
      {isPlanExpired && (
        <div className="p-5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400 dark:border-amber-600/50 text-amber-950 dark:text-amber-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-200 text-amber-900 shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider bg-amber-200 text-amber-900 px-2.5 py-0.5 rounded-full">
                  {isTrialEndedUnpaid ? "7-DAY TRIAL ENDED • UNPAID" : "PLAN EXPIRED"}
                </span>
                <span className="text-xs font-bold uppercase text-amber-900 dark:text-amber-200">
                  Public Booking Link Paused
                </span>
              </div>
              <p className="text-xs text-amber-900/80 dark:text-amber-300 mt-1 leading-relaxed">
                {isTrialEndedUnpaid
                  ? "Your 7-day trial ended and the subscription deduction could not be verified. Your public booking link is paused while all customer records, appointments, and staff data remain 100% preserved. Select a plan manually to unpause immediately."
                  : "Your subscription plan has expired. Your public booking link is paused until you select and pay for a plan. All appointments, staff rosters, and customer records remain 100% safe."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/app/subscription#plans"
              className="px-5 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white font-mono text-xs font-bold uppercase shadow-sm flex items-center gap-2 cursor-pointer transition-all"
            >
              <span>Choose Plan</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}

      {/* Quota Limit Reached Warning Banner */}
      {isQuotaReached && (
        <div className="p-6 rounded-3xl bg-amber-50 border-2 border-amber-400 text-amber-950 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-200 text-amber-900 shrink-0">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider bg-amber-200 text-amber-900 px-2.5 py-0.5 rounded-full">
                  300/300 USAGE REACHED
                </span>
                <span className="text-xs font-bold uppercase text-amber-900">
                  Public Booking Paused
                </span>
              </div>
              <p className="text-xs text-amber-900/80 mt-1 leading-relaxed">
                You have reached all 300 monthly bookings on your Starter plan. Upgrade to the ₹999/month Unlimited Plan to continue accepting new appointments.
              </p>
            </div>
          </div>
          <Link
            href="/app/subscription?plan=business"
            className="px-5 py-2.5 rounded-xl bg-navy-950 hover:bg-navy-900 text-gold-400 font-mono text-xs font-bold uppercase shadow-sm flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <span>Upgrade to ₹999 Plan</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* Section 8: Complete Dashboard Analytics Matrix */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#C49A46]" />
            <h2 className="font-display text-lg font-black uppercase text-slate-900 dark:text-white">
              {isBusiness ? "Appointment & Revenue Analytics" : "Appointments Overview"}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={reportMonth}
              onChange={(e) => setReportMonth(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900 text-xs font-mono text-slate-700 dark:text-slate-200"
              aria-label="Select statement month"
            />
            <button
              type="button"
              onClick={() => {
                const monthAppts = appointments.filter((a) =>
                  String(a.appointment_date || "").startsWith(reportMonth)
                );
                const totalRev = monthAppts
                  .filter((a) => a.status === "CONFIRMED" || a.status === "COMPLETED")
                  .reduce((s, a) => s + (Number(a.service_price) || 0), 0);
                const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
                const rows = [
                  ["Date", "Time", "Customer", "Phone", "Service", "Status", "Amount (INR)"],
                  ...monthAppts.map((a) => [
                    a.appointment_date || "",
                    a.start_time || "",
                    a.customer_name || "",
                    a.customer_phone || "",
                    a.service_name || "",
                    a.status || "",
                    String(Number(a.service_price) || 0),
                  ]),
                  [],
                  ["Monthly Summary", reportMonth, `Appointments: ${monthAppts.length}`, "", "", "Total Revenue (INR)", String(totalRev)],
                ];
                const csv = "\uFEFF" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
                const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.download = `${(business?.slug || "visroslot")}-statement-${reportMonth}.csv`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#046A38] hover:bg-[#03542d] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Excel (.csv)
            </button>
            <button
              type="button"
              onClick={() => {
                const monthAppts = appointments.filter((a) =>
                  String(a.appointment_date || "").startsWith(reportMonth)
                );
                const completedAppts = monthAppts.filter(
                  (a) => a.status === "CONFIRMED" || a.status === "COMPLETED"
                );
                const totalRev = completedAppts.reduce(
                  (s, a) => s + (Number(a.service_price) || 0),
                  0
                );
                downloadMonthlyStatementPdf({
                  businessName: business?.name || "VISROSLOT",
                  month: reportMonth,
                  rows: monthAppts.map((a) => ({
                    date: String(a.appointment_date || ""),
                    time: String(a.start_time || ""),
                    customer: String(a.customer_name || ""),
                    phone: String(a.customer_phone || ""),
                    service: String(a.service_name || ""),
                    status: String(a.status || ""),
                    amount: Number(a.service_price) || 0,
                  })),
                  totalRevenue: totalRev,
                  completedCount: completedAppts.length,
                  logoUrl: business?.logo_url || undefined,
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-navy-700 bg-white dark:bg-navy-900 hover:bg-slate-50 dark:hover:bg-navy-800 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF Statement
            </button>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Note: Download statement from website (visroslot.com)
            </span>
          </div>
        </div>

        {/* 8 Metric Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Today's Appointments & Today's Revenue */}
          <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-2.5">
            <div className="flex items-center justify-between text-[#66736A] dark:text-navy-400 text-xs font-medium">
              <span>Today&apos;s Appointments</span>
              <Clock className="w-4 h-4 text-[#046A38]" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl sm:text-3xl font-bold text-[#202923] dark:text-white tabular-nums">
                {todayAppointments.length}
              </span>
              {isBusiness && (
                <span className="text-xs font-mono font-semibold text-[#046A38] dark:text-emerald-400 tabular-nums">
                  ₹{todayCompletedRevenue.toLocaleString("en-IN")} rev
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#66736A] dark:text-navy-400 font-mono flex items-center gap-1.5">
              <span className="text-[#046A38] dark:text-emerald-400 font-semibold">
                {todayAppointments.filter((a) => a.status === "COMPLETED").length} completed
              </span>
              <span>•</span>
              <span>
                {todayAppointments.filter((a) => a.status === "CONFIRMED" || a.status === "PENDING").length} queued
                {isBusiness ? ` (₹${todayBookedRevenue.toLocaleString("en-IN")})` : ""}
              </span>
            </div>
          </div>

          {/* Card 2: Upcoming Appointments */}
          {/* Card 2: Upcoming Future Appointments */}
          <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-2.5">
            <div className="flex items-center justify-between text-[#66736A] dark:text-navy-400 text-[11px] font-medium uppercase tracking-wider">
              <span>Upcoming Bookings</span>
              <div className="p-1.5 rounded-lg bg-[#F8FAF8] border border-[#E8EDE9] dark:border-transparent dark:bg-blue-950/40 text-blue-700 dark:text-blue-400">
                <CalendarDays className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl sm:text-3xl font-semibold text-[#202923] dark:text-white tabular-nums">
                {upcomingAppointments.length}
              </span>
              <span className="text-[11px] font-medium text-blue-700 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-300 px-2 py-0.5 rounded-md">
                Future
              </span>
            </div>
            <div className="text-xs text-[#66736A] dark:text-navy-400">
              Scheduled after today across specialists
            </div>
          </div>

          {/* Card 3: Completed Appointments */}
          <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-2.5">
            <div className="flex items-center justify-between text-[#66736A] dark:text-navy-400 text-[11px] font-medium uppercase tracking-wider">
              <span>Completed Visits</span>
              <div className="p-1.5 rounded-lg bg-[#DDF3E5]/60 dark:bg-emerald-950/40 text-[#046A38] dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl sm:text-3xl font-semibold text-[#202923] dark:text-white tabular-nums">
                {completedAppointments.length}
              </span>
              <span className="text-[11px] font-medium text-[#046A38] bg-[#DDF3E5] dark:bg-emerald-950/60 dark:text-emerald-400 px-2 py-0.5 rounded-md">
                Fulfilled
              </span>
            </div>
            <div className="text-xs text-[#66736A] dark:text-navy-400">
              Lifetime verified fulfilled appointments
            </div>
          </div>

          {/* Card 4: Cancelled & No-Shows (Premium ₹999 feature) */}
          {isBusiness && (
          <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-2.5">
            <div className="flex items-center justify-between text-[#66736A] dark:text-navy-400 text-[11px] font-medium uppercase tracking-wider">
              <span>Cancelled / No-Shows</span>
              <div className="p-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400">
                <UserX className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl sm:text-3xl font-semibold text-[#202923] dark:text-white tabular-nums">
                {cancelledAppointments.length + noShowAppointments.length}
              </span>
              <span className="text-[11px] font-medium text-red-700 bg-red-50 dark:bg-red-950/60 dark:text-red-400 px-2 py-0.5 rounded-md">
                Dropouts
              </span>
            </div>
            <div className="text-xs text-[#66736A] dark:text-navy-400 flex items-center gap-1.5 tabular-nums">
              <span>{cancelledAppointments.length} Cancelled</span>
              <span>•</span>
              <span className="text-amber-700 dark:text-amber-400">{noShowAppointments.length} No-Shows</span>
            </div>
          </div>
          )}

          {/* Card 5: Unique Customers CRM */}
          <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-2.5">
            <div className="flex items-center justify-between text-[#66736A] dark:text-navy-400 text-[11px] font-medium uppercase tracking-wider">
              <span>Total Unique Clients</span>
              <div className="p-1.5 rounded-lg bg-[#DDF3E5]/60 dark:bg-emerald-950/40 text-[#046A38] dark:text-emerald-400">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl sm:text-3xl font-semibold text-[#202923] dark:text-white tabular-nums">
                {uniqueClientsCount}
              </span>
              <span className="text-[11px] font-medium text-[#046A38] bg-[#DDF3E5] dark:bg-emerald-950/60 dark:text-emerald-300 px-2 py-0.5 rounded-md">
                CRM
              </span>
            </div>
            <div className="text-xs text-[#66736A] dark:text-navy-400">
              Distinct phone & email records
            </div>
          </div>

          {/* Card 6: Booked Service Value & Card 7: Collected Revenue (Premium ₹999 features) */}
          {isBusiness && (
          <>
          <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-2.5">
            <div className="flex items-center justify-between text-[#66736A] dark:text-navy-400 text-[11px] font-medium uppercase tracking-wider">
              <span>Booked Service Value</span>
              <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400">
                <IndianRupee className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl sm:text-3xl font-semibold text-[#202923] dark:text-white tabular-nums">
                ₹{bookedServiceValue.toLocaleString("en-IN")}
              </span>
              <span className="text-[11px] font-medium text-amber-800 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-300 px-2 py-0.5 rounded-md">
                Pipeline
              </span>
            </div>
            <div className="text-xs text-[#66736A] dark:text-navy-400">
              Gross value of active bookings
            </div>
          </div>

          {/* Card 7: Collected Revenue (Completed) */}
          <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-2.5">
            <div className="flex items-center justify-between text-[#66736A] dark:text-navy-400 text-[11px] font-medium uppercase tracking-wider">
              <span>Collected Revenue</span>
              <div className="p-1.5 rounded-lg bg-[#DDF3E5]/60 dark:bg-emerald-950/40 text-[#046A38] dark:text-emerald-400">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl sm:text-3xl font-semibold text-[#046A38] dark:text-emerald-400 tabular-nums">
                ₹{collectedRevenue.toLocaleString("en-IN")}
              </span>
              <span className="text-[11px] font-medium text-[#046A38] bg-[#DDF3E5] dark:bg-emerald-950/60 dark:text-emerald-400 px-2 py-0.5 rounded-md">
                Realized
              </span>
            </div>
            <div className="text-xs text-[#66736A] dark:text-navy-400">
              Realized from completed appointments
            </div>
          </div>
          </>
          )}

          {/* Card 8: Monthly Usage / Capacity */}
          <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-2.5">
            <div className="flex items-center justify-between text-[#66736A] dark:text-navy-400 text-[11px] font-medium uppercase tracking-wider">
              <span>Plan Usage</span>
              <div className="p-1.5 rounded-lg bg-[#F8FAF8] border border-[#E8EDE9] dark:border-transparent dark:bg-navy-800 text-[#202923] dark:text-navy-200">
                <CalendarCheck2 className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl sm:text-3xl font-semibold text-[#202923] dark:text-white tabular-nums">
                {isBusiness || isFounder ? "Unlimited" : `${monthlyCount}/300`}
              </span>
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                  isBusiness || isFounder
                    ? "text-[#046A38] bg-[#DDF3E5] dark:bg-emerald-950/60 dark:text-emerald-400"
                    : isQuotaReached
                    ? "text-red-700 bg-red-50 dark:bg-red-950/60 dark:text-red-400"
                    : "text-amber-800 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-400"
                }`}
              >
                {isBusiness || isFounder ? "No Quota" : isQuotaReached ? "Limit Reached" : `${300 - monthlyCount} Left`}
              </span>
            </div>
            <div className="text-xs text-[#66736A] dark:text-navy-500">
              {isBusiness || isFounder ? "Unlimited bookings / month" : "300 bookings / monthly period"}
            </div>
          </div>
        </div>
      </div>

      {/* 7-Day Booking Trends & Service/Staff Breakdown (Hidden on Starter ₹499, shown on Premium ₹999) */}
      {isBusiness && (
      <>
      <div className="p-6 sm:p-7 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E8EDE9] dark:border-navy-800">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#046A38]" />
              <h3 className="font-display text-base sm:text-lg font-semibold text-[#202923] dark:text-white">
                7-Day Booking Trends
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-navy-400 mt-0.5">
              Daily appointment load and fulfillment trends over the past 7 days
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400 dark:text-navy-400">
            {last7Days[0]?.formattedDate} – {last7Days[6]?.formattedDate}
          </span>
        </div>

        {/* Bar Visualizer */}
        <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end pt-6 pb-2 min-h-[160px]">
          {last7Days.map((day) => {
            const heightPercent = Math.max(12, Math.round((day.count / maxDayCount) * 100));
            return (
              <div key={day.dateStr} className="flex flex-col items-center gap-2 group">
                <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-navy-300 opacity-80 group-hover:opacity-100">
                  {day.count}
                </span>
                <div className="w-full max-w-[48px] h-28 bg-slate-100 dark:bg-navy-950 rounded-2xl overflow-hidden flex flex-col justify-end p-1 relative">
                  <div
                    style={{ height: `${heightPercent}%` }}
                    className={`w-full rounded-xl transition-all duration-300 ${
                      day.isToday
                        ? "bg-[#C49A46] text-[#0B1425]"
                        : day.count > 0
                        ? "bg-slate-800 dark:bg-slate-200"
                        : "bg-slate-200 dark:bg-navy-800"
                    }`}
                  />
                </div>
                <div className="text-center">
                  <div
                    className={`font-mono text-[11px] font-bold ${
                      day.isToday ? "text-[#C49A46]" : "text-slate-800 dark:text-white"
                    }`}
                  >
                    {day.dayName}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 dark:text-navy-500">
                    {day.formattedDate.split(" ")[1]}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-navy-800 text-xs font-mono text-slate-500 dark:text-navy-400">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#C49A46]" />
              <span>Today</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-800 dark:bg-slate-200" />
              <span>Past Days</span>
            </span>
          </div>
          <span>
            Total 7-day volume: {last7Days.reduce((acc, d) => acc + d.count, 0)} appointments
          </span>
        </div>
      </div>

      {/* Service-wise & Staff-wise Analytics Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Service-wise distribution */}
        <div className="p-6 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E8EDE9] dark:border-navy-800">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#046A38]" />
              <h3 className="font-display text-base font-semibold text-[#202923] dark:text-white">
                Service Performance
              </h3>
            </div>
            <span className="font-mono text-xs text-[#66736A] dark:text-navy-400">
              {serviceDistribution.length} Services
            </span>
          </div>

          {serviceDistribution.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#66736A] dark:text-navy-500">
              No services booked yet.
            </div>
          ) : (
            <div className="space-y-3">
              {serviceDistribution.slice(0, 5).map((srv) => {
                const totalActiveCount = appointments.filter((a) => a.status !== "CANCELLED").length || 1;
                const percentage = Math.round((srv.count / totalActiveCount) * 100);
                return (
                  <div key={srv.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#202923] dark:text-white">{srv.name}</span>
                      <div className="font-mono text-[#66736A] dark:text-navy-400 flex items-center gap-2 tabular-nums">
                        <span>{srv.count} bookings</span>
                        <span className="text-[#046A38] dark:text-emerald-400 font-semibold">₹{srv.revenue.toLocaleString("en-IN")}</span>
                      </div>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#E8EDE9] dark:bg-navy-950 overflow-hidden">
                      <div
                        style={{ width: `${percentage}%` }}
                        className="h-full bg-[#046A38] rounded-full"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Staff-wise distribution */}
        <div className="p-6 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E8EDE9] dark:border-navy-800">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#046A38]" />
              <h3 className="font-display text-base font-semibold text-[#202923] dark:text-white">
                Specialist Workload
              </h3>
            </div>
            <span className="font-mono text-xs text-[#66736A] dark:text-navy-400">
              {staffDistribution.length} Specialists
            </span>
          </div>

          {staffDistribution.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#66736A] dark:text-navy-500">
              No staff appointments assigned yet.
            </div>
          ) : (
            <div className="space-y-3">
              {staffDistribution.slice(0, 5).map((stf) => {
                const totalActiveCount = appointments.length || 1;
                const percentage = Math.round((stf.count / totalActiveCount) * 100);
                return (
                  <div key={stf.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#202923] dark:text-white">{stf.name}</span>
                      <div className="font-mono text-[#66736A] dark:text-navy-400 flex items-center gap-2 tabular-nums">
                        <span>{stf.count} assigned</span>
                        <span className="text-[#046A38] dark:text-emerald-400 font-semibold">
                          {stf.completed} completed
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#E8EDE9] dark:bg-navy-950 overflow-hidden">
                      <div
                        style={{ width: `${percentage}%` }}
                        className="h-full bg-[#046A38] rounded-full"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      </>
      )}

      {/* Walk-In Customer Save (Offline + Online) & Search by Mobile / Name */}
      <WalkInCustomerQuickBar businessId={business?.id} />

      {/* Today's Live Queue Feed */}
      <div className="p-6 sm:p-7 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 space-y-4">
        <div className="flex items-center justify-between pb-4 border-b border-[#E8EDE9] dark:border-navy-800">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#202923] dark:text-white">
              Today&apos;s Live Appointments Queue
            </h2>
            <p className="text-xs text-slate-500 dark:text-navy-400">
              Direct action controls for customer fulfillment, completion, and no-shows
            </p>
          </div>
          <Link
            href="/app/appointments"
            className="text-xs font-mono font-bold text-slate-700 dark:text-navy-200 hover:underline flex items-center gap-1"
          >
            <span>View All Records ({appointments.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {todayAppointments.length === 0 ? (
          <div className="py-12 text-center text-slate-500 dark:text-navy-400 space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-navy-800 text-slate-400 flex items-center justify-center mx-auto">
              <Clock className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-navy-200">No appointments scheduled for today yet.</p>
            <p className="text-xs max-w-sm mx-auto text-slate-500 dark:text-navy-400">
              Share your public booking link with clients to start receiving automated bookings.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-navy-800">
            {todayAppointments.map((apt) => (
              <div key={apt.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[#101A2B] dark:bg-navy-950 text-[#C49A46] font-black flex items-center justify-center text-sm shrink-0">
                    {(apt.customer_name || "C")[0].toUpperCase()}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {apt.customer_id ? (
                        <Link
                          href={`/app/customers/${apt.customer_id}`}
                          className="font-bold text-slate-900 dark:text-white text-sm hover:text-[#046A38] dark:hover:text-[#C49A46] hover:underline"
                        >
                          {apt.customer_name}
                        </Link>
                      ) : (
                        <span className="font-bold text-slate-900 dark:text-white text-sm">{apt.customer_name}</span>
                      )}
                      {(apt as any).is_returning_customer && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Returning Customer
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-navy-300 font-mono">
                      {apt.service_name} • ₹{apt.service_price || 0}
                      {apt.staff_name ? ` • Specialist: ${apt.staff_name}` : ""}
                    </div>
                    <div className="text-[11px] text-slate-400 dark:text-navy-500 flex items-center gap-2 mt-0.5 font-mono">
                      <span>{apt.start_time} - {apt.end_time}</span>
                      {apt.booking_reference && (
                        <>
                          <span>•</span>
                          <span className="text-[#C49A46] font-bold">#{apt.booking_reference}</span>
                        </>
                      )}
                      {apt.customer_phone && (
                        <>
                          <span>•</span>
                          <a href={`tel:${apt.customer_phone}`} className="hover:underline flex items-center gap-1">
                            <Phone className="w-3 h-3" /> {apt.customer_phone}
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-mono font-bold ${
                      apt.status === "CONFIRMED"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : apt.status === "COMPLETED"
                        ? "bg-slate-100 text-slate-800 dark:bg-navy-800 dark:text-navy-200"
                        : apt.status === "CANCELLED"
                        ? "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                        : apt.status === "NO_SHOW"
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                        : "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                    }`}
                  >
                    {apt.status}
                  </span>

                  {updatingId === apt.id ? (
                    <div className="px-3 py-1 text-xs font-mono text-slate-400 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Updating...</span>
                    </div>
                  ) : (
                    <>
                      {apt.status === "CONFIRMED" && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(apt.id, "COMPLETED")}
                          className="px-3 py-1 rounded-xl bg-emerald-600 text-white text-xs font-mono font-bold hover:bg-emerald-700 transition-colors cursor-pointer"
                        >
                          Complete
                        </button>
                      )}

                      {apt.status === "PENDING" && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(apt.id, "CONFIRMED")}
                          className="px-3 py-1 rounded-xl bg-[#101A2B] dark:bg-white text-white dark:text-[#101A2B] text-xs font-mono font-bold hover:opacity-95 transition-colors cursor-pointer"
                        >
                          Confirm
                        </button>
                      )}

                      {apt.status !== "COMPLETED" && apt.status !== "CANCELLED" && apt.status !== "NO_SHOW" && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(apt.id, "NO_SHOW")}
                          className="px-2.5 py-1 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-mono font-bold hover:bg-amber-500/20 transition-colors cursor-pointer"
                          title="Mark customer as No-Show"
                        >
                          No-Show
                        </button>
                      )}

                      {apt.status !== "CANCELLED" && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(apt.id, "CANCELLED")}
                          className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 dark:bg-navy-800 dark:text-navy-300 text-xs font-mono hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick Action Dock */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          href="/app/appointments"
          className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 hover:border-[#046A38]/40 transition-all space-y-1.5 group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase font-medium tracking-wider text-[#66736A] dark:text-navy-400">Appointment Ledger</span>
            <ArrowRight className="w-4 h-4 text-[#66736A] group-hover:text-[#046A38] group-hover:translate-x-1 transition-all" />
          </div>
          <h3 className="font-display text-base font-semibold text-[#202923] dark:text-white">View Full Schedule</h3>
          <p className="text-xs text-[#66736A] dark:text-navy-400">Search by client name, phone number, filter by date, staff, or status.</p>
        </Link>

        <Link
          href="/app/calendar"
          className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 hover:border-[#046A38]/40 transition-all space-y-1.5 group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase font-medium tracking-wider text-[#66736A] dark:text-navy-400">Calendar Matrix</span>
            <CalendarDays className="w-4 h-4 text-[#66736A] group-hover:text-[#046A38] group-hover:translate-x-1 transition-all" />
          </div>
          <h3 className="font-display text-base font-semibold text-[#202923] dark:text-white">Staff Schedule View</h3>
          <p className="text-xs text-[#66736A] dark:text-navy-400">Interactive Day, Week, and Month matrix with specialist filters.</p>
        </Link>

        <Link
          href="/app/customers"
          className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-[#E8EDE9] dark:border-navy-800 hover:border-[#046A38]/40 transition-all space-y-1.5 group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase font-medium tracking-wider text-[#66736A] dark:text-navy-400">Client CRM</span>
            <Users className="w-4 h-4 text-[#66736A] group-hover:text-[#046A38] group-hover:translate-x-1 transition-all" />
          </div>
          <h3 className="font-display text-base font-semibold text-[#202923] dark:text-white">Customer Directory</h3>
          <p className="text-xs text-[#66736A] dark:text-navy-400">Track client lifetime visit history, appointment ledger, and total spend.</p>
        </Link>
      </div>
    </div>
  );
}
