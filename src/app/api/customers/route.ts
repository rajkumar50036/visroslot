import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusinessMember } from "@/lib/auth/serverAuth";
import { checkBusinessPremiumAccess } from "@/lib/subscription/planEntitlements";
import { stripDangerousMarkup } from "@/lib/privacy/dpdpEngine";
import {
  computeAppointmentStats,
  generateCustomerCode,
  normalizeCustomerPhone,
  recalculateCustomerStats,
  resolveTodayDateString,
  upsertAndSyncCustomerForBooking,
} from "@/lib/crm/customerSync";

export const dynamic = "force-dynamic";

const CreateCustomerSchema = z.object({
  businessId: z.string().optional(),
  full_name: z.string().trim().min(2, "Please enter the customer's full name (at least 2 characters).").max(120),
  phone: z
    .string()
    .trim()
    .refine((val) => {
      const digits = (val || "").replace(/\D/g, "");
      if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits);
      if (digits.length === 12 && digits.startsWith("91")) return /^[6-9]\d{9}$/.test(digits.slice(2));
      return digits.length >= 10 && digits.length <= 15;
    }, "Please enter a valid 10-digit Indian mobile number (starting with 6-9) or international phone number."),
  email: z.string().trim().email("Invalid email address").optional().or(z.literal("")),
  notes: z.string().trim().max(500).optional(),
});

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

    const [custSnap, apptsSnap, premAccess] = await Promise.all([
      db.collection("customers").where("business_id", "==", businessId).get(),
      db.collection("appointments").where("business_id", "==", businessId).get(),
      checkBusinessPremiumAccess(db, businessId),
    ]);

    const rawAppts: Array<Record<string, any>> = apptsSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    let rawCustomers: Array<Record<string, any>> = custSnap.docs
      .map((d: any) => ({ id: d.id, _ref: d.ref, ...d.data() }))
      .filter((c: any) => !c.merged_into);

    // Backfill any unlinked appointments that don't yet have a CRM customer profile
    const knownIds = new Set(rawCustomers.map((c) => c.id));
    const knownPhones = new Set(
      rawCustomers
        .map((c) => normalizeCustomerPhone(c.normalized_phone || c.phone))
        .filter(Boolean)
    );
    const unlinkedAppts = rawAppts
      .filter((a: any) => {
        if (a.customer_id && knownIds.has(a.customer_id)) return false;
        const ap = normalizeCustomerPhone(a.customer_phone || a.customer?.phone);
        if (ap && knownPhones.has(ap)) return false;
        return Boolean(ap || a.customer_name || a.customer?.name);
      })
      .sort((a: any, b: any) =>
        String(a.created_at || a.appointment_date || "").localeCompare(
          String(b.created_at || b.appointment_date || "")
        )
      );

    if (unlinkedAppts.length > 0) {
      let backfilledAny = false;
      for (const a of unlinkedAppts) {
        const rawPhone = String(a.customer_phone || a.customer?.phone || "").trim();
        const normPhone = normalizeCustomerPhone(rawPhone);
        if (normPhone && knownPhones.has(normPhone)) continue;
        try {
          const synced = await upsertAndSyncCustomerForBooking(db, {
            businessId,
            appointmentId: a.id,
            customerName: String(a.customer_name || a.customer?.name || "Guest Client").trim(),
            customerPhone: rawPhone || normPhone,
            customerEmail: String(a.customer_email || a.customer?.email || "").trim(),
            appointmentDate: String(a.appointment_date || todayStr),
            startTime: String(a.start_time || "10:00:00"),
          });
          if (normPhone) knownPhones.add(normPhone);
          knownIds.add(synced.customerId);
          backfilledAny = true;
        } catch {
          // non-fatal backfill
        }
      }
      if (backfilledAny) {
        const freshCustSnap = await db.collection("customers").where("business_id", "==", businessId).get();
        rawCustomers = freshCustSnap.docs
          .map((d: any) => ({ id: d.id, _ref: d.ref, ...d.data() }))
          .filter((c: any) => !c.merged_into);
      }
    }

    const cutoff30dMs = Date.now() - 30 * 86400 * 1000;
    const nowIsoList = new Date().toISOString();
    const upcomingVerifyUpdates: Array<Promise<any>> = [];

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

      const resolvedPhone =
        String(c.phone || "").trim() ||
        String(
          matchingAppts.find((a: any) => a.customer_phone || a.customer?.phone)?.customer_phone ||
            matchingAppts.find((a: any) => a.customer?.phone)?.customer?.phone ||
            c.normalized_phone ||
            ""
        ).trim();

      const autoVerifyUpcoming = Boolean(stats.upcoming_appointments > 0 && resolvedPhone);
      const effectiveVerified = Boolean(c.phone_verified || autoVerifyUpcoming);
      const effectiveVerifiedAt = c.verified_at || (effectiveVerified ? nowIsoList : null);
      if (autoVerifyUpcoming && !c.phone_verified && c._ref) {
        upcomingVerifyUpdates.push(
          c._ref.update({
            phone: c.phone || resolvedPhone,
            normalized_phone: c.normalized_phone || normalizeCustomerPhone(resolvedPhone),
            phone_verified: true,
            verification_status: "VERIFIED",
            verification_method: c.verification_method || "OWNER_BULK_UPCOMING",
            verified_at: effectiveVerifiedAt,
            updated_at: nowIsoList,
          })
        );
      }

      const validCustomerCode =
        c.customer_code &&
        c.customer_code !== "CUST-EFINED" &&
        c.customer_code !== "CUST-UNDEFINED"
          ? c.customer_code
          : generateCustomerCode(c.id);

      return {
        id: c.id,
        customer_code: validCustomerCode,
        business_id: businessId,
        full_name: c.full_name || "Guest Client",
        phone: resolvedPhone,
        email: c.email || "",
        photo_url: c.photo_url || null,
        tags: Array.isArray(c.tags) ? c.tags : [],
        phone_verified: effectiveVerified,
        verification_status: effectiveVerified ? "VERIFIED" : "UNVERIFIED",
        verified_at: effectiveVerifiedAt,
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

    if (upcomingVerifyUpdates.length > 0) {
      await Promise.all(upcomingVerifyUpdates.map((p) => p.catch(() => null)));
    }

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
    const tagFilter = (searchParams.get("tag") || "").trim();
    const sortBy = (searchParams.get("sort") || "recent").toLowerCase();

    const filtered = enriched.filter((c) => {
      if (filter === "new" && c.is_returning_customer) return false;
      if (filter === "returning" && !c.is_returning_customer) return false;
      if (filter === "recent" && !c.recently_active) return false;
      if (filter === "upcoming" && c.upcoming_appointments === 0) return false;
      if (filter === "verified" && !c.phone_verified) return false;
      if (filter === "unverified" && c.phone_verified) return false;
      if (filter === "merge_pending" && !c.pending_merge_candidate) return false;
      if (
        tagFilter &&
        premAccess.allowed &&
        !(Array.isArray(c.tags) && c.tags.some((t: string) => t.toLowerCase() === tagFilter.toLowerCase()))
      ) {
        return false;
      }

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
      entitlements: premAccess.entitlements,
      kpis,
      customers: filtered,
    });
  } catch (err: any) {
    console.error("[Customers GET Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to load customers" }, { status: 500 });
  }
}

// POST: Create customer profile with Name + Phone Number only (deduplicated per business)
export async function POST(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    const parsed = CreateCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: parsed.error.errors[0]?.message || "Name and valid phone number are required." },
        { status: 400 }
      );
    }

    const authCheck = await resolveAuthorizedBusinessMember(req, db, {
      businessId: parsed.data.businessId,
    });
    if (!authCheck.authorized) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }
    if (!authCheck.permissions.can_view_customers) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "You do not have permission to create customer profiles." },
        { status: 403 }
      );
    }

    const { businessId } = authCheck;
    const cleanName = stripDangerousMarkup(parsed.data.full_name, 120);
    const cleanPhoneRaw = stripDangerousMarkup(parsed.data.phone, 24);
    const normPhone = normalizeCustomerPhone(cleanPhoneRaw) || cleanPhoneRaw.replace(/\D/g, "");
    const formattedPhone =
      normPhone.length === 10 ? `+91 ${normPhone.slice(0, 5)} ${normPhone.slice(5)}` : cleanPhoneRaw;
    const cleanEmail = parsed.data.email ? stripDangerousMarkup(parsed.data.email, 120).toLowerCase() : "";
    const cleanNotes = parsed.data.notes ? stripDangerousMarkup(parsed.data.notes, 500) : "";

    const existingSnap = await db.collection("customers").where("business_id", "==", businessId).get();
    const existingMatch = existingSnap.docs
      .map((d: any) => ({ id: d.id, ref: d.ref, ...d.data() }))
      .find((c: any) => !c.merged_into && normalizeCustomerPhone(c.normalized_phone || c.phone) === normPhone);

    const nowIso = new Date().toISOString();
    const hasValidPhone = Boolean(normPhone);
    if (existingMatch) {
      let existingVerified = Boolean(existingMatch.phone_verified);
      let existingVerifiedAt = existingMatch.verified_at || null;
      if (hasValidPhone && !existingVerified && existingMatch.ref) {
        existingVerified = true;
        existingVerifiedAt = existingVerifiedAt || nowIso;
        await existingMatch.ref
          .update({
            phone_verified: true,
            verification_status: "VERIFIED",
            verification_method: existingMatch.verification_method || "OWNER_MANUAL",
            verified_at: existingVerifiedAt,
            updated_at: nowIso,
          })
          .catch(() => {});
      }
      return NextResponse.json({
        success: true,
        alreadyExists: true,
        message: "Existing customer profile found for this phone number.",
        customer: {
          id: existingMatch.id,
          customer_code: existingMatch.customer_code || generateCustomerCode(existingMatch.id),
          business_id: businessId,
          full_name: existingMatch.full_name,
          phone: existingMatch.phone || formattedPhone,
          email: existingMatch.email || "",
          phone_verified: existingVerified,
          verification_status: existingVerified ? "VERIFIED" : "UNVERIFIED",
          verified_at: existingVerifiedAt,
          total_appointments: Number(existingMatch.total_appointments || 0),
          is_returning_customer: Boolean(existingMatch.is_returning_customer),
          customer_label: existingMatch.customer_label || "New Customer",
        },
      });
    }

    const custRef = db.collection("customers").doc();
    const customerId = custRef.id;
    const customerCode = generateCustomerCode(customerId);
    const newRecord = {
      id: customerId,
      customer_code: customerCode,
      business_id: businessId,
      full_name: cleanName,
      phone: formattedPhone,
      normalized_phone: normPhone,
      email: cleanEmail,
      photo_url: null,
      notes: cleanNotes || null,
      tags: [],
      phone_verified: hasValidPhone,
      verification_status: hasValidPhone ? "VERIFIED" : "UNVERIFIED",
      verification_method: hasValidPhone ? "OWNER_MANUAL" : null,
      verified_at: hasValidPhone ? nowIso : null,
      pending_merge_candidate: null,
      merged_into: null,
      total_bookings: 0,
      total_appointments: 0,
      completed_appointments: 0,
      cancelled_appointments: 0,
      no_show_appointments: 0,
      upcoming_appointments: 0,
      first_appointment_date: null,
      last_appointment_date: null,
      last_visit_at: null,
      is_returning_customer: false,
      customer_label: "New Customer" as const,
      dpdp_consent: true,
      marketing_consent: false,
      consent_timestamp: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    };

    await custRef.set(newRecord);

    // Link any historical unlinked appointments with matching normalized phone
    const apptsSnap = await db.collection("appointments").where("business_id", "==", businessId).get();
    const matchingAppts = apptsSnap.docs.filter((d: any) => {
      const a = d.data() || {};
      const ap = normalizeCustomerPhone(a.customer_phone || a.customer?.phone);
      return ap && ap === normPhone && !a.customer_id;
    });
    if (matchingAppts.length > 0) {
      await Promise.all(
        matchingAppts.map((d: any) => d.ref.update({ customer_id: customerId, updated_at: nowIso }).catch(() => {}))
      );
      await recalculateCustomerStats(db, businessId, customerId).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      alreadyExists: false,
      message: "Customer profile created.",
      customer: newRecord,
    });
  } catch (err: any) {
    console.error("[Customers POST Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to create customer profile" }, { status: 500 });
  }
}
