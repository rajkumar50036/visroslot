import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { executeDataErasure } from "@/lib/privacy/dpdpEngine";
import { clearUserSessionCookies, resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "privacy_delete",
      req,
      limit: 5,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many account deletion requests. Please wait a minute." },
        { status: 429 }
      );
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database service unavailable." }, { status: 503 });
    }

    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json(
        { error: "Authentication required to request account deletion." },
        { status: 401 }
      );
    }

    const targetUserId = authUser.uid;
    const body = await req.json().catch(() => ({}));
    if (body?.userId && body.userId !== targetUserId) {
      return NextResponse.json(
        { error: "Forbidden: You can only delete your own account." },
        { status: 403 }
      );
    }

    const timestamp = new Date().toISOString();
    const uData = authUser.userData || {};

    const erasureSummary = await executeDataErasure({
      db,
      userId: targetUserId,
      email: uData.email || authUser.email || null,
      phone: uData.phone || uData.mobile || null,
    });

    const deletionAudit = {
      user_id: targetUserId,
      deleted_at: timestamp,
      status: "ANONYMIZED",
      dpdp_erasure_requested: true,
      legal_tax_retention_retained: erasureSummary.statutoryFinancialRecordsRetained > 0,
      summary: erasureSummary,
      role: uData.role || "CUSTOMER",
    };

    await db
      .collection("privacy_deletions")
      .doc(`del_${targetUserId}_${Date.now()}`)
      .set(deletionAudit);

    const response = NextResponse.json({
      success: true,
      message:
        "Your account has been deactivated and your personal details have been anonymized while retaining only statutorily required tax/payment records.",
      anonymizedAt: timestamp,
      summary: erasureSummary,
    });

    clearUserSessionCookies(response);
    return response;
  } catch (err: any) {
    console.error("Delete account error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to execute account deletion." },
      { status: 500 }
    );
  }
}
