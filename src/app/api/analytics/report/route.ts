import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusiness } from "@/lib/auth/serverAuth";
import { checkBusinessPremiumAccess } from "@/lib/subscription/planEntitlements";

export const dynamic = "force-dynamic";

function getIstDateStr(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function isInDateRange(
  dateStr: string | undefined,
  range: "THIS_WEEK" | "THIS_MONTH" | "ALL_TIME",
  now: Date
): boolean {
  if (range === "ALL_TIME") return true;
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;

  const istTodayStr = getIstDateStr(now);
  const [istY, istM, istD] = istTodayStr.split("-").map(Number);

  if (range === "THIS_MONTH") {
    const [y, m] = dateStr.split("-").map(Number);
    return y === istY && m === istM;
  }

  const istDate = new Date(Date.UTC(istY, istM - 1, istD));
  const dayOfWeek = istDate.getUTCDay();
  const distanceToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(istDate);
  monday.setUTCDate(istDate.getUTCDate() + distanceToMon);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const monStr = monday.toISOString().split("T")[0];
  const sunStr = sunday.toISOString().split("T")[0];
  return dateStr >= monStr && dateStr <= sunStr;
}

function isInPreviousDateRange(
  dateStr: string | undefined,
  range: "THIS_WEEK" | "THIS_MONTH" | "ALL_TIME",
  now: Date
): boolean {
  if (range === "ALL_TIME") return false;
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;

  const istTodayStr = getIstDateStr(now);
  const [istY, istM, istD] = istTodayStr.split("-").map(Number);

  if (range === "THIS_MONTH") {
    const prevM = istM === 1 ? 12 : istM - 1;
    const prevY = istM === 1 ? istY - 1 : istY;
    const [y, m] = dateStr.split("-").map(Number);
    return y === prevY && m === prevM;
  }

  const istDate = new Date(Date.UTC(istY, istM - 1, istD));
  const dayOfWeek = istDate.getUTCDay();
  const distanceToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(istDate);
  monday.setUTCDate(istDate.getUTCDate() + distanceToMon);
  const prevMonday = new Date(monday);
  prevMonday.setUTCDate(monday.getUTCDate() - 7);
  const prevSunday = new Date(monday);
  prevSunday.setUTCDate(monday.getUTCDate() - 1);
  const prevMonStr = prevMonday.toISOString().split("T")[0];
  const prevSunStr = prevSunday.toISOString().split("T")[0];
  return dateStr >= prevMonStr && dateStr <= prevSunStr;
}

function getStableCustomerKey(a: any): string | null {
  const cid = typeof a?.customer_id === "string" ? a.customer_id.trim() : "";
  if (cid) return `cid:${cid}`;
  const rawPhone = String(a?.customer?.phone || a?.customer_phone || "").replace(/\D/g, "");
  if (rawPhone.length >= 7) return `ph:${rawPhone}`;
  return null;
}

function buildGrowthMetric(current: number, previous: number) {
  if (previous === 0) {
    if (current === 0) return { current, previous, growthPct: null as number | null, status: "UNCHANGED" as const };
    return { current, previous, growthPct: null as number | null, status: "NEW" as const };
  }
  const growthPct = Number((((current - previous) / previous) * 100).toFixed(1));
  return { current, previous, growthPct, status: "OK" as const };
}

/**
 * GET /api/analytics/report
 * Premium-exclusive backend analytics engine:
 * - Revenue, cancellations, no-shows, completion rates
 * - Popular services & busiest weekdays
 * - Staff-wise performance & workload breakdown
 * - Optional ?format=csv export
 */
export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const { searchParams } = new URL(req.url);
    const auth = await resolveAuthorizedBusiness(req, db, {
      businessId: searchParams.get("businessId"),
    });
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const prem = await checkBusinessPremiumAccess(db, auth.businessId);
    if (!prem.allowed) {
      return NextResponse.json(
        {
          error: "PREMIUM_PLAN_REQUIRED",
          upgradeUrl: "/app/subscription?plan=business",
          plan: prem.entitlements.plan,
          message:
            prem.reason ||
            "Advanced analytics, staff performance & report exports require the Premium plan (₹999/month).",
        },
        { status: 403 }
      );
    }

    const rawRange = String(searchParams.get("range") || "THIS_MONTH").toUpperCase();
    const range: "THIS_WEEK" | "THIS_MONTH" | "ALL_TIME" =
      rawRange === "THIS_WEEK" || rawRange === "ALL_TIME" ? rawRange : "THIS_MONTH";
    const format = String(searchParams.get("format") || "json").toLowerCase();

    const [apptsSnap, staffSnap, funnelSnap, paymentsSnap] = await Promise.all([
      db.collection("appointments").where("business_id", "==", auth.businessId).get(),
      db.collection("staff").where("business_id", "==", auth.businessId).get(),
      db.collection("analytics_events").where("business_id", "==", auth.businessId).get().catch(() => ({ docs: [] })),
      db.collection("appointment_payments").where("business_id", "==", auth.businessId).get().catch(() => ({ docs: [] })),
    ]);

    const now = new Date();
    const allAppts: any[] = apptsSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    const filtered = allAppts.filter((a) => isInDateRange(a.appointment_date, range, now));

    const staffList: any[] = staffSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    const staffNameMap = new Map<string, string>();
    for (const s of staffList) {
      staffNameMap.set(s.id, s.name || "Specialist");
    }

    let bookedServiceValue = 0;
    let realizedRevenue = 0;
    let completedCount = 0;
    let cancelledCount = 0;
    let noShowCount = 0;
    let upcomingCount = 0;
    const todayStr = getIstDateStr(now);

    const serviceMap = new Map<string, { name: string; count: number; revenue: number }>();
    const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const weekdayCounts = new Map<string, { day: string; count: number; revenue: number }>(
      weekdayNames.map((d) => [d, { day: d, count: 0, revenue: 0 }])
    );
    const staffPerfMap = new Map<
      string,
      {
        staffId: string;
        staffName: string;
        totalAppointments: number;
        completed: number;
        cancelled: number;
        noShow: number;
        revenue: number;
      }
    >();

    for (const s of staffList) {
      staffPerfMap.set(s.id, {
        staffId: s.id,
        staffName: s.name || "Specialist",
        totalAppointments: 0,
        completed: 0,
        cancelled: 0,
        noShow: 0,
        revenue: 0,
      });
    }

    for (const a of filtered) {
      const st = String(a.status || "CONFIRMED").toUpperCase();
      const price = Number(a.service_price ?? a.price ?? 0) || 0;
      const isEligible = st === "CONFIRMED" || st === "COMPLETED";

      if (st === "COMPLETED") {
        completedCount++;
        realizedRevenue += price;
      } else if (st === "CANCELLED") {
        cancelledCount++;
      } else if (st === "NO_SHOW") {
        noShowCount++;
      }
      if ((st === "CONFIRMED" || st === "PENDING") && String(a.appointment_date || "") >= todayStr) {
        upcomingCount++;
      }
      if (isEligible) {
        bookedServiceValue += price;
      }

      const srvName = String(a.service_name || "Standard Service");
      const srvEntry = serviceMap.get(srvName) || { name: srvName, count: 0, revenue: 0 };
      srvEntry.count++;
      if (isEligible) srvEntry.revenue += price;
      serviceMap.set(srvName, srvEntry);

      if (a.appointment_date) {
        const dt = new Date(`${a.appointment_date}T00:00:00Z`);
        if (!Number.isNaN(dt.getTime())) {
          const dayLabel = weekdayNames[dt.getUTCDay()];
          const w = weekdayCounts.get(dayLabel)!;
          w.count++;
          if (isEligible) w.revenue += price;
        }
      }

      const sid = String(a.staff_id || "unassigned");
      const sName =
        a.staff_name || staffNameMap.get(sid) || (sid === "unassigned" ? "Unassigned" : "Specialist");
      const sEntry = staffPerfMap.get(sid) || {
        staffId: sid,
        staffName: sName,
        totalAppointments: 0,
        completed: 0,
        cancelled: 0,
        noShow: 0,
        revenue: 0,
      };
      sEntry.totalAppointments++;
      if (st === "COMPLETED") sEntry.completed++;
      else if (st === "CANCELLED") sEntry.cancelled++;
      else if (st === "NO_SHOW") sEntry.noShow++;
      if (st === "COMPLETED") sEntry.revenue += price;
      staffPerfMap.set(sid, sEntry);
    }

    const totalBookings = filtered.length;
    const finalizedCount = completedCount + cancelledCount + noShowCount;
    const completionRate =
      finalizedCount > 0 ? Number(((completedCount / finalizedCount) * 100).toFixed(1)) : 0;
    const cancellationRate =
      totalBookings > 0 ? Number(((cancelledCount / totalBookings) * 100).toFixed(1)) : 0;
    const noShowRate =
      finalizedCount > 0 ? Number(((noShowCount / finalizedCount) * 100).toFixed(1)) : 0;

    const popularServices = Array.from(serviceMap.values()).sort((a, b) => b.count - a.count);
    const busiestDays = Array.from(weekdayCounts.values()).sort((a, b) => b.count - a.count);
    const staffPerformance = Array.from(staffPerfMap.values()).sort(
      (a, b) => b.totalAppointments - a.totalAppointments
    );

    if (format === "csv") {
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const lines: string[] = [
        ["VISROSLOT Business Performance Report", `Range: ${range}`, `Generated: ${now.toISOString()}`]
          .map(esc)
          .join(","),
        "",
        ["Metric", "Value"].map(esc).join(","),
        ["Total Bookings", totalBookings].map(esc).join(","),
        ["Booked Service Value (INR)", bookedServiceValue].map(esc).join(","),
        ["Realized Revenue (Completed, INR)", realizedRevenue].map(esc).join(","),
        ["Completed", completedCount].map(esc).join(","),
        ["Cancelled", cancelledCount].map(esc).join(","),
        ["No-Show", noShowCount].map(esc).join(","),
        ["Completion Rate (%)", completionRate].map(esc).join(","),
        ["Cancellation Rate (%)", cancellationRate].map(esc).join(","),
        ["No-Show Rate (%)", noShowRate].map(esc).join(","),
        "",
        ["Staff Name", "Appointments", "Completed", "Cancelled", "No-Show", "Revenue (INR)"]
          .map(esc)
          .join(","),
        ...staffPerformance.map((sp) =>
          [sp.staffName, sp.totalAppointments, sp.completed, sp.cancelled, sp.noShow, sp.revenue]
            .map(esc)
            .join(",")
        ),
        "",
        ["Service", "Bookings", "Revenue (INR)"].map(esc).join(","),
        ...popularServices.map((srv) => [srv.name, srv.count, srv.revenue].map(esc).join(",")),
      ];

      return new NextResponse(lines.join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="visroslot-report-${todayStr}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const funnelCounts = { pageViews: 0, formStarts: 0, submissions: 0, confirmed: 0 };
    for (const fd of funnelSnap.docs || []) {
      const d = fd.data() || {};
      const evDate = String(d.created_at || "").slice(0, 10);
      if (!evDate || !isInDateRange(evDate, range, now)) continue;
      const ev = d.event_name;
      if (ev === "BOOKING_PAGE_VIEW") funnelCounts.pageViews++;
      else if (ev === "BOOKING_FORM_STARTED") funnelCounts.formStarts++;
      else if (ev === "BOOKING_SUBMITTED") funnelCounts.submissions++;
      else if (ev === "BOOKING_CONFIRMED") funnelCounts.confirmed++;
    }

    // P1: Previous-period comparison (null for ALL_TIME)
    let periodComparison: {
      completedServiceRevenue: ReturnType<typeof buildGrowthMetric>;
      successfulBookings: ReturnType<typeof buildGrowthMetric>;
      uniqueCompletedCustomers: ReturnType<typeof buildGrowthMetric>;
    } | null = null;

    if (range !== "ALL_TIME") {
      const prevFiltered = allAppts.filter((a) => isInPreviousDateRange(a.appointment_date, range, now));
      const currSuccessful = filtered.filter((a) => {
        const st = String(a.status || "CONFIRMED").toUpperCase();
        return st === "CONFIRMED" || st === "COMPLETED";
      }).length;
      const prevSuccessful = prevFiltered.filter((a) => {
        const st = String(a.status || "CONFIRMED").toUpperCase();
        return st === "CONFIRMED" || st === "COMPLETED";
      }).length;

      let prevCompletedRev = 0;
      const currCompletedCusts = new Set<string>();
      const prevCompletedCusts = new Set<string>();

      for (const a of filtered) {
        if (String(a.status || "").toUpperCase() === "COMPLETED") {
          const ck = getStableCustomerKey(a);
          if (ck) currCompletedCusts.add(ck);
        }
      }
      for (const a of prevFiltered) {
        if (String(a.status || "").toUpperCase() === "COMPLETED") {
          prevCompletedRev += Number(a.service_price ?? a.price ?? 0) || 0;
          const ck = getStableCustomerKey(a);
          if (ck) prevCompletedCusts.add(ck);
        }
      }

      periodComparison = {
        completedServiceRevenue: buildGrowthMetric(realizedRevenue, prevCompletedRev),
        successfulBookings: buildGrowthMetric(currSuccessful, prevSuccessful),
        uniqueCompletedCustomers: buildGrowthMetric(currCompletedCusts.size, prevCompletedCusts.size),
      };
    }

    // P1: Customer retention metrics (based on COMPLETED appointments, scoped to auth.businessId)
    const customerHistory = new Map<
      string,
      { firstCompletedDate: string; lastCompletedDate: string; completedCount: number }
    >();
    const upcomingCustomerSet = new Set<string>();

    for (const a of allAppts) {
      const st = String(a.status || "").toUpperCase();
      const dStr = String(a.appointment_date || "");
      const ck = getStableCustomerKey(a);
      if (!ck) continue;

      if (st === "COMPLETED" && /^\d{4}-\d{2}-\d{2}$/.test(dStr)) {
        const existing = customerHistory.get(ck);
        if (!existing) {
          customerHistory.set(ck, {
            firstCompletedDate: dStr,
            lastCompletedDate: dStr,
            completedCount: 1,
          });
        } else {
          if (dStr < existing.firstCompletedDate) existing.firstCompletedDate = dStr;
          if (dStr > existing.lastCompletedDate) existing.lastCompletedDate = dStr;
          existing.completedCount++;
        }
      } else if (st === "CONFIRMED" && /^\d{4}-\d{2}-\d{2}$/.test(dStr) && dStr >= todayStr) {
        upcomingCustomerSet.add(ck);
      }
    }

    const [istY, istM, istD] = todayStr.split("-").map(Number);
    const cutoffDate = new Date(Date.UTC(istY, istM - 1, istD));
    cutoffDate.setUTCDate(cutoffDate.getUTCDate() - 30);
    const inactiveCutoffStr = cutoffDate.toISOString().split("T")[0];

    let newCustomers = 0;
    let returningCustomers = 0;
    let inactiveCustomers = 0;

    for (const hist of Array.from(customerHistory.values())) {
      if (isInDateRange(hist.firstCompletedDate, range, now)) newCustomers++;
      if (hist.completedCount >= 2) returningCustomers++;
      if (hist.lastCompletedDate < inactiveCutoffStr) inactiveCustomers++;
    }

    const totalUniqueCompletedCustomers = customerHistory.size;
    const repeatBookingRate =
      totalUniqueCompletedCustomers > 0
        ? Number(((returningCustomers / totalUniqueCompletedCustomers) * 100).toFixed(1))
        : 0;

    const customerRetention = {
      totalUniqueCompletedCustomers,
      newCustomers,
      returningCustomers,
      repeatBookingRate,
      upcomingCustomers: upcomingCustomerSet.size,
      inactiveCustomers,
    };

    // P1: Payment Analytics (from appointment_payments ledger + filtered appointments)
    let grossRecordedPaise = 0;
    let totalRefundsPaise = 0;
    const methodBreakdownPaise: Record<string, number> = {
      CASH: 0,
      UPI: 0,
      CARD: 0,
      ONLINE: 0,
      OTHER: 0,
    };

    for (const pDoc of paymentsSnap.docs || []) {
      const p = pDoc.data() || {};
      const createdAt = p.created_at ? new Date(String(p.created_at)) : null;
      if (!createdAt || Number.isNaN(createdAt.getTime())) continue;
      const pIstDate = getIstDateStr(createdAt);
      if (!isInDateRange(pIstDate, range, now)) continue;

      const amt = Number(p.amount_paise) || 0;
      const m = String(p.method || "OTHER").toUpperCase();
      const bucket = m in methodBreakdownPaise ? m : "OTHER";

      if (p.type === "PAYMENT") {
        grossRecordedPaise += amt;
        methodBreakdownPaise[bucket] += amt;
      } else if (p.type === "REFUND") {
        totalRefundsPaise += amt;
        methodBreakdownPaise[bucket] -= amt;
      }
    }

    let paidCount = 0;
    let partialCount = 0;
    let unpaidCount = 0;
    let outstandingPaise = 0;

    for (const a of filtered) {
      const st = String(a.status || "CONFIRMED").toUpperCase();
      if (st === "CANCELLED" || st === "NO_SHOW") continue;
      const ps = String(a.payment_status || "UNRECORDED").toUpperCase();
      if (ps === "PAID") paidCount++;
      else if (ps === "PARTIAL" || ps === "PARTIALLY_REFUNDED") partialCount++;
      else unpaidCount++;

      const pricePaise = Math.round((Number(a.service_price ?? a.price ?? 0) || 0) * 100);
      const netPaid = Number(a.net_paid_amount_paise) || 0;
      if (pricePaise > netPaid) {
        outstandingPaise += pricePaise - netPaid;
      }
    }

    const paymentAnalytics = {
      grossRecordedPaise,
      totalRefundsPaise,
      netCollectedPaise: grossRecordedPaise - totalRefundsPaise,
      outstandingPaise,
      paidCount,
      partialCount,
      unpaidCount,
      methodBreakdownPaise,
    };

    return NextResponse.json(
      {
        success: true,
        range,
        conversionFunnel: funnelCounts,
        periodComparison,
        customerRetention,
        paymentAnalytics,
        summary: {
          totalBookings,
          completedCount,
          cancelledCount,
          noShowCount,
          upcomingCount,
          bookedServiceValue,
          realizedRevenue,
          completionRate,
          cancellationRate,
          noShowRate,
        },
        popularServices,
        busiestDays,
        staffPerformance,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    console.error("[Analytics Report Error]:", err);
    return NextResponse.json(
      { error: "REPORT_ERROR", message: err?.message || "Failed to generate report." },
      { status: 500 }
    );
  }
}
