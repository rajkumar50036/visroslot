import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { sendSmsWithIdempotency } from "@/lib/sms/smsService";
import { mergeSmsSettings } from "@/lib/sms/appointmentSmsTriggers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = req.headers.get("authorization") || "";
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
      }
    }

    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const nowMs = Date.now();
    const todayStr = new Date(nowMs).toISOString().slice(0, 10);
    const tomorrowStr = new Date(nowMs + 86400_000).toISOString().slice(0, 10);

    const snap = await db
      .collection("appointments")
      .where("status", "==", "CONFIRMED")
      .where("appointment_date", ">=", todayStr)
      .where("appointment_date", "<=", tomorrowStr)
      .get();

    let sent24h = 0;
    let sent1h = 0;
    const businessCache = new Map<string, any>();

    for (const doc of snap.docs) {
      const a = doc.data() as any;
      if (!a.customer_phone || !a.appointment_date || !a.start_time) continue;

      const apptMs = Date.parse(`${a.appointment_date}T${a.start_time}`);
      if (Number.isNaN(apptMs)) continue;
      const diffHours = (apptMs - nowMs) / 3600_000;

      if (!businessCache.has(a.business_id)) {
        const bDoc = await db.collection("businesses").doc(a.business_id).get();
        businessCache.set(a.business_id, bDoc.exists ? bDoc.data() : {});
      }
      const bData = businessCache.get(a.business_id) || {};
      const settings = mergeSmsSettings(bData.sms_settings);
      if (!settings.enabled || !settings.reminders) continue;

      const link = `${process.env.NEXT_PUBLIC_APP_URL || "https://visroslot.com"}/book/manage/${a.management_token || ""}`;

      if (settings.reminder24h && diffHours <= 24.5 && diffHours >= 23.0) {
        const res = await sendSmsWithIdempotency({
          businessId: a.business_id,
          appointmentId: doc.id,
          recipientPhone: a.customer_phone,
          recipientRole: "customer",
          eventType: "REMINDER_24H",
          message: `Reminder: ${a.customer_name}, your ${a.service_name} appointment at ${bData.name || "VISROSLOT"} is tomorrow (${a.appointment_date}) at ${a.start_time}. Manage: ${link}`,
          idempotencyKey: `reminder_24h_${doc.id}`,
        });
        if (res.ok && !res.skipped) sent24h++;
      }

      if (settings.reminder1h && diffHours <= 1.25 && diffHours >= 0.5) {
        const res = await sendSmsWithIdempotency({
          businessId: a.business_id,
          appointmentId: doc.id,
          recipientPhone: a.customer_phone,
          recipientRole: "customer",
          eventType: "REMINDER_1H",
          message: `Reminder: ${a.customer_name}, your ${a.service_name} appointment at ${bData.name || "VISROSLOT"} is in 1 hour (${a.start_time}). Manage: ${link}`,
          idempotencyKey: `reminder_1h_${doc.id}`,
        });
        if (res.ok && !res.skipped) sent1h++;
      }
    }

    return NextResponse.json({ success: true, sent24h, sent1h });
  } catch (err: any) {
    return NextResponse.json({ error: "REMINDER_CRON_FAILED", message: err?.message }, { status: 500 });
  }
}
