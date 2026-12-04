import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import {
  refundRazorpayPayment,
  sweepPendingTrialTokenRefunds,
  callRazorpayApi,
} from "@/lib/subscription/razorpayServer";
import { verifySuperAdminSession } from "@/lib/auth/superAdmin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import {
  normalizeRefundStatus,
  recordVerificationRefundOutcome,
  VERIFICATION_TOKEN_PAISE,
} from "@/lib/subscription/autopayLifecycle";

/**
 * VISROSLOT AutoPay Mandate ₹2 Verification Token Refund & Reconciliation API
 * Handles automatic reversal of the temporary ₹2 verification payment
 * and reconciles/retries pending or failed refunds safely with full idempotency.
 */
export async function POST(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    const adminCheck = await verifySuperAdminSession(req);
    const authUser = adminCheck.isAuthorized ? null : await resolveAuthenticatedUser(req, db);

    const body = await req.json().catch(() => ({}));
    const {
      paymentId,
      orderId,
      subscriptionId,
      businessId,
      userId,
      sweepAll = false,
      reconcilePending = false,
    } = body;

    if ((sweepAll || reconcilePending) && !adminCheck.isAuthorized) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }
    if (!adminCheck.isAuthorized) {
      if (!authUser) {
        return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
      }
      if (userId && userId !== authUser.uid && !authUser.isPlatformOwner) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      if (businessId && db) {
        const bDoc = await db.collection("businesses").doc(businessId).get();
        if (bDoc.exists) {
          const bData = bDoc.data() || {};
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
    }

    // Option 1: Reconcile all pending / initiated / retryable failed ₹2 refunds from Firestore
    if (reconcilePending && db) {
      const snap = await db
        .collection("refund_transactions")
        .where("refund_status_code", "in", [
          "REFUND_INITIATED",
          "REFUND_PROCESSING",
          "REFUND_FAILED",
        ])
        .limit(25)
        .get();

      const reconciled: any[] = [];
      for (const doc of snap.docs) {
        const tx = doc.data();
        const payId = tx.payment_id;
        if (!payId || !String(payId).startsWith("pay_")) continue;

        try {
          if (tx.refund_id && String(tx.refund_id).startsWith("rfnd_")) {
            const liveRefund = await callRazorpayApi(`/refunds/${tx.refund_id}`);
            const outcome = await recordVerificationRefundOutcome({
              db,
              paymentId: payId,
              businessId: tx.business_id,
              userId: tx.user_id,
              subscriptionId: tx.subscription_id,
              refundResult: liveRefund,
            });
            reconciled.push({ paymentId: payId, ...outcome });
          } else if (Number(tx.retry_count || 0) < 3) {
            const retried = await refundRazorpayPayment({
              paymentId: payId,
              amountInPaise: VERIFICATION_TOKEN_PAISE,
              autopayVerificationOnly: true,
              notes: {
                reason: "VISROSLOT AutoPay ₹2 Token Retry Reconciliation",
                businessId: tx.business_id || "",
              },
            });
            const outcome = await recordVerificationRefundOutcome({
              db,
              paymentId: payId,
              businessId: tx.business_id,
              userId: tx.user_id,
              subscriptionId: tx.subscription_id,
              refundResult: retried,
              errorMessage: retried ? null : "Retry attempt did not return a Razorpay refund object.",
            });
            reconciled.push({ paymentId: payId, retried: true, ...outcome });
          }
        } catch (recErr: any) {
          reconciled.push({ paymentId: payId, error: recErr.message });
        }
      }

      return NextResponse.json({
        success: true,
        action: "RECONCILE_PENDING_REFUNDS",
        count: reconciled.length,
        reconciled,
      });
    }

    // Option 2: Sweep all pending unrefunded ₹2 trial verification tokens from Razorpay
    if (sweepAll) {
      const sweepResults = await sweepPendingTrialTokenRefunds();
      return NextResponse.json({
        success: true,
        action: "SWEEP_TRIAL_REFUNDS",
        refundedCount: sweepResults.length,
        results: sweepResults,
        message: `Successfully processed ${sweepResults.length} pending ₹2 verification refunds.`,
      });
    }

    // Option 3: Refund a specific payment, order, or business verification
    let targetPaymentId = paymentId;

    if (!targetPaymentId && businessId && db) {
      const autoDoc = await db
        .collection("autopay_verifications")
        .doc(`autopay_${businessId}`)
        .get();
      if (autoDoc.exists) {
        const autoData = autoDoc.data();
        targetPaymentId =
          autoData?.verification_payment_ref || autoData?.authorization_ref;
      }
    }

    targetPaymentId = targetPaymentId || orderId || subscriptionId;

    if (!targetPaymentId) {
      return NextResponse.json(
        {
          error:
            "Missing required reference (paymentId, orderId, subscriptionId, or businessId) for refund.",
        },
        { status: 400 }
      );
    }

    // Idempotency guard: avoid duplicate refund initiation
    if (db && String(targetPaymentId).startsWith("pay_")) {
      const existingTx = await db
        .collection("refund_transactions")
        .doc(`rf_tx_${targetPaymentId}`)
        .get();
      if (existingTx.exists) {
        const d = existingTx.data() || {};
        if (
          d.refund_id &&
          (d.refund_status_code === "REFUND_COMPLETED" ||
            d.refund_status_code === "REFUND_PROCESSING" ||
            d.refund_status_code === "REFUND_INITIATED")
        ) {
          return NextResponse.json({
            success: true,
            idempotentReplay: true,
            refundId: d.refund_id,
            refundStatus: d.refund_status_code,
            refundStatusLabel: d.refund_status_label || normalizeRefundStatus(d.refund_status_code).label,
            paymentId: targetPaymentId,
            amount: "₹2.00",
          });
        }
      }
    }

    // Security check: Strictly allow ONLY exact ₹2 AutoPay verification payments (never paid plans)
    if (String(targetPaymentId).startsWith("pay_")) {
      try {
        const pDetails = await callRazorpayApi(`/payments/${targetPaymentId}`);
        const isAutoPayToken =
          pDetails &&
          Number(pDetails.amount) === VERIFICATION_TOKEN_PAISE &&
          pDetails.notes?.record_type !== "SUBSCRIPTION_PAYMENT" &&
          pDetails.notes?.isTrial !== "false" &&
          pDetails.notes?.isOldUser !== "true" &&
          (Boolean(subscriptionId) ||
            Boolean(pDetails.subscription_id) ||
            Boolean(pDetails.invoice_id) ||
            Boolean(pDetails.notes?.subscriptionId) ||
            pDetails.notes?.isTrial === "true" ||
            pDetails.notes?.autoRefundToken === "true");
        if (!isAutoPayToken) {
          return NextResponse.json(
            {
              error:
                "SECURITY_VIOLATION: Only new-user ₹2 AutoPay verification tokens qualify for instant AutoPay refund—never commercial plan prices or existing users.",
            },
            { status: 403 }
          );
        }
      } catch (checkErr: any) {
        console.warn("Payment amount check warning:", checkErr.message);
      }
    }

    const refundRes = await refundRazorpayPayment({
      paymentId: targetPaymentId,
      amountInPaise: VERIFICATION_TOKEN_PAISE,
      autopayVerificationOnly: true,
      verifiedSubscriptionId: subscriptionId || undefined,
      notes: {
        reason:
          "VISROSLOT AutoPay Mandate Verification Instant Token Refund",
        businessId: businessId || "",
      },
    });

    const outcome = await recordVerificationRefundOutcome({
      db,
      paymentId: targetPaymentId,
      businessId: businessId || null,
      userId: userId || null,
      subscriptionId: subscriptionId || null,
      refundResult: refundRes,
      errorMessage: refundRes
        ? null
        : "Unable to initiate Razorpay ₹2 refund. Payment may not be captured yet.",
    });

    if (!refundRes) {
      return NextResponse.json(
        {
          success: false,
          refundStatus: outcome.code,
          refundStatusLabel: outcome.label,
          error:
            "Unable to initiate Razorpay refund. Payment may not be captured yet or invalid payment reference.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `₹2 verification ${outcome.label.toLowerCase()} back to original payment source.`,
      refundId: outcome.refundId,
      refundStatus: outcome.code,
      refundStatusLabel: outcome.label,
      paymentId: targetPaymentId,
      amount: "₹2.00",
      speed: refundRes.speed_processed || refundRes.speed_requested || "normal",
    });
  } catch (err: any) {
    console.error("Token refund endpoint error:", err);
    return NextResponse.json(
      {
        error: "Failed to process AutoPay verification token refund",
        details: err.message,
      },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    const adminCheck = await verifySuperAdminSession(req);
    const authUser = adminCheck.isAuthorized ? null : await resolveAuthenticatedUser(req, db);

    const { searchParams } = new URL(req.url);
    const businessId = searchParams.get("businessId");
    const paymentId = searchParams.get("paymentId");

    if (paymentId && !adminCheck.isAuthorized) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }
    if (!adminCheck.isAuthorized && !authUser) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }
    if (businessId && db && !adminCheck.isAuthorized && authUser) {
      const bDoc = await db.collection("businesses").doc(businessId).get();
      if (bDoc.exists) {
        const bData = bDoc.data() || {};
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

    if (businessId && db) {
      const autoDoc = await db.collection("autopay_verifications").doc(`autopay_${businessId}`).get();
      if (autoDoc.exists) {
        return NextResponse.json({
          success: true,
          autopayVerification: autoDoc.data(),
        });
      }
    }

    if (paymentId) {
      const pDetails = await callRazorpayApi(`/payments/${paymentId}`);
      return NextResponse.json({
        success: true,
        payment: {
          id: pDetails.id,
          status: pDetails.status,
          amount: pDetails.amount / 100,
          amountRefunded: (pDetails.amount_refunded || 0) / 100,
          refundStatus: pDetails.refund_status,
          method: pDetails.method,
          bank: pDetails.bank || null,
          vpa: pDetails.vpa || null,
        },
      });
    }

    return NextResponse.json({
      success: true,
      service: "VISROSLOT AutoPay Mandate ₹2 Verification Token Refund Service",
      status: "OPERATIONAL",
      policy: "Nominal ₹2 temporary verification deduction is automatically and immediately refunded back to the originating bank account or UPI source.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to query refund status", details: err.message },
      { status: 500 }
    );
  }
}
