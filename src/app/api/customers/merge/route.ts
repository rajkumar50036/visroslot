import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusinessMember } from "@/lib/auth/serverAuth";
import { checkBusinessPremiumAccess } from "@/lib/subscription/planEntitlements";
import { mergeCustomerProfiles } from "@/lib/crm/customerSync";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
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

    if (authCheck.memberRole !== "OWNER" && !authCheck.permissions.can_manage_merges) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "Owner or authorized manager permission required to merge profiles." },
        { status: 403 }
      );
    }

    const prem = await checkBusinessPremiumAccess(db, authCheck.businessId);
    if (!prem.allowed) {
      return NextResponse.json(
        {
          error: "PREMIUM_PLAN_REQUIRED",
          upgradeUrl: "/app/subscription?plan=business",
          message:
            prem.reason ||
            "Duplicate profile merging is a Premium CRM feature (₹999/month).",
        },
        { status: 403 }
      );
    }

    const action = String(body.action || "merge").toLowerCase();
    const nowIso = new Date().toISOString();

    if (action === "dismiss") {
      const targetId = String(body.customerId || "").trim();
      if (!targetId) {
        return NextResponse.json({ error: "customerId required" }, { status: 400 });
      }
      const docSnap = await db.collection("customers").doc(targetId).get();
      if (!docSnap.exists || docSnap.data()?.business_id !== authCheck.businessId) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      await docSnap.ref.update({
        pending_merge_candidate: null,
        updated_at: nowIso,
      });
      return NextResponse.json({ success: true, dismissed: true });
    }

    const primaryCustomerId = String(body.primaryCustomerId || "").trim();
    const duplicateCustomerId = String(body.duplicateCustomerId || "").trim();

    if (!primaryCustomerId || !duplicateCustomerId) {
      return NextResponse.json(
        { error: "primaryCustomerId and duplicateCustomerId are required" },
        { status: 400 }
      );
    }

    const result = await mergeCustomerProfiles(db, {
      businessId: authCheck.businessId,
      primaryCustomerId,
      duplicateCustomerId,
      actorUid: authCheck.user.uid,
      actorName: authCheck.memberName,
    });

    await db.collection("admin_audit_logs").add({
      admin_uid: authCheck.user.uid,
      action: "CUSTOMER_PROFILES_MERGED",
      target_record: primaryCustomerId,
      target_type: "customer",
      outcome: "SUCCESS",
      metadata: {
        businessId: authCheck.businessId,
        duplicateCustomerId,
        reassignedAppointments: result.mergedCount,
      },
      created_at: nowIso,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      primaryCustomerId,
      duplicateCustomerId,
      mergedAppointments: result.mergedCount,
      stats: result.stats,
    });
  } catch (err: any) {
    const msg = err?.message || "Merge failed";
    const status = msg === "TENANT_MISMATCH" ? 403 : msg === "CUSTOMER_NOT_FOUND" ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
