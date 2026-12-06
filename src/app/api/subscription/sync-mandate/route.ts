import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import {
  getRazorpayServerConfig,
  fetchRazorpaySubscription,
  callRazorpayApi,
  refundRazorpayPayment,
} from "@/lib/subscription/razorpayServer";
import {
  resolveTrustedPlanPricing,
  verifyPostTrialDeductionAndEnforcePause,
} from "@/lib/subscription/autopayLifecycle";

/**
 * Real-time Mandate Synchronization API
 * Allows authenticated business owners to synchronize their UPI AutoPay mandate
 * or Direct UPI QR status directly against Razorpay's live servers.
 */
export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "sub_sync_mandate",
      req,
      limit: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many sync attempts. Please wait a minute." },
        { status: 429 }
      );
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
    }
    const { businessId, userId, qrCodeId, plan = "professional", cycle = "monthly", isTrial = true } = body;

    if (!businessId && !userId && !qrCodeId) {
      return NextResponse.json(
        { error: "Missing businessId, userId, or qrCodeId parameter" },
        { status: 400 }
      );
    }

    const requestedUid = userId || (businessId?.startsWith("pending_") ? businessId.replace(/^pending_/, "") : null);
    if (requestedUid && requestedUid !== authUser.uid && !authUser.isPlatformOwner) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    if (businessId && !businessId.startsWith("pending_")) {
      const busDoc = await db.collection("businesses").doc(businessId).get();
      if (busDoc.exists) {
        const bData = busDoc.data() || {};
        const ownsBiz =
          authUser.isPlatformOwner ||
          bData.owner_id === authUser.uid ||
          bData.ownerUid === authUser.uid ||
          (authUser.email && bData.owner_email && String(bData.owner_email).toLowerCase().trim() === authUser.email);
        if (!ownsBiz) {
          return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
        }
      }
    }

    const targetUid = authUser.uid;

    // 0A. If a Direct Razorpay QR Code ID is provided, check live QR payments AND bind ownership/amount
    if (qrCodeId && typeof qrCodeId === "string" && qrCodeId.startsWith("qr_")) {
      try {
        const config = getRazorpayServerConfig();
        if (config.keySecret && !config.keySecret.includes("placeholder")) {
          const [qrMeta, qrPayments, existingSubDoc] = await Promise.all([
            callRazorpayApi(`/payments/qr_codes/${qrCodeId}`).catch(() => null),
            callRazorpayApi(`/payments/qr_codes/${qrCodeId}/payments`),
            db.collection("subscriptions").doc(`qr_${qrCodeId}`).get(),
          ]);

          const qrOwnerUid =
            qrMeta?.notes?.userId ||
            (existingSubDoc?.exists ? existingSubDoc.data()?.user_id : null) ||
            null;
          if (
            qrOwnerUid &&
            qrOwnerUid !== targetUid &&
            !authUser.isPlatformOwner
          ) {
            return NextResponse.json(
              { error: "FORBIDDEN: QR code belongs to a different account." },
              { status: 403 }
            );
          }

          const paidItem = Array.isArray(qrPayments?.items)
            ? qrPayments.items.find((p: any) =>
                ["captured", "authorized"].includes(String(p.status || "").toLowerCase())
              )
            : null;

          if (paidItem) {
            const trustedPlan = resolveTrustedPlanPricing(
              qrMeta?.notes?.plan || paidItem?.notes?.plan || plan,
              qrMeta?.notes?.cycle || paidItem?.notes?.cycle || cycle
            );
            const expectedMinPaise = isTrial ? 200 : trustedPlan.amountInRupees * 100;
            if (Number(paidItem.amount || 0) < expectedMinPaise) {
              return NextResponse.json(
                { error: "PAYMENT_AMOUNT_INSUFFICIENT" },
                { status: 400 }
              );
            }

            const itemOwnerUid = paidItem?.notes?.userId || qrOwnerUid;
            const itemEmail = String(paidItem?.email || "").toLowerCase().trim();
            if (
              !authUser.isPlatformOwner &&
              itemOwnerUid !== targetUid &&
              (!authUser.email || itemEmail !== authUser.email)
            ) {
              return NextResponse.json(
                { error: "FORBIDDEN: Payment identity does not match signed-in account." },
                { status: 403 }
              );
            }

            const nowIso = new Date().toISOString();
            const expiresAt = new Date(
              Date.now() + (isTrial ? 7 : trustedPlan.cycle === "yearly" ? 365 : 30) * 86400000
            ).toISOString();

            if (targetUid) {
              await db.collection("users").doc(targetUid).set(
                {
                  plan: trustedPlan.planId,
                  billing_cycle: trustedPlan.cycle,
                  subscription_status: isTrial ? "trialing" : "active",
                  subscriptionStatus: isTrial ? "TRIALING" : "ACTIVE",
                  payment_verified: true,
                  paymentVerified: true,
                  is_unlimited: trustedPlan.planId === "business",
                  is_trial: Boolean(isTrial),
                  trial_used: true,
                  subscription_expires_at: expiresAt,
                  updatedAt: nowIso,
                },
                { merge: true }
              );
            }

            if (targetUid) {
              await db.collection("subscriptions").doc(`qr_${qrCodeId}`).set(
                {
                  user_id: targetUid,
                  business_id: businessId || `pending_${targetUid}`,
                  plan: trustedPlan.planId,
                  billing_cycle: trustedPlan.cycle,
                  payment_id: paidItem.id,
                  qr_code_id: qrCodeId,
                  status: isTrial ? "TRIALING" : "ACTIVE",
                  subscriptionStatus: isTrial ? "TRIALING" : "ACTIVE",
                  mandateStatus: "AUTHORIZED",
                  is_trial: Boolean(isTrial),
                  is_unlimited: trustedPlan.planId === "business",
                  expires_at: expiresAt,
                  created_at: nowIso,
                  updated_at: nowIso,
                },
                { merge: true }
              );
            }

            // Instant ₹2 refund ONLY if AutoPay trial verification token (never on paid plans)
            if (
              isTrial &&
              Number(paidItem.amount) === 200 &&
              paidItem.id &&
              (Boolean(paidItem.subscription_id) ||
                Boolean(paidItem.notes?.subscriptionId) ||
                paidItem.notes?.isTrial === "true")
            ) {
              try {
                await refundRazorpayPayment({
                  paymentId: paidItem.id,
                  amountInPaise: 200,
                  autopayVerificationOnly: true,
                  notes: {
                    reason: "VISROSLOT AutoPay Verification Token Instant Reversal",
                  },
                });
              } catch (refErr: any) {
                console.warn("QR token auto-refund notice:", refErr.message);
              }
            }

            return NextResponse.json({
              success: true,
              verified: true,
              mandateStatus: "AUTHORIZED",
              subscriptionStatus: isTrial ? "trialing" : "active",
              paymentId: paidItem.id,
              source: "razorpay_qr",
            });
          }
        }
      } catch (qrErr: any) {
        console.warn("QR payment check notice:", qrErr.message);
      }
    }

    // 0B. Quick check user profile ONLY when no businessId was passed (avoids skipping business reconciliation)
    if (targetUid && !businessId) {
      try {
        const userDoc = await db.collection("users").doc(targetUid).get();
        if (userDoc.exists) {
          const uData = userDoc.data();
          if (uData?.payment_verified || uData?.paymentVerified) {
            return NextResponse.json({
              success: true,
              mandateStatus: "AUTHORIZED",
              subscriptionStatus: uData?.subscription_status || uData?.subscriptionStatus || "active",
              publicBookingStatus: "ACTIVE",
              paused: false,
              verified: true,
            });
          }
        }
      } catch (uErr) {
        console.warn("User lookup in sync-mandate non-fatal:", uErr);
      }
    }

    // 1. Run unified post-trial deduction check & pause enforcement first when businessId is present
    if (businessId) {
      const checkResult = await verifyPostTrialDeductionAndEnforcePause({
        db,
        businessId,
        syncWithRazorpay: true,
        forceRazorpaySync: true,
      });

      if (checkResult.status !== "NOT_FOUND") {
        return NextResponse.json({
          success: true,
          businessId,
          liveStatus: checkResult.razorpayLiveStatus || checkResult.status.toLowerCase(),
          mandateStatus: checkResult.paused
            ? "REVOKED_OR_UNPAID"
            : checkResult.pauseReason === null && !checkResult.deducted
            ? (checkResult.razorpayLiveStatus === "cancelled" ? "REVOKED_VIA_UPI_APP" : "AUTHORIZED")
            : "AUTHORIZED",
          subscriptionStatus: checkResult.status,
          publicBookingStatus: checkResult.paused ? "PAUSED" : "ACTIVE",
          paused: checkResult.paused,
          deducted: checkResult.deducted,
          pauseReason: checkResult.pauseReason,
          alertAction: checkResult.alertAction,
          dataPreserved: true,
          message: checkResult.paused
            ? "Your 7-day trial ended and AutoPay is off or deduction could not be verified. Your public booking link is paused while all customer data remains preserved. Renew or choose a plan to unpause immediately."
            : checkResult.deducted
            ? "Subscription payment verified with Razorpay. Your plan and booking link are active."
            : checkResult.status === "TRIALING"
            ? "Your 7-day free trial is active and your booking link stays open throughout the trial."
            : `Mandate status synced (${checkResult.status}).`,
        });
      }
    }

    // 2. Fallback: Fetch Subscription from Firestore by businessId or userId
    let subSnap = await db
      .collection("subscriptions")
      .where("business_id", "==", businessId || "")
      .limit(1)
      .get();

    if (subSnap.empty && businessId) {
      subSnap = await db
        .collection("subscriptions")
        .where("businessId", "==", businessId)
        .limit(1)
        .get();
    }

    if (subSnap.empty && targetUid) {
      subSnap = await db
        .collection("subscriptions")
        .where("user_id", "==", targetUid)
        .limit(1)
        .get();
    }

    if (subSnap.empty) {
      return NextResponse.json({
        success: true,
        verified: false,
        mandateStatus: "PENDING",
        subscriptionStatus: "pending",
        message: "Waiting for payment authorization.",
      });
    }

    const subDoc = subSnap.docs[0];
    const subData = subDoc.data();
    const razorpaySubId =
      subData.razorpaySubscriptionId || subData.razorpay_subscription_id;
    const trialEndIso =
      subData.trialEndAt || subData.trial_end_at || subData.trial_ends_at || subData.expires_at;
    const isStillWithin7DayTrial = Boolean(
      (subData.is_trial === true ||
        String(subData.subscriptionStatus || subData.status || "").toUpperCase() === "TRIALING") &&
        trialEndIso &&
        new Date(trialEndIso) > new Date()
    );

    if (!razorpaySubId || !razorpaySubId.startsWith("sub_")) {
      return NextResponse.json({
        success: true,
        mandateStatus: subData.mandateStatus || "NONE",
        subscriptionStatus: subData.subscriptionStatus || subData.status || "active",
        message: "No live Razorpay subscription ID linked.",
      });
    }

    // 2. Fetch live status from Razorpay Subscription API
    const config = getRazorpayServerConfig();
    if (!config.keySecret || config.keySecret.includes("placeholder")) {
      return NextResponse.json({
        success: true,
        mandateStatus: subData.mandateStatus || "AUTHORIZED",
        subscriptionStatus: subData.subscriptionStatus || "active",
        source: "local",
      });
    }

    const liveSub = await fetchRazorpaySubscription(razorpaySubId);
    const liveStatus = String(liveSub?.status || "").toLowerCase();
    const liveTokenId = liveSub?.token_id || subData?.token_id || null;
    const resolvedMethod = String(
      liveSub?.payment_method || liveSub?.notes?.paymentMethod || subData?.payment_method || "upi"
    ).toLowerCase();
    const isUpiMethod = resolvedMethod === "upi";
    const paidThroughIso =
      subData.paidThrough ||
      subData.paid_through_date ||
      subData.expires_at ||
      (liveSub?.current_end ? new Date(liveSub.current_end * 1000).toISOString() : null);
    const hasRemainingPaidPeriod = Boolean(
      !isStillWithin7DayTrial && paidThroughIso && new Date(paidThroughIso) > new Date()
    );
    const hasRemainingAccess = isStillWithin7DayTrial || hasRemainingPaidPeriod;
    const nowIso = new Date().toISOString();

    let mandateStatus = "AUTHORIZED";
    let subscriptionStatus = subData.subscriptionStatus || "active";
    let autoDebitEnabled = true;

    let publicBookingStatus = "ACTIVE";
    let publicBookingPauseReason: string | null = null;

    // Razorpay statuses: created, authenticated, active, pending, halted, cancelled, completed, expired
    if (liveStatus === "cancelled") {
      mandateStatus = isUpiMethod ? "REVOKED_VIA_UPI_APP" : "CANCELLED";
      subscriptionStatus = isStillWithin7DayTrial
        ? "TRIALING"
        : hasRemainingPaidPeriod
        ? "ACTIVE"
        : "CANCELLED";
      autoDebitEnabled = false;
      publicBookingStatus = hasRemainingAccess ? "ACTIVE" : "PAUSED";
      publicBookingPauseReason = hasRemainingAccess
        ? null
        : isUpiMethod
        ? "MANDATE_REVOKED_VIA_UPI_APP"
        : "MANDATE_CANCELLED";
    } else if (liveStatus === "halted") {
      mandateStatus = "HALTED";
      subscriptionStatus = isStillWithin7DayTrial ? "TRIALING" : hasRemainingPaidPeriod ? "ACTIVE" : "HALTED";
      autoDebitEnabled = false;
      publicBookingStatus = hasRemainingAccess ? "ACTIVE" : "PAUSED";
      publicBookingPauseReason = hasRemainingAccess ? null : "RENEWAL_HALTED";
    } else if (liveStatus === "completed" || liveStatus === "expired") {
      mandateStatus = "EXPIRED";
      subscriptionStatus = "EXPIRED";
      autoDebitEnabled = false;
      publicBookingStatus = "PAUSED";
      publicBookingPauseReason = "SUBSCRIPTION_EXPIRED";
    } else if (liveStatus === "active" || liveStatus === "authenticated") {
      mandateStatus = "AUTHORIZED";
      subscriptionStatus = isStillWithin7DayTrial ? "TRIALING" : "ACTIVE";
      autoDebitEnabled = true;
      publicBookingStatus = "ACTIVE";
      publicBookingPauseReason = null;
    }

    // 3. Persist updated status if changed
    await subDoc.ref.update({
      mandateStatus,
      payment_method: resolvedMethod,
      token_id: liveTokenId,
      status: subscriptionStatus.toLowerCase(),
      subscriptionStatus,
      auto_debit_enabled: autoDebitEnabled,
      live_razorpay_status: liveStatus,
      last_synced_at: nowIso,
      updated_at: nowIso,
      updatedAt: nowIso,
    });

    await db.collection("businesses").doc(businessId).update({
      mandateStatus,
      payment_method: resolvedMethod,
      token_id: liveTokenId,
      auto_debit_enabled: autoDebitEnabled,
      subscription_status: subscriptionStatus.toLowerCase(),
      publicBookingStatus,
      publicBookingPauseReason,
      updated_at: nowIso,
      updatedAt: nowIso,
    });

    await db
      .collection("autopay_verifications")
      .doc(`autopay_${businessId}`)
      .set(
        {
          mandate_status: mandateStatus,
          live_razorpay_status: liveStatus,
          auto_debit_enabled: autoDebitEnabled,
          last_synced_at: nowIso,
          updated_at: nowIso,
        },
        { merge: true }
      );

    return NextResponse.json({
      success: true,
      businessId,
      razorpaySubscriptionId: razorpaySubId,
      liveStatus,
      mandateStatus,
      subscriptionStatus,
      publicBookingStatus,
      paused: publicBookingStatus === "PAUSED",
      pauseReason: publicBookingPauseReason,
      autoDebitEnabled,
      verified: publicBookingStatus !== "PAUSED",
      message:
        liveStatus === "cancelled"
          ? "UPI AutoPay mandate has been revoked from your UPI app. No future debits will occur."
          : `Mandate is ${liveStatus.toUpperCase()} on Razorpay.`,
    });
  } catch (err: any) {
    console.error("Mandate sync error:", err);
    return NextResponse.json(
      { error: "Failed to sync mandate with Razorpay", details: err.message },
      { status: 500 }
    );
  }
}
