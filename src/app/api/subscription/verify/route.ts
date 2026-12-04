import { NextRequest, NextResponse } from "next/server";
import { VISRO_PLANS, calculateUpgradePrice } from "@/lib/subscription/quota";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import {
  getRazorpayServerConfig,
  verifyOrderSignature,
  verifySubscriptionSignature,
  callRazorpayApi,
  refundRazorpayPayment,
} from "@/lib/subscription/razorpayServer";
import {
  BILLING_FLOW_VERSION,
  LEGACY_FLOW_VERSION,
  VERIFICATION_TOKEN_PAISE,
  buildConsentStatementText,
  checkTrialEligibility,
  recordTrialClaim,
  recordVerificationRefundOutcome,
  resolveTrustedPlanPricing,
  saveBillingConsent,
  validateRazorpayPaymentAmountAndCurrency,
} from "@/lib/subscription/autopayLifecycle";
import {
  sendPaymentConfirmationEmail,
  sendLifecycleNotificationEmail,
} from "@/lib/email/sender";

/**
 * VISROSLOT Strict Production Subscription Verification & Activation API
 * - Rejects simulated/test payments in production.
 * - Enforces HMAC-SHA256 signature verification & Razorpay payment API cross-check.
 * - Verifies exact ₹2 (200 paise) trial token vs server-computed plan price.
 * - Automatically initiates full ₹2 refund & records real refund status.
 * - Activates 7-day trial cleanly for new eligible users only.
 */
export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "sub_verify",
      req,
      limit: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many verification attempts. Please wait a minute." }, { status: 429 });
    }
    const { db, isConfigured } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json(
        { error: "Authentication required to verify payment session." },
        { status: 401 }
      );
    }

    const body = await req.json();
    const {
      businessId,
      userId: reqUserId,
      plan = "professional",
      cycle = "monthly",
      subscriptionId,
      orderId,
      paymentId,
      signature,
      customerId,
      isSimulated,
      isTrial = false,
      consentAccepted,
      consentText,
    } = body;

    if (reqUserId && reqUserId !== authUser.uid && !authUser.isPlatformOwner) {
      return NextResponse.json(
        { error: "Forbidden: User identity mismatch on payment verification." },
        { status: 403 }
      );
    }

    // 1. Strict Production Security: Reject simulated / fake / test backdoors
    if (
      isSimulated === true ||
      String(paymentId || "").startsWith("pay_sim_") ||
      String(paymentId || "").startsWith("pay_test_") ||
      String(signature || "") === "simulated_test_mode_signature"
    ) {
      return NextResponse.json(
        { error: "Simulated or dummy payments are strictly disabled in production." },
        { status: 400 }
      );
    }

    const activeSubOrOrderId = subscriptionId || orderId;
    if (!activeSubOrOrderId || !paymentId) {
      return NextResponse.json(
        { error: "Missing Razorpay paymentId, subscriptionId, or orderId." },
        { status: 400 }
      );
    }

    const config = getRazorpayServerConfig();
    if (!config.keySecret || config.keySecret.includes("placeholder")) {
      return NextResponse.json(
        { error: "Razorpay server secret is not configured." },
        { status: 503 }
      );
    }

    // 2. Cryptographic HMAC-SHA256 Signature Verification (Fail Closed)
    if (!signature) {
      return NextResponse.json(
        { error: "Missing Razorpay cryptographic payment signature." },
        { status: 400 }
      );
    }

    const sigValid = subscriptionId
      ? verifySubscriptionSignature(paymentId, subscriptionId, signature)
      : verifyOrderSignature(orderId, paymentId, signature);

    if (!sigValid) {
      return NextResponse.json(
        { error: "Invalid payment signature. Cryptographic verification failed." },
        { status: 400 }
      );
    }

    const pricing = resolveTrustedPlanPricing(plan, cycle);
    const targetPlan = pricing.planId;
    const billingPeriod = pricing.cycle;
    const isYearly = billingPeriod === "yearly";
    const planRecurringPrice = pricing.amountInRupees;

    let userId: string | null = authUser.uid;
    let busData: any = null;
    let userData: any = null;

    if (businessId && !businessId.startsWith("pending_")) {
      try {
        if (db && isConfigured) {
          const busDoc = await db.collection("businesses").doc(businessId).get();
          if (busDoc.exists) {
            busData = busDoc.data() || {};
            const ownsBiz =
              authUser.isPlatformOwner ||
              busData.owner_id === authUser.uid ||
              busData.ownerUid === authUser.uid ||
              (authUser.email && busData.owner_email && String(busData.owner_email).toLowerCase().trim() === authUser.email);
            if (!ownsBiz) {
              return NextResponse.json(
                { error: "Forbidden: You do not own this business account." },
                { status: 403 }
              );
            }
          }
        }
      } catch (busFetchErr: any) {
        console.warn("Could not fetch business during verify:", busFetchErr.message);
      }
    }

    if (db && isConfigured && userId) {
      try {
        const uSnap = await db.collection("users").doc(userId).get();
        if (uSnap.exists) userData = uSnap.data() || null;
      } catch {}
    }

    // 3. Idempotency Check: Replay existing verified subscription instead of duplicating records
    if (db && isConfigured) {
      try {
        const existingPaymentQuery = await db
          .collection("payments")
          .where("payment_id", "==", paymentId)
          .where("status", "==", "CAPTURED")
          .limit(1)
          .get();

        const existingAutoSnap = businessId
          ? await db.collection("autopay_verifications").doc(`autopay_${businessId}`).get()
          : null;

        if (
          !existingPaymentQuery.empty ||
          (existingAutoSnap?.exists &&
            existingAutoSnap.data()?.verification_payment_ref === paymentId)
        ) {
          const existingSub = businessId
            ? await db
                .collection("subscriptions")
                .where("business_id", "==", businessId)
                .limit(1)
                .get()
            : null;

          return NextResponse.json({
            success: true,
            message: "Subscription already verified and active (idempotent replay).",
            isDuplicate: true,
            refundStatusCode: existingAutoSnap?.data()?.refund_status || null,
            refundStatusLabel: existingAutoSnap?.data()?.refund_status_label || null,
            refundId: existingAutoSnap?.data()?.automatic_refund_ref || null,
            subscription:
              existingSub && !existingSub.empty ? existingSub.docs[0].data() : null,
          });
        }
      } catch (e) {}
    }

    // 4. Server-side Trial Eligibility Guard (protect existing customers & block trial bypass)
    let effectiveTrial = Boolean(isTrial);
    if (effectiveTrial && db && isConfigured) {
      const eligibility = await checkTrialEligibility({
        db,
        userId,
        businessId: businessId || null,
        email: busData?.owner_email || userData?.email || null,
        phone: busData?.phone || userData?.phone || null,
      });
      if (!eligibility.eligible) {
        // Check if this exact subscriptionId was just created in pending checkout for them
        const draftDoc = subscriptionId
          ? await db.collection("subscriptions").doc(subscriptionId).get()
          : null;
        if (!draftDoc?.exists || draftDoc.data()?.is_trial !== true) {
          effectiveTrial = false;
        }
      }
    }

    // 5. Server-Calculated Amount & Upgrade Pricing
    let isUpgrade = false;
    let creditApplied = 0;
    let amountInRupees = effectiveTrial ? 0 : planRecurringPrice;

    if (!effectiveTrial && targetPlan === "business" && db && isConfigured && businessId) {
      try {
        const currentSubSnap = await db
          .collection("subscriptions")
          .where("business_id", "==", businessId)
          .where("status", "in", ["active", "ACTIVE"])
          .limit(1)
          .get();

        if (!currentSubSnap.empty) {
          const curData = currentSubSnap.docs[0].data();
          const prevPlan = curData.plan || curData.plan_id || "professional";
          const curCycle = curData.billing_period || curData.billing_cycle || "monthly";
          const upgradeCalc = calculateUpgradePrice(prevPlan, "business", billingPeriod, curCycle);
          if (upgradeCalc.isUpgrade) {
            isUpgrade = true;
            creditApplied = upgradeCalc.creditApplied;
            amountInRupees = upgradeCalc.finalAmountToPay;
          }
        }
      } catch {}
    }

    // 6. Authoritative Razorpay Payment API Check (Amount + INR Currency + Status)
    let verifiedRzpPayment: any = null;
    const expectedPaise = effectiveTrial
      ? VERIFICATION_TOKEN_PAISE
      : Math.round(amountInRupees * 100);

    try {
      verifiedRzpPayment = await callRazorpayApi(`/payments/${paymentId}`);
      const check = validateRazorpayPaymentAmountAndCurrency(verifiedRzpPayment, expectedPaise);
      if (!check.valid) {
        return NextResponse.json(
          { error: check.reason || "Razorpay payment validation failed." },
          { status: 400 }
        );
      }
    } catch (rzpFetchErr: any) {
      return NextResponse.json(
        {
          error: "Unable to confirm payment directly with Razorpay servers.",
          details: rzpFetchErr.message,
        },
        { status: 502 }
      );
    }

    const now = new Date();
    const paidThroughDate = new Date(now);
    if (effectiveTrial) {
      paidThroughDate.setDate(paidThroughDate.getDate() + 7);
    } else if (isYearly) {
      paidThroughDate.setDate(paidThroughDate.getDate() + 365);
    } else {
      paidThroughDate.setDate(paidThroughDate.getDate() + 30);
    }

    const nowIso = now.toISOString();
    const paidThroughIso = paidThroughDate.toISOString();
    const subStatus = effectiveTrial ? "TRIALING" : "active";
    const flowVersion = effectiveTrial ? BILLING_FLOW_VERSION : LEGACY_FLOW_VERSION;

    // 7. Build Subscription Record
    const subscriptionRecord: any = {
      uid: userId,
      businessId: businessId,
      plan: targetPlan,
      plan_id: targetPlan,
      billingFrequency: billingPeriod,
      razorpayCustomerId: customerId || verifiedRzpPayment?.customer_id || null,
      razorpaySubscriptionId: subscriptionId || activeSubOrOrderId,
      mandateStatus: subscriptionId ? "AUTHORIZED" : "DIRECT_PAYMENT",
      subscriptionStatus: effectiveTrial ? "TRIALING" : "ACTIVE",
      billing_flow_version: flowVersion,
      trialStart: effectiveTrial ? nowIso : null,
      trialEnd: effectiveTrial ? paidThroughIso : null,
      firstPaymentScheduledAt: effectiveTrial ? paidThroughIso : null,
      paidThrough: paidThroughIso,
      nextRenewalAt: paidThroughIso,
      cancellationStatus: "NONE",
      accessEndsAt: paidThroughIso,
      user_id: userId,
      business_id: businessId,
      billing_period: billingPeriod,
      billing_cycle: billingPeriod,
      amount: effectiveTrial ? planRecurringPrice : amountInRupees,
      currency: "INR",
      razorpay_subscription_id: subscriptionId || activeSubOrOrderId,
      razorpay_customer_id: customerId || null,
      order_id: orderId || null,
      payment_id: paymentId,
      status: subStatus,
      start_date: nowIso,
      renewal_date: paidThroughIso,
      paid_through_date: paidThroughIso,
      activated_at: nowIso,
      expires_at: paidThroughIso,
      is_unlimited: effectiveTrial ? false : targetPlan === "business",
      is_upgrade: isUpgrade,
      credit_applied: creditApplied,
      payment_verification_status: "verified",
      autoPayAuthorizationStatus: subscriptionId ? "AUTHORIZED" : "NONE",
      auto_pay: Boolean(subscriptionId),
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (effectiveTrial) {
      subscriptionRecord.trialStartAt = nowIso;
      subscriptionRecord.trialEndAt = paidThroughIso;
      subscriptionRecord.trialAppointmentLimit = 10;
      subscriptionRecord.trialAppointmentsUsed = 0;
      subscriptionRecord.is_trial = true;
      subscriptionRecord.recurring_plan_price = planRecurringPrice;
      subscriptionRecord.auto_debit_scheduled_at = paidThroughIso;
      subscriptionRecord.auto_debit_amount = planRecurringPrice;
      subscriptionRecord.auto_debit_enabled = Boolean(subscriptionId);
    }

    // 8. Save Explicit Billing Consent + Trial Identity Fingerprints
    if (effectiveTrial && db && isConfigured) {
      await Promise.all([
        consentAccepted !== false
          ? saveBillingConsent({
              db,
              userId,
              businessId: businessId || null,
              planId: targetPlan,
              cycle: billingPeriod,
              amountRupees: planRecurringPrice,
              consentText:
                consentText || buildConsentStatementText(planRecurringPrice, billingPeriod),
              accepted: true,
              userAgent: req.headers.get("user-agent"),
            })
          : Promise.resolve(null),
        recordTrialClaim({
          db,
          userId,
          businessId: businessId || null,
          email: busData?.owner_email || userData?.email || verifiedRzpPayment?.email || null,
          phone: busData?.phone || userData?.phone || verifiedRzpPayment?.contact || null,
          subscriptionId: subscriptionId || activeSubOrOrderId,
        }),
      ]).catch((e) => console.warn("Trial claim / consent log notice:", e.message));
    }

    // 9. Upsert Subscription Record
    let subDocId = subscriptionId || orderId || `sub_${businessId || userId || Date.now()}`;
    if (db && isConfigured) {
      if (businessId && !businessId.startsWith("pending_")) {
        const subQuery = await db
          .collection("subscriptions")
          .where("business_id", "==", businessId)
          .get();
        if (!subQuery.empty) {
          subDocId = subQuery.docs[0].id;
          // Mark any duplicate prior cancelled/expired/pending docs superseded so active plan wins
          for (const extraDoc of subQuery.docs.slice(1)) {
            if (extraDoc.id !== subDocId) {
              await extraDoc.ref.update({
                status: "superseded",
                subscriptionStatus: "SUPERSEDED",
                updated_at: nowIso,
              }).catch(() => {});
            }
          }
        }
      }
      await db.collection("subscriptions").doc(subDocId).set({
        ...subscriptionRecord,
        is_trial: effectiveTrial,
        cancel_at_cycle_end: false,
        cancellationStatus: "NONE",
      }, { merge: true });
    }

    // 10. Separate ₹2 AutoPay Verification Refund Workflow vs Commercial Paid Plans
    let refundOutcome: { code: string; label: string; refundId: string | null } | null = null;
    const isAutoPayMandateVerification = Boolean(
      effectiveTrial &&
        Number(verifiedRzpPayment.amount) === VERIFICATION_TOKEN_PAISE &&
        (Boolean(subscriptionId) ||
          Boolean(verifiedRzpPayment?.subscription_id) ||
          Boolean(verifiedRzpPayment?.invoice_id) ||
          verifiedRzpPayment?.notes?.autoRefundToken === "true")
    );

    if (isAutoPayMandateVerification) {
      // Security Guard: Double check ₹2 payment was NOT >= ₹499
      if (Number(verifiedRzpPayment.amount) !== VERIFICATION_TOKEN_PAISE) {
        throw new Error(
          "SECURITY_VIOLATION: Trial verification refund workflow strictly restricted to ₹2 payments."
        );
      }

      let alreadyHandled = false;
      if (db && isConfigured) {
        try {
          const existingTx = await db
            .collection("refund_transactions")
            .doc(`rf_tx_${paymentId}`)
            .get();
          if (
            existingTx.exists &&
            existingTx.data()?.refund_id &&
            ["REFUND_COMPLETED", "REFUND_PROCESSING", "REFUND_INITIATED"].includes(
              existingTx.data()?.refund_status_code
            )
          ) {
            alreadyHandled = true;
            refundOutcome = {
              code: existingTx.data()?.refund_status_code,
              label: existingTx.data()?.refund_status_label || "Refund initiated",
              refundId: existingTx.data()?.refund_id,
            };
          }
        } catch {}
      }

      if (!alreadyHandled) {
        let refundData: any = null;
        let refundErrMsg: string | null = null;
        try {
          refundData = await refundRazorpayPayment({
            paymentId,
            amountInPaise: VERIFICATION_TOKEN_PAISE,
            autopayVerificationOnly: true,
            verifiedSubscriptionId: subscriptionId || verifiedRzpPayment?.subscription_id || undefined,
            notes: {
              reason:
                "VISROSLOT AutoPay Verification Instant Refund",
              businessId: businessId || "",
              userId: userId || "",
            },
          });
          if (!refundData) {
            refundErrMsg = "Razorpay refund API did not return a refund confirmation.";
          }
        } catch (rfErr: any) {
          refundErrMsg = rfErr.message;
        }

        refundOutcome = await recordVerificationRefundOutcome({
          db: db && isConfigured ? db : null,
          paymentId,
          businessId: businessId || null,
          userId,
          subscriptionId: subscriptionId || null,
          refundResult: refundData,
          errorMessage: refundErrMsg,
        });
      }

      // Also persist autopay_verifications payment_method metadata cleanly
      if (db && isConfigured && businessId) {
        await db
          .collection("autopay_verifications")
          .doc(`autopay_${businessId}`)
          .set(
            {
              payment_method: String(verifiedRzpPayment.method || "upi").toLowerCase(),
              mandate_status: "AUTHORIZED",
              billing_flow_version: BILLING_FLOW_VERSION,
              authorization_date: nowIso,
              updated_at: nowIso,
            },
            { merge: true }
          )
          .catch(() => {});
      }
    } else {
      // Genuine commercial subscription payment
      const paymentRecord = {
        user_id: userId,
        business_id: businessId,
        order_id: orderId || null,
        subscription_id: subscriptionId || null,
        payment_id: paymentId,
        amount: amountInRupees,
        currency: "INR",
        plan: targetPlan,
        billing_period: billingPeriod,
        billing_cycle: billingPeriod,
        record_type: "SUBSCRIPTION_PAYMENT",
        is_trial_authorization: false,
        status: "CAPTURED",
        verification_status: "verified",
        verification_method: "SERVER_HMAC_SHA256_RZP_API",
        is_upgrade: isUpgrade,
        credit_applied: creditApplied,
        created_at: nowIso,
      };

      if (db && isConfigured) {
        await db.collection("payments").doc(paymentId).set(paymentRecord, { merge: true });
        await db
          .collection("payment_transactions")
          .doc(paymentId)
          .set(
            {
              transaction_id: paymentId,
              razorpay_payment_id: paymentId,
              razorpay_subscription_id: subscriptionId || null,
              razorpay_order_id: orderId || null,
              user_id: userId,
              business_id: businessId,
              plan: targetPlan,
              billing_period: billingPeriod,
              amount: amountInRupees,
              currency: "INR",
              status: "CAPTURED",
              is_trial: false,
              verification_method: "SERVER_HMAC_SHA256_RZP_API",
              created_at: nowIso,
              updated_at: nowIso,
            },
            { merge: true }
          );
      }
    }

    // 11. Activate Business Workspace (never break existing paid status/expiry improperly)
    if (businessId && !businessId.startsWith("pending_")) {
      const bizUpdateData: any = {
        plan: targetPlan,
        subscription_status: effectiveTrial ? "TRIALING" : "active",
        subscriptionStatus: effectiveTrial ? "TRIALING" : "ACTIVE",
        publicBookingStatus: "ACTIVE",
        publicBookingPauseReason: null,
        cancellationStatus: "NONE",
        is_trial: effectiveTrial,
        subscription_expires_at: paidThroughIso,
        paid_through_date: paidThroughIso,
        trial_ends_at: effectiveTrial ? paidThroughIso : null,
        auto_debit_scheduled_at: effectiveTrial ? paidThroughIso : null,
        auto_debit_amount: effectiveTrial ? planRecurringPrice : null,
        booking_quota_reached: false,
        is_unlimited: effectiveTrial ? false : targetPlan === "business",
        payment_verified: true,
        sharing_link_unlocked: true,
        billing_flow_version: flowVersion,
        mandateStatus: subscriptionId ? "AUTHORIZED" : "DIRECT_PAYMENT",
        updated_at: nowIso,
        updatedAt: nowIso,
      };
      if (effectiveTrial) {
        bizUpdateData.trial_used = true;
      }

      if (db && isConfigured) {
        await db.collection("businesses").doc(businessId).set(bizUpdateData, { merge: true });
      }
    }

    // 12. Update User Record & Mark Checkout Session Completed
    if (userId) {
      const userUpdateData: any = {
        accountStatus: effectiveTrial ? "TRIAL_ACTIVE" : "ACTIVE",
        subscription_status: effectiveTrial ? "TRIALING" : "ACTIVE",
        subscriptionStatus: effectiveTrial ? "TRIALING" : "ACTIVE",
        plan: targetPlan,
        billing_flow_version: flowVersion,
        payment_verified: true,
        paymentVerified: true,
        updatedAt: nowIso,
      };
      if (effectiveTrial) {
        userUpdateData.hasUsedTrial = true;
        userUpdateData.trial_used = true;
        userUpdateData.trialClaimedAt = nowIso;
      }

      if (db && isConfigured) {
        await db.collection("users").doc(userId).set(userUpdateData, { merge: true });
        const sessionDocId = `chk_${userId}_${targetPlan}_${billingPeriod}_${effectiveTrial ? "trial" : "direct"}`;
        await db
          .collection("checkout_sessions")
          .doc(sessionDocId)
          .set({ status: "COMPLETED", completed_payment_id: paymentId, updated_at: nowIso }, { merge: true })
          .catch(() => {});
      }
    }

    // 13. Non-Blocking Deduplicated Notifications
    const targetEmail =
      busData?.owner_email ||
      userData?.email ||
      verifiedRzpPayment?.email ||
      null;

    if (targetEmail) {
      if (effectiveTrial) {
        sendLifecycleNotificationEmail({
          eventType: "TRIAL_ACTIVATED",
          customerEmail: targetEmail,
          customerName: busData?.name || userData?.displayName || "Business Owner",
          businessName: busData?.name || "VISROSLOT Business",
          planName: pricing.displayName,
          billingCycle: billingPeriod,
          amountRupees: planRecurringPrice,
          nextBillingDate: paidThroughIso,
          paymentId,
          refundId: refundOutcome?.refundId || undefined,
          subscriptionId: subscriptionId || undefined,
          customerUid: userId || undefined,
        }).catch(() => {});

        if (refundOutcome?.code === "REFUND_INITIATED" || refundOutcome?.code === "REFUND_PROCESSING") {
          sendLifecycleNotificationEmail({
            eventType: "REFUND_INITIATED",
            customerEmail: targetEmail,
            customerName: busData?.name || "Business Owner",
            paymentId,
            refundId: refundOutcome.refundId || undefined,
            customerUid: userId || undefined,
          }).catch(() => {});
        } else if (refundOutcome?.code === "REFUND_COMPLETED") {
          sendLifecycleNotificationEmail({
            eventType: "REFUND_COMPLETED",
            customerEmail: targetEmail,
            customerName: busData?.name || "Business Owner",
            paymentId,
            refundId: refundOutcome.refundId || undefined,
            customerUid: userId || undefined,
          }).catch(() => {});
        } else if (refundOutcome?.code === "REFUND_FAILED") {
          sendLifecycleNotificationEmail({
            eventType: "REFUND_FAILED",
            customerEmail: targetEmail,
            customerName: busData?.name || "Business Owner",
            paymentId,
            customerUid: userId || undefined,
          }).catch(() => {});
        }
      } else {
        sendPaymentConfirmationEmail({
          customerEmail: targetEmail,
          customerName: busData?.name || userData?.displayName || "Business Owner",
          businessName: busData?.name || "VISROSLOT Business",
          planName: pricing.displayName,
          billingCycle: billingPeriod,
          amount: amountInRupees,
          razorpayPaymentId: paymentId,
          razorpaySubscriptionId: subscriptionId || undefined,
          paymentDate: nowIso,
          subscriptionStatus: "ACTIVE",
          nextBillingDate: paidThroughIso,
          customerUid: userId || undefined,
        }).catch(() => {});
      }
    }

    return NextResponse.json({
      success: true,
      message: effectiveTrial
        ? "7-Day Free Trial is active."
        : `${pricing.displayName} verified and active.`,
      plan: targetPlan,
      cycle: billingPeriod,
      amountPaid: effectiveTrial ? 2 : amountInRupees,
      recurringAmount: planRecurringPrice,
      isTrial: effectiveTrial,
      billingFlowVersion: flowVersion,
      expiresAt: paidThroughIso,
      refundId: refundOutcome?.refundId || null,
      refundStatusCode: refundOutcome?.code || null,
      refundStatusLabel: refundOutcome?.label || null,
      subscription: subscriptionRecord,
    });
  } catch (err: any) {
    console.error("Verify subscription error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to verify payment and activate subscription." },
      { status: 500 }
    );
  }
}
