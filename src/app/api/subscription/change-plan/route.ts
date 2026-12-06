import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusiness } from "@/lib/auth/serverAuth";
import {
  getRazorpayPlanId,
  fetchRazorpaySubscription,
  updateRazorpaySubscriptionPlan,
} from "@/lib/subscription/razorpayServer";
import {
  getSubscriptionSettings,
  resolveDynamicPlanPricing,
} from "@/lib/subscription/autopayLifecycle";
import { sendLifecycleNotificationEmail } from "@/lib/email/sender";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { businessId, targetPlan, targetCycle = "monthly", action } = body;

    if (!businessId) {
      return NextResponse.json({ error: "businessId is required." }, { status: 400 });
    }

    const { db, isConfigured } = getFirebaseAdmin();
    if (!db || !isConfigured) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const auth = await resolveAuthorizedBusiness(req, db, { businessId });
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error || "Forbidden: Business authorization failed." },
        { status: auth.status || 403 }
      );
    }

    const busSnap = await db.collection("businesses").doc(businessId).get();
    if (!busSnap.exists) {
      return NextResponse.json({ error: "Business not found." }, { status: 404 });
    }

    const busData = busSnap.data() || {};
    const settings = await getSubscriptionSettings(db);

    // Find active or trialing subscription for this business
    const subSnap = await db
      .collection("subscriptions")
      .where("business_id", "==", businessId)
      .get();

    const activeSubs = subSnap.docs
      .map((d: any) => ({ id: d.id, ref: d.ref, ...(d.data() as any) }))
      .filter((s: any) => {
        const st = String(s.subscriptionStatus || s.status || "").toUpperCase();
        return ["ACTIVE", "TRIALING", "PAST_DUE", "AUTHENTICATED"].includes(st);
      })
      .sort((a: any, b: any) => String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || "")));

    const currentSub = activeSubs[0] || null;
    const rzpSubId: string | null = currentSub?.razorpay_subscription_id || busData.razorpay_subscription_id || null;

    // 1. Update Payment Details / Mandate link
    if (action === "update_payment") {
      if (!rzpSubId) {
        return NextResponse.json({
          success: true,
          requiresFreshMandateAuthorization: true,
          trialEligible: false,
          mode: "EXISTING_MONTHLY_AUTOPAY",
          message: "No active Razorpay AutoPay subscription found. Complete monthly AutoPay authorization without a trial.",
        });
      }

      const rzpLive = await fetchRazorpaySubscription(rzpSubId).catch(() => null);
      const hostedShortUrl = rzpLive?.short_url || currentSub?.short_url || null;
      return NextResponse.json({
        success: true,
        subscriptionId: rzpSubId,
        shortUrl: hostedShortUrl,
        mandateStatus: currentSub?.mandateStatus || busData.mandateStatus || "AUTHORIZED",
        requiresFreshMandateAuthorization: !hostedShortUrl,
        trialEligible: false,
      });
    }

    // 2. Upgrade or Downgrade Plan (Strictly NO free trial reset / NO new trial!)
    if (!targetPlan) {
      return NextResponse.json({ error: "targetPlan is required." }, { status: 400 });
    }

    const currentPricing = resolveDynamicPlanPricing(
      currentSub?.plan_id || busData.plan || "professional",
      currentSub?.billing_cycle || settings.defaultBillingCycle,
      settings
    );
    const nextPricing = resolveDynamicPlanPricing(targetPlan, targetCycle, settings);

    if (
      currentPricing.planId === nextPricing.planId &&
      currentPricing.cycle === nextPricing.cycle
    ) {
      return NextResponse.json(
        { error: `You are already subscribed to ${nextPricing.displayName} (${nextPricing.cycle}).` },
        { status: 400 }
      );
    }

    const isUpgrade = nextPricing.amountInRupees > currentPricing.amountInRupees;
    const changeType = isUpgrade ? "UPGRADE" : "DOWNGRADE";
    const scheduleAt: "now" | "cycle_end" = isUpgrade ? "now" : "cycle_end";

    const nextRzpPlanId = getRazorpayPlanId(nextPricing.planId, nextPricing.cycle);
    let updatedLive: any = null;
    let requiresFreshMandateAuthorization = false;

    if (rzpSubId && nextRzpPlanId) {
      try {
        updatedLive = await updateRazorpaySubscriptionPlan(rzpSubId, {
          planId: nextRzpPlanId,
          scheduleChangeAt: scheduleAt,
        });
      } catch (rzpErr: any) {
        const msg = String(rzpErr?.message || "").toLowerCase();
        // Razorpay UPI AutoPay mandates cannot increase cap dynamically in some PSP modes
        if (isUpgrade || msg.includes("upi") || msg.includes("mandate") || msg.includes("update")) {
          requiresFreshMandateAuthorization = true;
        } else {
          return NextResponse.json(
            { error: `Razorpay rejected plan change: ${rzpErr?.message || "Unknown error"}` },
            { status: 502 }
          );
        }
      }
    }

    if (requiresFreshMandateAuthorization) {
      return NextResponse.json({
        success: true,
        requiresFreshMandateAuthorization: true,
        changeType,
        trialEligible: false,
        targetPlan: nextPricing.planId,
        targetCycle: nextPricing.cycle,
        recurringAmountRupees: nextPricing.amountInRupees,
        message:
          "Razorpay requires a fresh AutoPay authorization for this plan change. Existing customers continue cleanly without restarting a free trial.",
      });
    }

    const nowIso = new Date().toISOString();
    const pendingDowngradeOnly = changeType === "DOWNGRADE" && scheduleAt === "cycle_end";

    if (currentSub?.ref) {
      await currentSub.ref.set(
        pendingDowngradeOnly
          ? {
              scheduled_plan_id: nextPricing.planId,
              scheduled_plan_name: nextPricing.displayName,
              scheduled_billing_cycle: nextPricing.cycle,
              scheduled_recurring_amount_rupees: nextPricing.amountInRupees,
              plan_change_type: "DOWNGRADE_SCHEDULED",
              updated_at: nowIso,
            }
          : {
              plan: nextPricing.planId,
              plan_id: nextPricing.planId,
              plan_name: nextPricing.displayName,
              amount: nextPricing.amountInRupees,
              billing_period: nextPricing.cycle,
              billing_cycle: nextPricing.cycle,
              recurring_amount_rupees: nextPricing.amountInRupees,
              is_unlimited: nextPricing.planId === "business",
              status: "active",
              subscriptionStatus: "ACTIVE",
              plan_change_type: "UPGRADE_APPLIED",
              updated_at: nowIso,
            },
        { merge: true }
      );
    }

    await db.collection("businesses").doc(businessId).set(
      pendingDowngradeOnly
        ? {
            scheduled_plan: nextPricing.planId,
            scheduled_plan_amount: nextPricing.amountInRupees,
            updated_at: nowIso,
            updatedAt: nowIso,
          }
        : {
            plan: nextPricing.planId,
            subscription_status: "active",
            subscriptionStatus: "ACTIVE",
            publicBookingStatus: "ACTIVE",
            publicBookingPauseReason: null,
            payment_verified: true,
            paymentVerified: true,
            sharing_link_unlocked: true,
            sharingLinkUnlocked: true,
            auto_debit_amount: nextPricing.amountInRupees,
            is_unlimited: nextPricing.planId === "business",
            booking_quota_reached: false,
            updated_at: nowIso,
            updatedAt: nowIso,
          },
      { merge: true }
    );

    if (!pendingDowngradeOnly) {
      await db.collection("users").doc(auth.user.uid).set(
        {
          plan: nextPricing.planId,
          is_unlimited: nextPricing.planId === "business",
          subscription_status: "ACTIVE",
          subscriptionStatus: "ACTIVE",
          payment_verified: true,
          paymentVerified: true,
          updatedAt: nowIso,
        },
        { merge: true }
      ).catch(() => {});
    }

    // Record plan change audit log cleanly
    const effectiveDateIso = pendingDowngradeOnly
      ? currentSub?.nextRenewalAt || busData.paid_through_date || nowIso
      : nowIso;
    await db
      .collection("plan_changes")
      .doc(`pc_${businessId}_${Date.now()}`)
      .set({
        business_id: businessId,
        user_id: auth.user.uid,
        subscription_id: rzpSubId || null,
        previous_plan: currentPricing.planId,
        previous_plan_name: currentPricing.displayName,
        new_plan: nextPricing.planId,
        new_plan_name: nextPricing.displayName,
        previous_amount_rupees: currentPricing.amountInRupees,
        new_amount_rupees: nextPricing.amountInRupees,
        billing_cycle: nextPricing.cycle,
        change_type: changeType,
        applied_immediately: !pendingDowngradeOnly,
        effective_date: effectiveDateIso,
        created_at: nowIso,
      })
      .catch(() => {});

    const targetEmail = busData.owner_email || auth.user.email || null;
    if (targetEmail) {
      sendLifecycleNotificationEmail({
        eventType: isUpgrade ? "PLAN_UPGRADED" : "PLAN_DOWNGRADED",
        customerEmail: targetEmail,
        customerName: busData.name || "VISRO Customer",
        businessName: busData.name || "VISRO Business",
        planName: nextPricing.displayName,
        billingCycle: nextPricing.cycle,
        amountRupees: nextPricing.amountInRupees,
        nextBillingDate: currentSub?.nextRenewalAt || busData.paid_through_date || undefined,
        subscriptionId: rzpSubId || undefined,
        customerUid: auth.user.uid || undefined,
        dedupKey: `plan_change_${businessId}_${nextPricing.planId}_${Date.now()}`,
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      changeType,
      appliedImmediately: !pendingDowngradeOnly,
      scheduledAtCycleEnd: pendingDowngradeOnly,
      trialEligible: false,
      currentPlan: pendingDowngradeOnly ? currentPricing.planId : nextPricing.planId,
      targetPlan: nextPricing.planId,
      targetPlanName: nextPricing.displayName,
      targetCycle: nextPricing.cycle,
      recurringAmountRupees: nextPricing.amountInRupees,
      razorpayStatus: updatedLive?.status || null,
      message: pendingDowngradeOnly
        ? `Downgrade to ${nextPricing.displayName} (₹${nextPricing.amountInRupees}/${nextPricing.cycle}) scheduled for your next billing cycle.`
        : `Upgraded to ${nextPricing.displayName} (₹${nextPricing.amountInRupees}/${nextPricing.cycle}) immediately.`,
    });
  } catch (err: any) {
    console.error("[Change Plan API Error]:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to process subscription plan change" },
      { status: 500 }
    );
  }
}
