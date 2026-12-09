import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusiness } from "@/lib/auth/serverAuth";
import { DEFAULT_SMS_SETTINGS, resolveSmsProvider } from "@/lib/sms/smsService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const auth = await resolveAuthorizedBusiness(db, req);
    if (!auth.authorized || !auth.businessId) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    const bDoc = await db.collection("businesses").doc(auth.businessId).get();
    const bData = (bDoc.data() as any) || {};
    const settings = { ...DEFAULT_SMS_SETTINGS, ...(bData.sms_settings || {}) };

    const logsSnap = await db
      .collection("sms_logs")
      .where("business_id", "==", auth.businessId)
      .limit(100)
      .get();

    const logs = logsSnap.docs
      .map((d: any) => d.data())
      .sort((a: any, b: any) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

    const summary = {
      total: logs.length,
      delivered: logs.filter((l: any) => l.status === "DELIVERED" || l.status === "SANDBOX_LOGGED").length,
      pending: logs.filter((l: any) => l.status === "PENDING").length,
      failed: logs.filter((l: any) => l.status === "FAILED").length,
      estimatedCostInr: logs.reduce((s: number, l: any) => s + (Number(l.estimated_cost_inr) || 0), 0),
      provider: resolveSmsProvider(),
    };

    return NextResponse.json({ settings, logs, summary });
  } catch (err: any) {
    return NextResponse.json({ error: "SMS_SETTINGS_LOAD_FAILED", message: err?.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const auth = await resolveAuthorizedBusiness(db, req);
    if (!auth.authorized || !auth.businessId) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));

    const nextSettings = {
      enabled: Boolean(body.enabled ?? true),
      bookingConfirmation: Boolean(body.bookingConfirmation ?? true),
      reminders: Boolean(body.reminders ?? true),
      cancellation: Boolean(body.cancellation ?? true),
      rescheduling: Boolean(body.rescheduling ?? true),
      completion: Boolean(body.completion ?? false),
      ownerAlerts: Boolean(body.ownerAlerts ?? true),
      reminder24h: Boolean(body.reminder24h ?? true),
      reminder1h: Boolean(body.reminder1h ?? true),
    };

    await db.collection("businesses").doc(auth.businessId).update({
      sms_settings: nextSettings,
      updated_at: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, settings: nextSettings });
  } catch (err: any) {
    return NextResponse.json({ error: "SMS_SETTINGS_SAVE_FAILED", message: err?.message }, { status: 500 });
  }
}
