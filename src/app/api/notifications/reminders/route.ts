import { NextRequest, NextResponse } from "next/server";
import { logNotificationDeliveryStatus } from "@/lib/notifications/deliveryLogger";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusiness } from "@/lib/auth/serverAuth";
import { checkBusinessPremiumAccess } from "@/lib/subscription/planEntitlements";
import {
  sendAppointmentNotification,
  sendReviewInvitation,
} from "@/lib/notifications/appointmentNotifications";

export const dynamic = "force-dynamic";

async function loadReminderEligibleAppointments(db: any, businessId: string) {
  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];
  const twoDaysLater = new Date(now.getTime() + 2 * 86400_000).toISOString().split("T")[0];
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400_000).toISOString().split("T")[0];

  const apptsSnap = await db
    .collection("appointments")
    .where("business_id", "==", businessId)
    .get();

  const docs = apptsSnap.docs.map((d: any) => ({ id: d.id, ref: d.ref, ...(d.data() as any) }));

  const upcomingEligible = docs.filter((a: any) => {
    const st = String(a.status || "").toUpperCase();
    const dStr = String(a.appointment_date || "");
    return (
      st === "CONFIRMED" &&
      !a.reminder_sent_at &&
      dStr >= todayStr &&
      dStr <= twoDaysLater &&
      Boolean(String(a.customer_email || "").trim())
    );
  });

  const followUpEligible = docs.filter((a: any) => {
    const st = String(a.status || "").toUpperCase();
    const dStr = String(a.appointment_date || "");
    return (
      st === "COMPLETED" &&
      !a.followup_sent_at &&
      dStr >= thirtyDaysAgo &&
      Boolean(String(a.customer_email || "").trim())
    );
  });

  return { upcomingEligible, followUpEligible };
}

/**
 * GET /api/notifications/reminders
 * Returns upcoming reminder & follow-up readiness (Premium-only).
 */
export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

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
          message:
            prem.reason ||
            "Automated reminders & follow-ups require the Premium plan (₹999/month).",
        },
        { status: 403 }
      );
    }

    const { upcomingEligible, followUpEligible } = await loadReminderEligibleAppointments(
      db,
      auth.businessId
    );

    return NextResponse.json({
      success: true,
      upcomingEligibleCount: upcomingEligible.length,
      followUpEligibleCount: followUpEligible.length,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "REMINDERS_STATUS_ERROR", message: err?.message || "Failed to check reminders." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/notifications/reminders
 * Dispatches verified appointment reminders & post-visit follow-up emails (Premium-only).
 */
export async function POST(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const body = await req.json().catch(() => ({}));
    const auth = await resolveAuthorizedBusiness(req, db, {
      businessId: typeof body.businessId === "string" ? body.businessId : undefined,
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
          message:
            prem.reason ||
            "Automated reminders & follow-ups require the Premium plan (₹999/month).",
        },
        { status: 403 }
      );
    }

    const mode = String(body.mode || "ALL").toUpperCase();
    const { upcomingEligible, followUpEligible } = await loadReminderEligibleAppointments(
      db,
      auth.businessId
    );
    const nowIso = new Date().toISOString();
    const bizName = auth.business?.name || "VISROSLOT Business";

    let remindersSent = 0;
    let followUpsSent = 0;

    if (mode === "REMINDER" || mode === "ALL") {
      for (const a of upcomingEligible.slice(0, 25)) {
        let remStatus: "SENT" | "FAILED" = "SENT";
        let remErr: string | null = null;
        await sendAppointmentNotification("REMINDER", {
          appointmentId: a.id,
          bookingReference: a.booking_reference || a.id,
          businessId: auth.businessId,
          businessName: bizName,
          customerName: a.customer_name || "Valued Client",
          customerEmail: a.customer_email,
          customerPhone: a.customer_phone,
          serviceName: a.service_name || "Appointment",
          servicePrice: Number(a.service_price ?? a.price ?? 0),
          appointmentDate: a.appointment_date,
          startTime: a.start_time,
          endTime: a.end_time,
          staffName: a.staff_name,
          managementToken: a.management_token,
        }).catch(() => {
          remStatus = "FAILED";
          remErr = "DISPATCH_ERROR";
        });
        await logNotificationDeliveryStatus({
          notificationId: `rem_${a.id}`,
          businessId: auth.businessId,
          appointmentId: a.id,
          channel: "email",
          eventType: "REMINDER",
          status: remStatus,
          errorCategory: remErr,
        });
        await a.ref.update({ reminder_sent_at: nowIso, updated_at: nowIso }).catch(() => {});
        remindersSent++;
      }
    }

    if (mode === "FOLLOW_UP" || mode === "ALL") {
      for (const a of followUpEligible.slice(0, 25)) {
        let revStatus: "SENT" | "FAILED" = "SENT";
        let revErr: string | null = null;
        await sendReviewInvitation({
          appointmentId: a.id,
          bookingReference: a.booking_reference || a.id,
          businessId: auth.businessId,
          businessName: bizName,
          customerName: a.customer_name || "Valued Client",
          customerEmail: a.customer_email,
          customerPhone: a.customer_phone,
          serviceName: a.service_name || "Appointment",
          servicePrice: Number(a.service_price ?? a.price ?? 0),
          appointmentDate: a.appointment_date,
          startTime: a.start_time,
          endTime: a.end_time,
          staffName: a.staff_name,
          managementToken: a.management_token,
        }).catch(() => {
          revStatus = "FAILED";
          revErr = "DISPATCH_ERROR";
        });
        await logNotificationDeliveryStatus({
          notificationId: `rev_${a.id}`,
          businessId: auth.businessId,
          appointmentId: a.id,
          channel: "email",
          eventType: "REVIEW_INVITATION",
          status: revStatus,
          errorCategory: revErr,
        });
        await a.ref.update({ followup_sent_at: nowIso, updated_at: nowIso }).catch(() => {});
        followUpsSent++;
      }
    }

    return NextResponse.json({
      success: true,
      remindersSent,
      followUpsSent,
      message: `Dispatched ${remindersSent} appointment reminder(s) and ${followUpsSent} follow-up invitation(s).`,
    });
  } catch (err: any) {
    console.error("[Automated Reminders Error]:", err);
    return NextResponse.json(
      { error: "REMINDERS_FAILED", message: err?.message || "Failed to send reminders." },
      { status: 500 }
    );
  }
}
