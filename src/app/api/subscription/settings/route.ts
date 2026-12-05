import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { verifySuperAdminSession, logAdminAudit } from "@/lib/auth/superAdmin";
import {
  getSubscriptionSettings,
  saveSubscriptionSettings,
  DEFAULT_SUBSCRIPTION_SETTINGS,
} from "@/lib/subscription/autopayLifecycle";

/**
 * Public-safe GET returns the platform's configured trial & monthly pricing configuration
 * so checkout and customer dashboards always reflect the latest Business Owner settings.
 */
export async function GET() {
  try {
    const { db } = getFirebaseAdmin();
    const settings = await getSubscriptionSettings(db);
    return NextResponse.json({
      success: true,
      settings,
    });
  } catch (err: any) {
    return NextResponse.json({
      success: true,
      settings: DEFAULT_SUBSCRIPTION_SETTINGS,
      warning: err?.message,
    });
  }
}

/**
 * Strictly Owner/Super-Admin only mutation for subscription controls:
 * - Enable / disable free trials for NEW customers (never affects existing active trials)
 * - Customize trial duration days
 * - Enable / disable new AutoPay enrollments (never cancels existing mandates)
 * - Customize monthly subscription pricing
 * - Configure grace period & retry rules
 */
async function updateSettings(req: NextRequest) {
  const auth = await verifySuperAdminSession(req);
  if (!auth.isAuthorized) {
    return NextResponse.json(
      { success: false, error: "Unauthorized: Owner access required." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { db, isConfigured } = getFirebaseAdmin();
    if (!isConfigured || !db) {
      return NextResponse.json({ success: false, error: "Database unavailable" }, { status: 500 });
    }

    const updated = await saveSubscriptionSettings(
      db,
      body,
      auth.email || auth.uid || "super_admin"
    );

    await logAdminAudit({
      admin_uid: auth.uid || "super_admin",
      admin_email: auth.email || "super_admin",
      action: "SUBSCRIPTION_SETTINGS_UPDATED",
      target_record: "subscription_settings/global",
      target_type: "system",
      outcome: "SUCCESS",
      metadata: updated as Record<string, any>,
      ip_address: req.headers.get("x-forwarded-for") || "unknown",
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      settings: updated,
      message:
        "Subscription controls updated. Existing active trials and customer AutoPay mandates remain undisturbed.",
    });
  } catch (err: any) {
    console.error("[Subscription Settings PUT Error]:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update subscription settings" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  return updateSettings(req);
}

export async function POST(req: NextRequest) {
  return updateSettings(req);
}
