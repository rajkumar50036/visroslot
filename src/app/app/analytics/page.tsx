"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  BarChart3,
  TrendingUp,
  Users,
  CalendarCheck2,
  Clock,
  IndianRupee,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Percent,
  Loader2,
  Sparkles,
  Crown,
  Lock,
  ArrowRight,
  Download,
  Printer,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { getFirebaseClient } from "@/lib/firebase/client";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import { downloadMonthlyStatementPdf } from "@/lib/export/pdfStatement";
import { collection, query, where, getDocs } from "firebase/firestore";
import { Appointment, Business } from "@/types/database";
import { getUserPersonalBusiness, OWNER_EMAIL } from "@/lib/auth/userBusiness";
import type { PlanEntitlements } from "@/lib/subscription/planEntitlements";

export default function AnalyticsPage() {
  const [dateRange, setDateRange] = useState<"THIS_WEEK" | "THIS_MONTH" | "ALL_TIME">("THIS_MONTH");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [business, setBusiness] = useState<Business | null>(null);
  const [entitlements, setEntitlements] = useState<PlanEntitlements | null>(null);
  const [isBusinessPlan, setIsBusinessPlan] = useState(false);
  const [staffPerformance, setStaffPerformance] = useState<
    Array<{
      staffId: string;
      staffName: string;
      totalAppointments: number;
      completed: number;
      cancelled: number;
      noShow: number;
      revenue: number;
    }>
  >([]);
  const [busiestDays, setBusiestDays] = useState<Array<{ day: string; count: number; revenue: number }>>([]);
  const [conversionFunnel, setConversionFunnel] = useState<{
    pageViews: number;
    formStarts: number;
    submissions: number;
    confirmed: number;
  } | null>(null);
  const [periodComparison, setPeriodComparison] = useState<{
    completedServiceRevenue: { current: number; previous: number; growthPct: number | null; status: "OK" | "NEW" | "UNCHANGED" };
    successfulBookings: { current: number; previous: number; growthPct: number | null; status: "OK" | "NEW" | "UNCHANGED" };
    uniqueCompletedCustomers: { current: number; previous: number; growthPct: number | null; status: "OK" | "NEW" | "UNCHANGED" };
  } | null>(null);
  const [customerRetention, setCustomerRetention] = useState<{
    totalUniqueCompletedCustomers: number;
    newCustomers: number;
    returningCustomers: number;
    repeatBookingRate: number;
    upcomingCustomers: number;
    inactiveCustomers: number;
  } | null>(null);
  const [paymentAnalytics, setPaymentAnalytics] = useState<{
    grossRecordedPaise: number;
    totalRefundsPaise: number;
    netCollectedPaise: number;
    outstandingPaise: number;
    paidCount: number;
    partialCount: number;
    unpaidCount: number;
    methodBreakdownPaise: Record<string, number>;
  } | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  useEffect(() => {
    async function loadAnalyticsData() {
      setLoading(true);
      const { auth, db, isConfigured } = getFirebaseClient();

      if (!isConfigured || !db) {
        setAppointments([]);
        setLoading(false);
        return;
      }

      try {
        const uid =
          auth?.currentUser?.uid ||
          (typeof document !== "undefined" &&
            (document.cookie.match(/visroslot_session=([^;]+)/)?.[1] ||
              document.cookie.match(/slotora_session=([^;]+)/)?.[1]));

        if (uid) {
          const userCtx = await getUserPersonalBusiness(db, uid, auth?.currentUser?.email);
          if (userCtx.entitlements) {
            setEntitlements(userCtx.entitlements);
          }

          const hasBusSuite = Boolean(
            userCtx.isOwner ||
              userCtx.isFounder ||
              userCtx.lifetimeFree ||
              userCtx.userEmail === OWNER_EMAIL ||
              (userCtx.entitlements
                ? userCtx.entitlements.features?.advancedAnalytics
                : userCtx.plan === "business")
          );
          setIsBusinessPlan(hasBusSuite);

          if (!userCtx.business?.id) {
            // Strict Privacy: Do not leak another user's revenue analytics
            setBusiness(null);
            setAppointments([]);
            setLoading(false);
            return;
          }

          const bId = userCtx.business.id;
          setBusiness(userCtx.business);

          try {
            const apptsSnap = await getDocs(
              query(collection(db, "appointments"), where("business_id", "==", bId))
            );
            const list = apptsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as Appointment[];
            setAppointments(list);
          } catch {
            const ctxRes = await authFetch("/api/business/context?includeOverview=1", {
              cache: "no-store",
            }).catch(() => null);
            if (ctxRes?.ok) {
              const ctxJson = await ctxRes.json().catch(() => null);
              if (Array.isArray(ctxJson?.appointments)) {
                setAppointments(ctxJson.appointments as Appointment[]);
              }
            }
          }
        }
      } catch (err) {
        console.error("Analytics fetch error:", err);
      } finally {
        setLoading(false);
      }
    }

    loadAnalyticsData();
  }, []);

  useEffect(() => {
    if (!isBusinessPlan || !business?.id) {
      setStaffPerformance([]);
      setBusiestDays([]);
      setConversionFunnel(null);
      setPeriodComparison(null);
      setCustomerRetention(null);
      setPaymentAnalytics(null);
      return;
    }
    let cancelled = false;
    authFetch(`/api/analytics/report?businessId=${encodeURIComponent(business.id)}&range=${dateRange}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.success) {
          setStaffPerformance(Array.isArray(d.staffPerformance) ? d.staffPerformance : []);
          setBusiestDays(Array.isArray(d.busiestDays) ? d.busiestDays : []);
          setConversionFunnel(d.conversionFunnel ?? null);
          setPeriodComparison(d.periodComparison ?? null);
          setCustomerRetention(d.customerRetention ?? null);
          setPaymentAnalytics(d.paymentAnalytics ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setConversionFunnel(null);
          setPeriodComparison(null);
          setCustomerRetention(null);
          setPaymentAnalytics(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isBusinessPlan, business?.id, dateRange]);

  const handleDownloadCsvReport = async () => {
    if (!business?.id || !isBusinessPlan) return;
    setExportingCsv(true);
    try {
      const res = await authFetch(
        `/api/analytics/report?businessId=${encodeURIComponent(business.id)}&range=${dateRange}&format=csv`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `visroslot-report-${new Date().toISOString().split("T")[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setExportingCsv(false);
    }
  };

  const getApptPrice = (a: any) => {
    return Number(a.service_price) || Number(a.price) || 0;
  };

  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];

  // Filter appointments by selected date range
  const filteredAppointments = useMemo(() => {
    if (dateRange === "ALL_TIME") return appointments;

    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    if (dateRange === "THIS_MONTH") {
      return appointments.filter((a) => {
        if (!a.appointment_date) return false;
        const [y, m] = a.appointment_date.split("-").map(Number);
        return y === currentYear && m === currentMonth + 1;
      });
    }

    if (dateRange === "THIS_WEEK") {
      const dayOfWeek = now.getDay();
      const distanceToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const monday = new Date(now);
      monday.setDate(now.getDate() + distanceToMon);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);

      const monStr = monday.toISOString().split("T")[0];
      const sunStr = sunday.toISOString().split("T")[0];

      return appointments.filter((a) => {
        if (!a.appointment_date) return false;
        return a.appointment_date >= monStr && a.appointment_date <= sunStr;
      });
    }

    return appointments;
  }, [appointments, dateRange]);

  // Real calculations
  const totalBookings = filteredAppointments.length;
  const todayAppointmentsCount = filteredAppointments.filter(
    (a) => a.appointment_date === todayStr
  ).length;

  const uniqueClientsCount = new Set(
    filteredAppointments
      .map((a) => a.customer_id || a.customer?.phone || (a as any).customer_phone || a.customer_name)
      .filter(Boolean)
  ).size;

  const eligibleAppointments = filteredAppointments.filter(
    (a) => a.status === "COMPLETED" || a.status === "CONFIRMED"
  );

  const bookedServiceValue = eligibleAppointments.reduce(
    (acc, curr) => acc + getApptPrice(curr),
    0
  );

  const averageBookingValue =
    eligibleAppointments.length > 0
      ? Math.round(bookedServiceValue / eligibleAppointments.length)
      : 0;

  const completedCount = filteredAppointments.filter((a) => a.status === "COMPLETED").length;
  const noShowCount = filteredAppointments.filter((a) => a.status === "NO_SHOW").length;
  const cancelledCount = filteredAppointments.filter((a) => a.status === "CANCELLED").length;
  const finalizedCount = completedCount + noShowCount + cancelledCount;

  const completionRate =
    finalizedCount > 0
      ? ((completedCount / finalizedCount) * 100).toFixed(1)
      : eligibleAppointments.length > 0
      ? "0.0"
      : "—";

  const noShowRate =
    finalizedCount > 0 ? ((noShowCount / finalizedCount) * 100).toFixed(1) : "0.0";

  // Trend chart data (7 days of current week)
  const trendChartData = useMemo(() => {
    const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const dayOfWeek = now.getDay();
    const distanceToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(now);
    monday.setDate(now.getDate() + distanceToMon);

    const weekDays: { day: string; dateStr: string; bookings: number; value: number }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const dStr = d.toISOString().split("T")[0];
      weekDays.push({
        day: dayNames[i],
        dateStr: dStr,
        bookings: 0,
        value: 0,
      });
    }

    filteredAppointments.forEach((a) => {
      if (!a.appointment_date) return;
      const found = weekDays.find((wd) => wd.dateStr === a.appointment_date);
      if (found) {
        found.bookings += 1;
        if (a.status === "COMPLETED" || a.status === "CONFIRMED") {
          found.value += getApptPrice(a);
        }
      }
    });

    return weekDays;
  }, [filteredAppointments]);

  // Service distribution
  const serviceDistribution = useMemo(() => {
    const counts: { [name: string]: number } = {};
    filteredAppointments.forEach((a) => {
      const name = a.service_name || "Standard Service";
      counts[name] = (counts[name] || 0) + 1;
    });

    const colors = ["#046A38", "#C49A46", "#0D2E25", "#1E293B", "#475569", "#94A3B8"];
    return Object.keys(counts).map((name, i) => ({
      name,
      value: counts[name],
      color: colors[i % colors.length],
    }));
  }, [filteredAppointments]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[500px] text-navy-600">
        <LoadingText label="Loading" className="font-mono text-xs" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-navy-200">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-3xl font-black uppercase text-navy-950">
              Performance & Analytics
            </h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold inline-flex items-center gap-1 ${
                isBusinessPlan
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {isBusinessPlan ? (
                <>
                  <Crown className="w-3.5 h-3.5" />
                  <span>Business Suite Analytics Unlocked</span>
                </>
              ) : (
                <span>Starter Plan Summary</span>
              )}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-navy-600 mt-1">
            {isBusinessPlan
              ? `100% Firestore verified revenue & service insights • ${entitlements?.bookingQuota || "UNLIMITED"} bookings`
              : "100% Firestore verified core booking metrics • Upgrade to Business Suite (₹999) for revenue & service distribution charts"}
          </p>
        </div>

        {/* Date Range Selector & Export */}
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={handleDownloadCsvReport}
            disabled={exportingCsv}
            className="px-3.5 py-2 rounded-xl bg-white border border-navy-200 text-xs font-mono font-bold text-navy-900 hover:bg-navy-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[#046A38]" />
            <span>{exportingCsv ? "Exporting..." : "Export CSV / Excel"}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadMonthlyStatementPdf({
                businessName: "VISROSLOT",
                month: new Date().toISOString().slice(0, 7),
                rows: [],
                totalRevenue: 0,
                completedCount: completedCount || 0,
              })
            }
            className="px-3.5 py-2 rounded-xl bg-white border border-navy-200 text-xs font-mono font-bold text-navy-900 hover:bg-navy-50 inline-flex items-center gap-1.5 cursor-pointer print:hidden"
          >
            <Printer className="w-3.5 h-3.5 text-[#C49A46]" />
            <span>Save PDF</span>
          </button>
          <div className="inline-flex items-center p-1 rounded-2xl bg-white border border-navy-200 shadow-sm">
            {(["THIS_WEEK", "THIS_MONTH", "ALL_TIME"] as const).map((cycle) => (
              <button
                key={cycle}
                onClick={() => setDateRange(cycle)}
                className={`px-4 py-1.5 rounded-xl text-xs font-mono font-bold transition-all ${
                  dateRange === cycle
                    ? "bg-navy-950 text-gold-400 shadow-sm"
                    : "text-navy-600 hover:text-navy-950 hover:bg-navy-50"
                }`}
              >
                {cycle.replace("_", " ")}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 6 Real Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        <div className="p-6 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-mono uppercase text-navy-500">
            <span>Total Bookings</span>
            <CalendarCheck2 className="w-4 h-4 text-navy-700" />
          </div>
          <div className="font-display text-3xl sm:text-4xl font-black text-navy-950">
            {totalBookings}
          </div>
          <p className="text-[11px] text-navy-400 font-mono">
            Actual count of database records
          </p>
        </div>

        {isBusinessPlan && (
        <div className="p-6 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-mono uppercase text-navy-500">
            <span>Booked Service Value</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-display text-3xl sm:text-4xl font-black text-navy-950">
            ₹{bookedServiceValue.toLocaleString("en-IN")}
          </div>
          <p className="text-[11px] text-navy-400 font-mono">
            Sum of confirmed &amp; completed appointments
          </p>
        </div>
        )}

        <div className="p-6 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-mono uppercase text-navy-500">
            <span>Unique Clients</span>
            <Users className="w-4 h-4 text-gold-600" />
          </div>
          <div className="font-display text-3xl sm:text-4xl font-black text-navy-950">
            {uniqueClientsCount}
          </div>
          <p className="text-[11px] text-navy-400 font-mono">
            Distinct verified customers in period
          </p>
        </div>

        {isBusinessPlan && (
        <>
        <div className="p-6 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-mono uppercase text-navy-500">
            <span>Average Booking Value</span>
            <IndianRupee className="w-4 h-4 text-navy-700" />
          </div>
          <div className="font-display text-3xl sm:text-4xl font-black text-navy-950">
            ₹{averageBookingValue.toLocaleString("en-IN")}
          </div>
          <p className="text-[11px] text-navy-400 font-mono">
            Value per active client appointment
          </p>
        </div>

        <div className="p-6 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-mono uppercase text-navy-500">
            <span>Completion Rate</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-display text-3xl sm:text-4xl font-black text-emerald-700">
            {completionRate}%
          </div>
          <p className="text-[11px] text-navy-400 font-mono">
            {completedCount} of {finalizedCount || eligibleAppointments.length} finalized
          </p>
        </div>

        <div className="p-6 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-mono uppercase text-navy-500">
            <span>No-Show Rate</span>
            <Percent className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-display text-3xl sm:text-4xl font-black text-amber-700">
            {noShowRate}%
          </div>
          <p className="text-[11px] text-navy-400 font-mono">
            {noShowCount} client no-show flags
          </p>
        </div>
        </>
        )}
      </div>

      {/* Visual Analytics Grid (Business Suite ₹999+ Unlocked Feature) */}
      {!isBusinessPlan ? (
        <div className="p-8 rounded-3xl bg-white border-2 border-[#C49A46]/40 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-mono font-bold">
              <Lock className="w-3.5 h-3.5" />
              <span>Business Suite Feature • Currently on Starter (₹499)</span>
            </div>
            <h3 className="font-display text-xl font-black text-navy-950">
              Unlock Weekly Volume Charts &amp; Service Revenue Distribution
            </h3>
            <p className="text-xs sm:text-sm text-navy-600 leading-relaxed">
              Upgrading to the <strong>Business Suite (₹999/mo — only ₹500 difference)</strong> unlocks full weekly booking distribution charts, service-wise revenue breakdowns, unlimited monthly appointments, and up to 10 staff members across your dashboard immediately.
            </p>
          </div>
          <Link
            href="/app/subscription#plans"
            className="px-5 py-3 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white font-mono text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 shrink-0"
          >
            <Crown className="w-4 h-4 text-[#C49A46]" />
            <span>Upgrade to ₹999 Plan</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Weekly Trend Bar Chart (8 cols) */}
        <div className="lg:col-span-8 p-6 sm:p-8 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-navy-100">
            <div>
              <h3 className="font-display text-lg font-black uppercase text-navy-950">
                Weekly Booking Volume Distribution
              </h3>
              <p className="text-xs text-navy-500">
                Live appointments grouped by day of week
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-navy-700 bg-navy-50 px-3 py-1 rounded-full">
              7-Day Dynamic Window
            </span>
          </div>

          <div className="h-64 sm:h-72 w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="day" stroke="#64748B" fontSize={11} fontFamily="monospace" />
                <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B132B",
                    color: "#FFFFFF",
                    borderRadius: "12px",
                    border: "1px solid #D4AF37",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="bookings" fill="#D4AF37" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Service Distribution Pie (4 cols) */}
        <div className="lg:col-span-4 p-6 sm:p-8 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-4 flex flex-col justify-between">
          <div>
            <div className="pb-3 border-b border-navy-100">
              <h3 className="font-display text-lg font-black uppercase text-navy-950">
                Service Breakdown
              </h3>
              <p className="text-xs text-navy-500">
                Distribution across catalog offerings
              </p>
            </div>

            {serviceDistribution.length === 0 ? (
              <div className="py-12 text-center text-navy-400 text-xs">
                No bookings recorded in this date range.
              </div>
            ) : (
              <>
                <div className="h-44 w-full my-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={serviceDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={65}
                        paddingAngle={4}
                        dataKey="value"
                      >
                        {serviceDistribution.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  {serviceDistribution.map((item) => (
                    <div key={item.name} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate text-navy-900 font-medium">{item.name}</span>
                      </div>
                      <span className="font-mono font-bold text-navy-950 shrink-0">
                        {item.value} apts
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      )}

      {isBusinessPlan && (
        <div className="p-6 sm:p-8 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-navy-100">
            <div>
              <h3 className="font-display text-lg font-black uppercase text-navy-950">
                Booking Conversion Funnel
              </h3>
              <p className="text-xs text-navy-500">
                Unique booking sessions from page visit to confirmed appointment ({dateRange.replace("_", " ").toLowerCase()})
              </p>
            </div>
          </div>

          {!conversionFunnel ? (
            <div className="p-4 rounded-2xl bg-navy-50 border border-navy-100 text-xs font-semibold text-navy-500">
              Funnel data is currently unavailable.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  label: "Unique Page Visitors",
                  value: conversionFunnel.pageViews,
                  sub: "Booking link sessions",
                },
                {
                  label: "Form Starts",
                  value: conversionFunnel.formStarts,
                  sub:
                    conversionFunnel.pageViews > 0
                      ? `${Math.round((conversionFunnel.formStarts / conversionFunnel.pageViews) * 100)}% of visitors`
                      : "—",
                },
                {
                  label: "Booking Submissions",
                  value: conversionFunnel.submissions,
                  sub:
                    conversionFunnel.formStarts > 0
                      ? `${Math.round((conversionFunnel.submissions / conversionFunnel.formStarts) * 100)}% of form starts`
                      : "—",
                },
                {
                  label: "Confirmed Bookings",
                  value: conversionFunnel.confirmed,
                  sub:
                    conversionFunnel.submissions > 0
                      ? `${Math.round((conversionFunnel.confirmed / conversionFunnel.submissions) * 100)}% of submissions`
                      : "—",
                },
              ].map((step) => (
                <div key={step.label} className="p-4 rounded-2xl bg-navy-50/70 border border-navy-100 space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-navy-500">{step.label}</p>
                  <p className="text-2xl font-black text-navy-950 tabular-nums">{step.value}</p>
                  <p className="text-xs text-navy-500">{step.sub}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {isBusinessPlan && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 sm:p-8 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-4">
            <div className="pb-3 border-b border-navy-100">
              <h3 className="font-display text-lg font-black uppercase text-navy-950">
                Period-over-Period Growth
              </h3>
              <p className="text-xs text-navy-500">
                {dateRange === "ALL_TIME"
                  ? "Select This Week or This Month to compare against the previous period."
                  : `Current vs previous ${dateRange === "THIS_WEEK" ? "week" : "month"} (Asia/Kolkata)`}
              </p>
            </div>
            {!periodComparison ? (
              <div className="p-4 rounded-2xl bg-navy-50 border border-navy-100 text-xs font-semibold text-navy-500">
                —
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  {
                    label: "Completed-Service Revenue",
                    metric: periodComparison.completedServiceRevenue,
                    format: (v: number) => `₹${v.toLocaleString("en-IN")}`,
                  },
                  {
                    label: "Successful Bookings",
                    metric: periodComparison.successfulBookings,
                    format: (v: number) => String(v),
                  },
                  {
                    label: "Unique Completed Customers",
                    metric: periodComparison.uniqueCompletedCustomers,
                    format: (v: number) => String(v),
                  },
                ].map(({ label, metric, format }) => {
                  const badge =
                    metric.status === "NEW"
                      ? "New"
                      : metric.status === "UNCHANGED"
                      ? "No change"
                      : `${metric.growthPct !== null && metric.growthPct > 0 ? "+" : ""}${metric.growthPct}%`;
                  return (
                    <div key={label} className="p-4 rounded-2xl bg-navy-50/70 border border-navy-100 space-y-1">
                      <p className="text-xs font-bold uppercase tracking-wider text-navy-500">{label}</p>
                      <p className="text-xl font-black text-navy-950 tabular-nums">{format(metric.current)}</p>
                      <p className="text-xs font-semibold text-navy-600">
                        {badge} <span className="text-navy-400">(prev: {format(metric.previous)})</span>
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-6 sm:p-8 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-4">
            <div className="pb-3 border-b border-navy-100">
              <h3 className="font-display text-lg font-black uppercase text-navy-950">
                Customer Retention
              </h3>
              <p className="text-xs text-navy-500">
                Based on completed visits (cancelled &amp; no-shows excluded)
              </p>
            </div>
            {!customerRetention ? (
              <div className="p-4 rounded-2xl bg-navy-50 border border-navy-100 text-xs font-semibold text-navy-500">
                —
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {[
                  { label: "New Customers", value: String(customerRetention.newCustomers) },
                  { label: "Returning (2+ Visits)", value: String(customerRetention.returningCustomers) },
                  { label: "Repeat Booking Rate", value: `${customerRetention.repeatBookingRate}%` },
                  { label: "Upcoming Confirmed", value: String(customerRetention.upcomingCustomers) },
                  { label: "Inactive (30+ Days)", value: String(customerRetention.inactiveCustomers) },
                  { label: "Total Completed", value: String(customerRetention.totalUniqueCompletedCustomers) },
                ].map((item) => (
                  <div key={item.label} className="p-4 rounded-2xl bg-navy-50/70 border border-navy-100 space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-navy-500">{item.label}</p>
                    <p className="text-xl font-black text-navy-950 tabular-nums">{item.value}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {isBusinessPlan && (
        <div className="p-6 sm:p-8 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-5">
          <div className="pb-3 border-b border-navy-100">
            <h3 className="font-display text-lg font-black uppercase text-navy-950">
              Recorded Payment Analytics
            </h3>
            <p className="text-xs text-navy-500">
              Business-recorded appointment payments, refunds &amp; outstanding balances ({dateRange.replace("_", " ").toLowerCase()})
            </p>
          </div>

          {!paymentAnalytics ? (
            <div className="p-4 rounded-2xl bg-navy-50 border border-navy-100 text-xs font-semibold text-navy-500">
              —
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: "Net Recorded Collected", value: `₹${(paymentAnalytics.netCollectedPaise / 100).toLocaleString("en-IN")}` },
                  { label: "Outstanding Balance", value: `₹${(paymentAnalytics.outstandingPaise / 100).toLocaleString("en-IN")}` },
                  { label: "Total Refunds", value: `₹${(paymentAnalytics.totalRefundsPaise / 100).toLocaleString("en-IN")}` },
                  {
                    label: "Paid / Partial / Unpaid",
                    value: `${paymentAnalytics.paidCount} / ${paymentAnalytics.partialCount} / ${paymentAnalytics.unpaidCount}`,
                  },
                ].map((item) => (
                  <div key={item.label} className="p-4 rounded-2xl bg-navy-50/70 border border-navy-100 space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-navy-500">{item.label}</p>
                    <p className="text-xl font-black text-navy-950 tabular-nums">{item.value}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {["CASH", "UPI", "CARD", "ONLINE", "OTHER"].map((m) => (
                  <div key={m} className="p-3 rounded-xl bg-navy-50/50 border border-navy-100">
                    <p className="text-[11px] font-bold text-navy-500">{m}</p>
                    <p className="text-sm font-black text-navy-950 tabular-nums">
                      ₹{(((paymentAnalytics.methodBreakdownPaise?.[m] ?? 0)) / 100).toLocaleString("en-IN")}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {isBusinessPlan && (staffPerformance.length > 0 || busiestDays.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 p-6 sm:p-8 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-navy-100">
              <div>
                <h3 className="font-display text-lg font-black uppercase text-navy-950">
                  Staff-Wise Performance &amp; Revenue
                </h3>
                <p className="text-xs text-navy-500">
                  Appointment distribution, completions, no-shows &amp; value per specialist
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold text-[#046A38] bg-emerald-50 px-3 py-1 rounded-full">
                Premium Insight
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-navy-100 uppercase font-mono text-navy-500">
                    <th className="py-2.5 pr-3">Specialist</th>
                    <th className="py-2.5 px-3 text-right">Bookings</th>
                    <th className="py-2.5 px-3 text-right">Completed</th>
                    <th className="py-2.5 px-3 text-right">No-Show / Canc</th>
                    <th className="py-2.5 pl-3 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-100">
                  {staffPerformance.map((sp) => (
                    <tr key={sp.staffId}>
                      <td className="py-2.5 pr-3 font-bold text-navy-950">{sp.staffName}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{sp.totalAppointments}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-semibold">
                        {sp.completed}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-700">
                        {sp.noShow} / {sp.cancelled}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono font-bold text-navy-950">
                        ₹{sp.revenue.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-4 p-6 sm:p-8 rounded-3xl bg-white border border-navy-200 shadow-sm space-y-4">
            <div className="pb-3 border-b border-navy-100">
              <h3 className="font-display text-lg font-black uppercase text-navy-950">
                Busiest Days
              </h3>
              <p className="text-xs text-navy-500">Peak weekdays by appointment demand</p>
            </div>
            <div className="space-y-2.5">
              {busiestDays.slice(0, 7).map((bd) => (
                <div
                  key={bd.day}
                  className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-navy-50/50 border border-navy-100"
                >
                  <span className="font-bold text-navy-900">{bd.day}</span>
                  <div className="flex items-center gap-3 font-mono">
                    <span className="text-navy-600">{bd.count} apts</span>
                    <span className="font-bold text-[#046A38]">
                      ₹{bd.revenue.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
