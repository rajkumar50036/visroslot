import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusinessMember } from "@/lib/auth/serverAuth";
import { checkBusinessPremiumAccess } from "@/lib/subscription/planEntitlements";
import {
  computeAppointmentStats,
  generateCustomerCode,
  normalizeCustomerPhone,
  resolveTodayDateString,
} from "@/lib/crm/customerSync";
import { stripDangerousMarkup } from "@/lib/privacy/dpdpEngine";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const { searchParams } = new URL(req.url);
    const authCheck = await resolveAuthorizedBusinessMember(req, db, {
      businessId: searchParams.get("businessId"),
    });
    if (!authCheck.authorized) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    if (!authCheck.permissions.can_view_customers) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const customerId = params.id;
    const custDoc = await db.collection("customers").doc(customerId).get();
    if (!custDoc.exists) {
      return NextResponse.json({ error: "CUSTOMER_NOT_FOUND" }, { status: 404 });
    }

    const custData = custDoc.data() || {};
    if (custData.business_id !== authCheck.businessId) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const tz = String(authCheck.business?.timezone || "Asia/Kolkata");
    const todayStr = resolveTodayDateString(tz);

    const [apptsSnap, verSnap, premAccess] = await Promise.all([
      db
        .collection("appointments")
        .where("business_id", "==", authCheck.businessId)
        .get(),
      db
        .collection("customer_verifications")
        .where("business_id", "==", authCheck.businessId)
        .where("customer_id", "==", customerId)
        .get()
        .catch(() => ({ docs: [] })),
      checkBusinessPremiumAccess(db, authCheck.businessId),
    ]);

    const custPhoneNorm = normalizeCustomerPhone(custData.normalized_phone || custData.phone);
    const custEmail = String(custData.email || "").toLowerCase().trim();

    const appointments = apptsSnap.docs
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .filter((a: any) => {
        if (a.customer_id && a.customer_id === customerId) return true;
        if (!a.customer_id) {
          const ap = normalizeCustomerPhone(a.customer_phone || a.customer?.phone);
          const ae = String(a.customer_email || a.customer?.email || "").toLowerCase().trim();
          return (custPhoneNorm && ap === custPhoneNorm) || (custEmail && ae === custEmail);
        }
        return false;
      })
      .sort((a: any, b: any) => {
        const dDiff = String(b.appointment_date || "").localeCompare(String(a.appointment_date || ""));
        if (dDiff !== 0) return dDiff;
        return String(b.start_time || "").localeCompare(String(a.start_time || ""));
      });

    const stats = computeAppointmentStats(appointments, tz);
    const resolvedPhone = String(custData.phone || custData.normalized_phone || "").trim();
    const shouldVerifyUpcoming = Boolean(stats.upcoming_appointments > 0 && resolvedPhone);
    let phoneVerified = Boolean(custData.phone_verified);
    let verificationMethod = custData.verification_method || null;
    let verifiedAt = custData.verified_at || null;
    if (shouldVerifyUpcoming && !phoneVerified) {
      const nowIso = new Date().toISOString();
      phoneVerified = true;
      verificationMethod = verificationMethod || "OWNER_BULK_UPCOMING";
      verifiedAt = verifiedAt || nowIso;
      await custDoc.ref
        .update({
          phone: custData.phone || resolvedPhone,
          normalized_phone: custData.normalized_phone || normalizeCustomerPhone(resolvedPhone),
          phone_verified: true,
          verification_status: "VERIFIED",
          verification_method: verificationMethod,
          verified_at: verifiedAt,
          updated_at: nowIso,
        })
        .catch(() => {});
    }
    const realizedRevenue = appointments
      .filter((a: any) => String(a.status || "").toUpperCase() === "COMPLETED")
      .reduce((sum: number, a: any) => sum + (Number(a.service_price ?? a.price) || 0), 0);

    // Strip any secret/OTP values defensively from verification history
    const verifications = (verSnap.docs || [])
      .map((d: any) => {
        const v = d.data() || {};
        return {
          id: d.id,
          customer_id: v.customer_id,
          business_id: v.business_id,
          phone: v.phone || null,
          email: v.email || null,
          verification_method: v.verification_method || "OTP_EMAIL",
          verification_status: v.verification_status || "VERIFIED",
          verified_at: v.verified_at || v.created_at || null,
        };
      })
      .sort((a: any, b: any) =>
        String(b.verified_at || "").localeCompare(String(a.verified_at || ""))
      );

    // If pending merge candidate exists, fetch up-to-date summary within same business
    let mergeCandidate = custData.pending_merge_candidate || null;
    if (mergeCandidate?.candidate_customer_id) {
      const candDoc = await db
        .collection("customers")
        .doc(mergeCandidate.candidate_customer_id)
        .get()
        .catch(() => null);
      if (!candDoc?.exists || candDoc.data()?.merged_into || candDoc.data()?.business_id !== authCheck.businessId) {
        mergeCandidate = null;
      }
    }

    return NextResponse.json({
      success: true,
      businessId: authCheck.businessId,
      todayStr,
      memberRole: authCheck.memberRole,
      permissions: authCheck.permissions,
      customer: {
        id: custDoc.id,
        customer_code:
          custData.customer_code &&
          custData.customer_code !== "CUST-EFINED" &&
          custData.customer_code !== "CUST-UNDEFINED"
            ? custData.customer_code
            : generateCustomerCode(custDoc.id),
        business_id: custData.business_id,
        full_name: custData.full_name || "Guest Client",
        phone: custData.phone || "",
        email: custData.email || "",
        photo_url: custData.photo_url || null,
        tags: Array.isArray(custData.tags) ? custData.tags : [],
        phone_verified: phoneVerified,
        verification_status: phoneVerified ? "VERIFIED" : "UNVERIFIED",
        verification_method: verificationMethod,
        verified_at: verifiedAt,
        first_appointment_date: stats.first_appointment_date || custData.first_appointment_date || null,
        last_appointment_date: stats.last_appointment_date || custData.last_appointment_date || null,
        total_appointments: stats.total_appointments,
        completed_appointments: stats.completed_appointments,
        cancelled_appointments: stats.cancelled_appointments,
        no_show_appointments: stats.no_show_appointments,
        upcoming_appointments: stats.upcoming_appointments,
        is_returning_customer: stats.is_returning_customer,
        customer_label: stats.customer_label,
        realized_revenue: realizedRevenue,
        pending_merge_candidate: mergeCandidate,
        merged_into: custData.merged_into || null,
        created_at: custData.created_at || "",
        updated_at: custData.updated_at || "",
      },
      appointments,
      verifications,
      entitlements: premAccess.entitlements,
    });
  } catch (err: any) {
    console.error("[Customer Detail GET Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to load customer" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    }

    const authCheck = await resolveAuthorizedBusinessMember(req, db, {
      businessId: typeof body.businessId === "string" ? body.businessId : undefined,
    });
    if (!authCheck.authorized) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    if (!authCheck.permissions.can_view_customers) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const customerId = params.id;
    const custDoc = await db.collection("customers").doc(customerId).get();
    if (!custDoc.exists) {
      return NextResponse.json({ error: "CUSTOMER_NOT_FOUND" }, { status: 404 });
    }

    const existing = custDoc.data() || {};
    if (existing.business_id !== authCheck.businessId) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, any> = { updated_at: nowIso };

    if (typeof body.full_name === "string" && body.full_name.trim().length >= 2) {
      updatePayload.full_name = stripDangerousMarkup(body.full_name, 120);
    }
    if (typeof body.email === "string") {
      updatePayload.email = body.email.toLowerCase().trim();
    }
    if (typeof body.photo_url === "string" || body.photo_url === null) {
      updatePayload.photo_url = body.photo_url;
    }
    if (Array.isArray(body.tags)) {
      const prem = await checkBusinessPremiumAccess(db, authCheck.businessId);
      if (!prem.allowed) {
        return NextResponse.json(
          {
            error: "PREMIUM_PLAN_REQUIRED",
            upgradeUrl: "/app/subscription?plan=business",
            message:
              prem.reason ||
              "Customer tagging & segmentation require the Premium plan (₹999/month).",
          },
          { status: 403 }
        );
      }
      updatePayload.tags = body.tags
        .map((t: any) => stripDangerousMarkup(String(t || ""), 40))
        .filter(Boolean)
        .slice(0, 15);
    }
    if (body.dismiss_merge === true) {
      updatePayload.pending_merge_candidate = null;
    }

    await custDoc.ref.update(updatePayload);

    await db.collection("admin_audit_logs").add({
      admin_uid: authCheck.user.uid,
      action: "CUSTOMER_PROFILE_UPDATED",
      target_record: customerId,
      target_type: "customer",
      outcome: "SUCCESS",
      metadata: { businessId: authCheck.businessId, updatedFields: Object.keys(updatePayload) },
      created_at: nowIso,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      customer: { id: customerId, ...existing, ...updatePayload },
    });
  } catch (err: any) {
    console.error("[Customer PATCH Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to update customer" }, { status: 500 });
  }
}
