import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { verifySuperAdminSession } from "@/lib/auth/superAdmin";
import {
  getSubscriptionSettings,
  syncVerificationAndRefundRecords,
  recordVerificationRefundOutcome,
} from "@/lib/subscription/autopayLifecycle";
import { fetchRazorpayRefund } from "@/lib/subscription/razorpayServer";
import { sendLifecycleNotificationEmail } from "@/lib/email/sender";

async function authorizeLifecycleCaller(req: NextRequest) {
  const cronSecret = process.env.VISRO_CRON_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET || "";
  const reqSecret = req.headers.get("x-cron-secret") || "";
  if (cronSecret && reqSecret && reqSecret === cronSecret) {
    return true;
  }
  const adminCheck = await verifySuperAdminSession(req);
  return adminCheck.isAuthorized;
}

/**
 * Automated Subscription Lifecycle Tick:
 * 1. Sends Day 3 / Day 5 / Day 7 Final Trial Reminders strictly for eligible active TRIALING customers.
 * 2. Enforces Grace Period expiration cleanly (pauses expired PAST_DUE workspaces without losing data).
 * 3. Reconciles pending/processing ₹2 refunds with Razorpay Refunds API.
 */
export async function POST(req: NextRequest) {
  const authorized = await authorizeLifecycleCaller(req);
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized lifecycle tick request" }, { status: 403 });
  }

  try {
    const { db, isConfigured } = getFirebaseAdmin();
    if (!db || !isConfigured) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const now = new Date();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const settings = await getSubscriptionSettings(db);

    const results = {
      remindersSent: { day3: 0, day5: 0, day7Final: 0 },
      gracePeriodsPaused: 0,
      refundsReconciled: 0,
    };

    // 1. Scan TRIALING & PAST_DUE subscriptions
    const subsSnap = await db.collection("subscriptions").get();
    for (const subDoc of subsSnap.docs) {
      const sub = subDoc.data() as any;
      const st = String(sub.subscriptionStatus || sub.status || "").toUpperCase();
      const cs = String(sub.cancellationStatus || sub.cancellation_status || "").toUpperCase();

      if (st === "TRIALING" && cs !== "CANCELLED" && !sub.cancel_at_cycle_end) {
        const startStr = sub.trial_start_at || sub.trial_started_at || sub.created_at;
        const endStr = sub.trial_ends_at || sub.nextRenewalAt;
        if (startStr && endStr) {
          const startMs = new Date(startStr).getTime();
          const endMs = new Date(endStr).getTime();
          const daysElapsed = Math.floor((nowMs - startMs) / 86400000);
          const hoursLeft = (endMs - nowMs) / 3600000;

          let targetEvent: "TRIAL_REMINDER_3DAY" | "TRIAL_REMINDER_5DAY" | "TRIAL_REMINDER_FINAL" | null = null;
          if (hoursLeft > 0 && hoursLeft <= 36) {
            targetEvent = "TRIAL_REMINDER_FINAL";
          } else if (daysElapsed >= 4 && daysElapsed < 6) {
            targetEvent = "TRIAL_REMINDER_5DAY";
          } else if (daysElapsed >= 2 && daysElapsed < 4) {
            targetEvent = "TRIAL_REMINDER_3DAY";
          }

          if (targetEvent) {
            let email = sub.customer_email || null;
            if (!email && sub.business_id) {
              const bDoc = await db.collection("businesses").doc(sub.business_id).get().catch(() => null);
              email = bDoc?.data()?.owner_email || null;
            }
            if (!email && sub.user_id) {
              const uDoc = await db.collection("users").doc(sub.user_id).get().catch(() => null);
              email = uDoc?.data()?.email || null;
            }

            if (email) {
              const mailRes = await sendLifecycleNotificationEmail({
                eventType: targetEvent,
                customerEmail: email,
                planName: sub.plan_name || sub.plan_id || "VISRO Plan",
                amountRupees: Number(sub.recurring_amount_rupees) || settings.starterMonthlyRupees,
                nextBillingDate: endStr,
                subscriptionId: sub.razorpay_subscription_id || subDoc.id,
                customerUid: sub.user_id || undefined,
                dedupKey: `${targetEvent}_${subDoc.id}`,
              }).catch(() => ({ success: false }));
              if (mailRes?.success) {
                if (targetEvent === "TRIAL_REMINDER_3DAY") results.remindersSent.day3++;
                if (targetEvent === "TRIAL_REMINDER_5DAY") results.remindersSent.day5++;
                if (targetEvent === "TRIAL_REMINDER_FINAL") results.remindersSent.day7Final++;
              }
            }
          }
        }
      }

      // 2. Enforce expired grace period for PAST_DUE subscriptions
      if (st === "PAST_DUE" && sub.gracePeriodEndsAt && String(sub.gracePeriodEndsAt) <= nowIso) {
        await subDoc.ref.set(
          {
            status: "payment_failed",
            subscriptionStatus: "PAYMENT_FAILED",
            updated_at: nowIso,
          },
          { merge: true }
        );
        if (sub.business_id) {
          await db.collection("businesses").doc(sub.business_id).set(
            {
              publicBookingStatus: "PAUSED",
              publicBookingPauseReason: "GRACE_PERIOD_EXPIRED",
              subscription_status: "payment_failed",
              subscriptionStatus: "PAYMENT_FAILED",
              updated_at: nowIso,
              updatedAt: nowIso,
            },
            { merge: true }
          );
        }
        results.gracePeriodsPaused++;
      }
    }

    // 3. Reconcile pending ₹2 verification refunds with Razorpay
    const refundsSnap = await db.collection("refunds").get().catch(() => null);
    if (refundsSnap) {
      for (const rDoc of refundsSnap.docs) {
        const r = rDoc.data() as any;
        if (
          r.refund_id &&
          ["REFUND_INITIATED", "REFUND_PROCESSING"].includes(String(r.refund_status_code || ""))
        ) {
          try {
            const liveRefund = await fetchRazorpayRefund(r.refund_id);
            if (liveRefund?.status && String(liveRefund.status).toLowerCase() !== String(r.razorpay_refund_status || "").toLowerCase()) {
              const norm = await syncVerificationAndRefundRecords({
                db,
                paymentId: r.original_payment_id || "",
                orderId: r.order_id || null,
                userId: r.user_id || null,
                businessId: r.business_id || null,
                paymentVerified: true,
                refundId: r.refund_id,
                refundStatusRaw: liveRefund.status,
              });
              await recordVerificationRefundOutcome({
                db,
                paymentId: r.original_payment_id || r.id,
                businessId: r.business_id || "",
                userId: r.user_id || "",
                refundResult: liveRefund,
              }).catch(() => {});
              results.refundsReconciled++;
              if (r.user_id && (norm.code === "REFUND_COMPLETED" || norm.code === "REFUND_FAILED")) {
                const uDoc = await db.collection("users").doc(r.user_id).get().catch(() => null);
                const email = uDoc?.data()?.email;
                if (email) {
                  await sendLifecycleNotificationEmail({
                    eventType: norm.code === "REFUND_COMPLETED" ? "REFUND_PROCESSED" : "REFUND_FAILED",
                    customerEmail: email,
                    amountRupees: 2,
                    paymentId: r.original_payment_id || undefined,
                    refundId: r.refund_id,
                    customerUid: r.user_id,
                    dedupKey: `reconcile_${r.refund_id}_${norm.code}`,
                  }).catch(() => {});
                }
              }
            }
          } catch {
            // Non-blocking reconcile skip
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      executedAt: nowIso,
      ...results,
    });
  } catch (err: any) {
    console.error("[Lifecycle Tick Error]:", err);
    return NextResponse.json(
      { error: err?.message || "Lifecycle tick failed" },
      { status: 500 }
    );
  }
}
