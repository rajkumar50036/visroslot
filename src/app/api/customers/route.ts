import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusinessMember } from "@/lib/auth/serverAuth";
import {
  computeAppointmentStats,
  generateCustomerCode,
  normalizeCustomerPhone,
  resolveTodayDateString,
} from "@/lib/crm/customerSync";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const { searchParams } = new URL(req.url);
    const requestedBusinessId = searchParams.get("businessId");

    const authCheck = await resolveAuthorizedBusinessMember(req, db, {
      businessId: requestedBusinessId,
    });
    if (!authCheck.authorized) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    if (!authCheck.permissions.can_view_customers) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "You do not have permission to view customer records." },
        { status: 403 }
      );
    }

    const { businessId, business, memberRole, permissions } = authCheck;
    const tz = String(business?.timezone || "Asia/Kolkata");
    const todayStr = resolveTodayDateString(tz);

    const [custSnap, apptsSnap] = await Promise.all([
      db.collection("customers").where("business_id", "==", businessId).get(),
      db.collection("appointments").where("business_id", "==", businessId).get(),
    ]);

    const rawAppts: Array<Record<string, any>> = apptsSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    const rawCustomers: Array<Record<string, any>> = custSnap.docs
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .filter((c: any) => !c.merged_into);

    const cutoff30dMs = Date.now() - 30 * 86400 * 1000;

    // Build sanitized customer summary list (DO NOT expose private staff notes in directory listing)
    const enriched: Array<{
      id: string;
      customer_code: string;
      business_id: string;
      full_name: string;
      phone: string;
      email: string;
      photo_url: string | null;
      tags: string[];
      phone_verified: boolean;
      verification_status: "VERIFIED" | "UNVERIFIED";
      verified_at: string | null;
      first_appointment_date: string | null;
      last_appointment_date: string | null;
      total_appointments: number;
      completed_appointments: number;
      cancelled_appointments: number;
      no_show_appointments: number;
      upcoming_appointments: number;
      is_returning_customer: boolean;
      customer_label: "Returning Customer" | "New Customer";
      recently_active: boolean;
      realized_revenue: number;
      favorite_service: string | null;
      pending_merge_candidate: any;
      created_at: string;
      updated_at: string;
    }> = rawCustomers.map((c: Record<string, any>) => {
      const custPhoneNorm = normalizeCustomerPhone(c.normalized_phone || c.phone);
      const custEmail = String(c.email || "").toLowerCase().trim();

      const matchingAppts = rawAppts.filter((a: any) => {
        if (a.customer_id && a.customer_id === c.id) return true;
        if (!a.customer_id) {
          const ap = normalizeCustomerPhone(a.customer_phone || a.customer?.phone);
          const ae = String(a.customer_email || a.customer?.email || "").toLowerCase().trim();
          return (custPhoneNorm && ap === custPhoneNorm) || (custEmail && ae === custEmail);
        }
        return false;
      });

      const stats = computeAppointmentStats(matchingAppts, tz);
      const lastDate = stats.last_appointment_date || c.last_appointment_date || null;
      const lastMs = lastDate ? Date.parse(`${lastDate}T00:00:00+05:30`) : NaN;
      const createdMs = c.created_at ? Date.parse(c.created_at) : NaN;
      const recentlyActive =
        (Number.isFinite(lastMs) && lastMs >= cutoff30dMs) ||
        (Number.isFinite(createdMs) && createdMs >= cutoff30dMs);

      const realizedRevenue = matchingAppts
        .filter((a: any) => String(a.status || "").toUpperCase() === "COMPLETED")
        .reduce((sum: number, a: any) => sum + (Number(a.service_price ?? a.price) || 0), 0);

      const serviceCounts = new Map<string, number>();
      for (const a of matchingAppts) {
        if (String(a.status || "").toUpperCase() === "CANCELLED" || !a.service_name) continue;
        serviceCounts.set(a.service_name, (serviceCounts.get(a.service_name) || 0) + 1);
      }
      const favoriteService =
        Array.from(serviceCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

      return {
        id: c.id,
        customer_code: c.customer_code || generateCustomerCode(c.id),
        business_id: businessId,
        full_name: c.full_name || "Guest Client",
        phone: c.phone || "",
        email: c.email || "",
        photo_url: c.photo_url || null,
        tags: Array.isArray(c.tags) ? c.tags : [],
        phone_verified: Boolean(c.phone_verified),
        verification_status: c.phone_verified ? "VERIFIED" : "UNVERIFIED",
        verified_at: c.verified_at || null,
        first_appointment_date: stats.first_appointment_date || c.first_appointment_date || null,
        last_appointment_date: lastDate,
        total_appointments: stats.total_appointments,
        completed_appointments: stats.completed_appointments,
        cancelled_appointments: stats.cancelled_appointments,
        no_show_appointments: stats.no_show_appointments,
        upcoming_appointments: stats.upcoming_appointments,
        is_returning_customer: stats.is_returning_customer,
        customer_label: stats.customer_label,
        recently_active: recentlyActive,
        realized_revenue: realizedRevenue,
        favorite_service: favoriteService,
        pending_merge_candidate: c.pending_merge_candidate || null,
        created_at: c.created_at || "",
        updated_at: c.updated_at || c.created_at || "",
      };
    });

    // Global KPIs prior to search/filter
    const kpis = {
      totalCustomers: enriched.length,
      newCustomers: enriched.filter((c) => !c.is_returning_customer).length,
      returningCustomers: enriched.filter((c) => c.is_returning_customer).length,
      recentlyActiveCustomers: enriched.filter((c) => c.recently_active).length,
      upcomingCustomers: enriched.filter((c) => c.upcoming_appointments > 0).length,
      verifiedCustomers: enriched.filter((c) => c.phone_verified).length,
      pendingMerges: enriched.filter((c) => Boolean(c.pending_merge_candidate)).length,
    };

    // Apply search & filter
    const q = (searchParams.get("search") || "").toLowerCase().trim();
    const qDigits = normalizeCustomerPhone(q) || q.replace(/\D/g, "");
    const filter = (searchParams.get("filter") || "all").toLowerCase();
    const sortBy = (searchParams.get("sort") || "recent").toLowerCase();

    const filtered = enriched.filter((c) => {
      if (filter === "new" && c.is_returning_customer) return false;
      if (filter === "returning" && !c.is_returning_customer) return false;
      if (filter === "recent" && !c.recently_active) return false;
      if (filter === "upcoming" && c.upcoming_appointments === 0) return false;
      if (filter === "verified" && !c.phone_verified) return false;
      if (filter === "unverified" && c.phone_verified) return false;
      if (filter === "merge_pending" && !c.pending_merge_candidate) return false;

      if (!q) return true;
      const matchesName = (c.full_name || "").toLowerCase().includes(q);
      const matchesPhone =
        (c.phone || "").toLowerCase().includes(q) ||
        (qDigits.length >= 4 && normalizeCustomerPhone(c.phone).includes(qDigits));
      const matchesId =
        c.id.toLowerCase().includes(q) ||
        (c.customer_code || "").toLowerCase().includes(q);
      return matchesName || matchesPhone || matchesId;
    });

    filtered.sort((a, b) => {
      if (sortBy === "visits") {
        return b.total_appointments - a.total_appointments;
      }
      if (sortBy === "name") {
        return (a.full_name || "").localeCompare(b.full_name || "");
      }
      return (b.last_appointment_date || b.created_at || "").localeCompare(
        a.last_appointment_date || a.created_at || ""
      );
    });

    return NextResponse.json({
      success: true,
      businessId,
      businessName: business?.name || "Business",
      todayStr,
      memberRole,
      permissions,
      kpis,
      customers: filtered,
    });
  } catch (err: any) {
    console.error("[Customers GET Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to load customers" }, { status: 500 });
  }
}
