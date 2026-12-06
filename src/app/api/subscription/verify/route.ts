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
  fetchRazorpayPayment,
  fetchRazorpaySubscription,
} from "@/lib/subscription/razorpayServer";
import {
  BILLING_FLOW_VERSION,
  LEGACY_FLOW_VERSION,
  VERIFICATION_TOKEN_PAISE,
  buildConsentStatementText,
  checkTrialEligibility,
  getSubscriptionSettings,
  mapToCanonicalFiveRefundLabel,
  recordTrialClaim,
  recordVerificationRefundOutcome,
  resolveDynamicPlanPricing,
  resolveTrustedPlanPricing,
  saveBillingConsent,
  syncVerificationAndRefundRecords,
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
      flowPhase,
      verificationPaymentId,
      customerEmail,
      customerPhone,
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

    // -----------------------------------------------------------------------
    // 2-STEP FLOW PHASE A: ₹2 Verification Payment -> Immediate Auto Refund
    // Does NOT activate free trial yet; Step 2 AutoPay authorization must succeed.
    // -----------------------------------------------------------------------
    if (flowPhase === "VERIFICATION_2RS") {
      if (!orderId || !paymentId) {
        return NextResponse.json(
          { error: "Missing orderId or paymentId for ₹2 verification." },
          { status: 400 }
        );
      }

      // Duplicate refund guard
      if (db && isConfigured) {
        const existingVp = await db.collection("verification_payments").doc(paymentId).get().catch(() => null);
        if (existingVp?.exists && existingVp.data()?.refund_id && existingVp.data()?.status_code !== "REFUND_FAILED") {
          const evp = existingVp.data()!;
          const norm = mapToCanonicalFiveRefundLabel(evp.status_code);
          return NextResponse.json({
            success: true,
            isDuplicate: true,
            flowPhase: "VERIFICATION_2RS",
            verified2Rs: true,
            trialActivated: false,
            verificationPaymentId: paymentId,
            orderId,
            refundId: evp.refund_id,
            refundStatusCode: norm.code,
            refundStatusLabel: norm.label,
            nextStep: "AUTOPAY_AUTHORIZATION",
          });
        }
      }

      const rzpPay = await fetchRazorpayPayment(paymentId);
      const validAmt = validateRazorpayPaymentAmountAndCurrency(rzpPay, VERIFICATION_TOKEN_PAISE);
      if (!validAmt.valid) {
        return NextResponse.json(
          { error: validAmt.reason || "Verification payment amount must be exactly ₹2 (INR)." },
          { status: 400 }
        );
      }
      if (rzpPay.order_id && rzpPay.order_id !== orderId) {
        return NextResponse.json(
          { error: "Payment order mismatch detected on ₹2 verification." },
          { status: 400 }
        );
      }

      const subSettings = await getSubscriptionSettings(db);
      const dynPricing = resolveDynamicPlanPricing(plan, cycle, subSettings);
      const targetEmail = customerEmail || authUser.email || rzpPay.email || null;
      const targetPhone = customerPhone || rzpPay.contact || null;

      await syncVerificationAndRefundRecords({
        db: isConfigured ? db : null,
        paymentId,
        orderId,
        userId: authUser.uid,
        businessId: businessId || null,
        customerEmail: targetEmail,
        customerPhone: targetPhone,
        razorpayCustomerId: customerId || rzpPay.customer_id || null,
        planName: dynPricing.displayName,
        paymentVerified: true,
        refundStatusRaw: "verification_payment_successful",
        trialConsumed: false,
      });

      if (targetEmail) {
        sendLifecycleNotificationEmail({
          eventType: "VERIFICATION_PAYMENT_SUCCESSFUL",
          customerEmail: targetEmail,
          planName: dynPricing.displayName,
          amountRupees: 2,
          paymentId,
          customerUid: authUser.uid,
          dedupKey: `vp_success_${paymentId}`,
        }).catch(() => {});
      }

      let refundData: any = null;
      let refundErr: string | null = null;
      try {
        refundData = await refundRazorpayPayment({
          paymentId,
          amountInPaise: VERIFICATION_TOKEN_PAISE,
          autopayVerificationOnly: true,
          verifiedVerificationOrderId: orderId,
          notes: {
            reason: "VISRO_2RS_VERIFICATION_REFUND",
            userId: authUser.uid,
            businessId: businessId || "",
          },
        });
      } catch (err: any) {
        refundErr = err?.message || "Automatic ₹2 refund initiation failed";
      }

      const refundStatusRaw = refundData?.status || (refundErr ? "failed" : "created");
      const finalNorm = await syncVerificationAndRefundRecords({
        db: isConfigured ? db : null,
        paymentId,
        orderId,
        userId: authUser.uid,
        businessId: businessId || null,
        customerEmail: targetEmail,
        customerPhone: targetPhone,
        razorpayCustomerId: customerId || rzpPay.customer_id || null,
        planName: dynPricing.displayName,
        paymentVerified: true,
        refundId: refundData?.id || null,
        refundStatusRaw,
        refundError: refundErr,
        trialConsumed: false,
      });

      await recordVerificationRefundOutcome({
        db: isConfigured ? db : null,
        paymentId,
        subscriptionId: null,
        businessId: businessId || "",
        userId: authUser.uid,
        refundResult: refundData,
        errorMessage: refundErr || undefined,
      }).catch(() => {});

      if (targetEmail) {
        sendLifecycleNotificationEmail({
          eventType:
            finalNorm.code === "REFUND_COMPLETED"
              ? "REFUND_PROCESSED"
              : finalNorm.code === "REFUND_FAILED"
              ? "REFUND_FAILED"
              : "REFUND_INITIATED",
          customerEmail: targetEmail,
          planName: dynPricing.displayName,
          amountRupees: 2,
          paymentId,
          refundId: refundData?.id || undefined,
          customerUid: authUser.uid,
          reason: refundErr || undefined,
          dedupKey: `vp_refund_${paymentId}_${finalNorm.code}`,
        }).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        flowPhase: "VERIFICATION_2RS",
        verified2Rs: true,
        trialActivated: false,
        verificationPaymentId: paymentId,
        orderId,
        refundId: refundData?.id || null,
        refundStatusCode: finalNorm.code,
        refundStatusLabel: finalNorm.label,
        refundError: refundErr,
        nextStep: "AUTOPAY_AUTHORIZATION",
      });
    }

    // -----------------------------------------------------------------------
    // 2-STEP FLOW PHASE B: Razorpay AutoPay Subscription Authorization Verify
    // -----------------------------------------------------------------------
    if (flowPhase === "AUTOPAY_AUTHORIZATION") {
      if (!subscriptionId || !paymentId) {
        return NextResponse.json(
          { error: "Missing subscriptionId or paymentId for AutoPay authorization." },
          { status: 400 }
        );
      }

      const subSettings = await getSubscriptionSettings(db);
      const dynPricing = resolveDynamicPlanPricing(plan, cycle, subSettings);
      const [rzpSub, rzpPayMethodCheck] = await Promise.all([
        fetchRazorpaySubscription(subscriptionId),
        fetchRazorpayPayment(paymentId).catch(() => null),
      ]);
      const resolvedPaymentMethod = String(
        rzpPayMethodCheck?.method || rzpSub?.payment_method || rzpSub?.notes?.paymentMethod || "upi"
      ).toLowerCase();
      const resolvedTokenId = rzpSub?.token_id || rzpPayMethodCheck?.token_id || null;
      const rzpStatus = String(rzpSub?.status || "").toLowerCase();
      if (!["authenticated", "active", "created"].includes(rzpStatus)) {
        return NextResponse.json(
          { error: `Razorpay subscription status (${rzpSub?.status}) is not authorized yet.` },
          { status: 400 }
        );
      }

      const eligibility = await checkTrialEligibility({
        db,
        userId: authUser.uid,
        businessId,
        email: authUser.email || customerEmail,
        phone: customerPhone,
        allowActiveVerificationReuse: true,
      });
      const activateTrial = Boolean(isTrial && eligibility.eligible && subSettings.trialEnabled);

      let resolvedVpId = verificationPaymentId || rzpSub?.notes?.verificationPaymentId || null;
      if (activateTrial && db && isConfigured) {
        if (!resolvedVpId) {
          const vpSnap = await db
            .collection("verification_payments")
            .where("user_id", "==", authUser.uid)
            .get()
            .catch(() => null);
          const validVp = vpSnap?.docs?.find(
            (d: any) =>
              String(d.data()?.payment_status || "").toUpperCase() === "VERIFIED" &&
              d.data()?.trial_consumed !== true
          );
          resolvedVpId = validVp?.id || null;
        }
        if (!resolvedVpId) {
          return NextResponse.json(
            { error: "Verified ₹2 payment record is required before activating the free trial." },
            { status: 400 }
          );
        }
      }

      const nowIso = new Date().toISOString();
      const trialDays = activateTrial ? subSettings.trialDurationDays : 0;
      const firstBillingIso = activateTrial
        ? new Date(Date.now() + trialDays * 86400 * 1000).toISOString()
        : new Date(Date.now() + (dynPricing.cycle === "yearly" ? 365 : 30) * 86400 * 1000).toISOString();

      if (db && isConfigured) {
        if (resolvedVpId) {
          await db.collection("verification_payments").doc(resolvedVpId).set(
            { trial_consumed: true, subscription_id: subscriptionId, updated_at: nowIso },
            { merge: true }
          ).catch(() => {});
        }
        if (activateTrial) {
          await recordTrialClaim({
            db,
            userId: authUser.uid,
            businessId,
            email: authUser.email || customerEmail,
            phone: customerPhone,
            subscriptionId,
          }).catch(() => {});
        }

        const subDocStatus = activateTrial ? "TRIALING" : "ACTIVE";
        await db.collection("subscriptions").doc(subscriptionId).set(
          {
            id: subscriptionId,
            razorpay_subscription_id: subscriptionId,
            razorpay_customer_id: rzpSub.customer_id || customerId || null,
            business_id: businessId || null,
            user_id: authUser.uid,
            uid: authUser.uid,
            plan_id: dynPricing.planId,
            plan_name: dynPricing.displayName,
            billing_cycle: dynPricing.cycle,
            recurring_amount_rupees: dynPricing.amountInRupees,
            is_trial: activateTrial,
            trial_start_at: activateTrial ? nowIso : null,
            trial_started_at: activateTrial ? nowIso : null,
            trial_ends_at: activateTrial ? firstBillingIso : null,
            status: subDocStatus.toLowerCase(),
            subscriptionStatus: subDocStatus,
            mandateStatus: "AUTHORIZED",
            payment_method: resolvedPaymentMethod,
            token_id: resolvedTokenId,
            auto_debit_enabled: true,
            nextRenewalAt: firstBillingIso,
            expires_at: firstBillingIso,
            verification_payment_id: resolvedVpId,
            cancellationStatus: "NONE",
            flowVersion: BILLING_FLOW_VERSION,
            updated_at: nowIso,
          },
          { merge: true }
        );

        if (businessId && !businessId.startsWith("pending_")) {
          await db.collection("businesses").doc(businessId).set(
            {
              plan: dynPricing.planId,
              subscription_status: activateTrial ? "TRIALING" : "active",
              subscriptionStatus: subDocStatus,
              publicBookingStatus: "ACTIVE",
              publicBookingPauseReason: null,
              cancellationStatus: "NONE",
              is_trial: activateTrial,
              trial_used: activateTrial ? true : undefined,
              trial_start_at: activateTrial ? nowIso : undefined,
              trial_started_at: activateTrial ? nowIso : undefined,
              trial_ends_at: activateTrial ? firstBillingIso : null,
              subscription_expires_at: firstBillingIso,
              paid_through_date: firstBillingIso,
              auto_debit_enabled: true,
              auto_debit_scheduled_at: firstBillingIso,
              auto_debit_amount: dynPricing.amountInRupees,
              mandateStatus: "AUTHORIZED",
              payment_method: resolvedPaymentMethod,
              token_id: resolvedTokenId,
              payment_verified: true,
              sharing_link_unlocked: true,
              razorpay_customer_id: rzpSub.customer_id || customerId || null,
              billing_flow_version: BILLING_FLOW_VERSION,
              updated_at: nowIso,
              updatedAt: nowIso,
            },
            { merge: true }
          );
        }

        await db.collection("users").doc(authUser.uid).set(
          {
            accountStatus: activateTrial ? "TRIAL_ACTIVE" : "ACTIVE",
            subscription_status: activateTrial ? "TRIALING" : "ACTIVE",
            subscriptionStatus: activateTrial ? "TRIALING" : "ACTIVE",
            plan: dynPricing.planId,
            razorpayCustomerId: rzpSub.customer_id || customerId || null,
            payment_verified: true,
            paymentVerified: true,
            ...(activateTrial ? { hasUsedTrial: true, trial_used: true, trialClaimedAt: nowIso } : {}),
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }

      const notifyEmail = authUser.email || customerEmail || rzpSub?.notes?.email || null;
      if (notifyEmail) {
        sendLifecycleNotificationEmail({
          eventType: activateTrial ? "TRIAL_ACTIVATED" : "AUTOPAY_AUTHORIZED",
          customerEmail: notifyEmail,
          planName: dynPricing.displayName,
          billingCycle: dynPricing.cycle,
          amountRupees: dynPricing.amountInRupees,
          nextBillingDate: firstBillingIso,
          paymentId,
          subscriptionId,
          customerUid: authUser.uid,
          dedupKey: `autopay_auth_${subscriptionId}`,
        }).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        flowPhase: "AUTOPAY_AUTHORIZATION",
        trialActivated: activateTrial,
        subscriptionStatus: activateTrial ? "TRIALING" : "ACTIVE",
        subscriptionId,
        plan: dynPricing.planId,
        planName: dynPricing.displayName,
        nextBillingDate: firstBillingIso,
        trialDurationDays: trialDays,
        recurringAmountRupees: dynPricing.amountInRupees,
        mandateStatus: "AUTHORIZED",
      });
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

    if (!effectiveTrial && targetPlan === "business" && db && isConfigured) {
      try {
        const subQueries: Promise<any>[] = [];
        if (businessId && !businessId.startsWith("pending_")) {
          subQueries.push(
            db.collection("subscriptions").where("business_id", "==", businessId).where("status", "in", ["active", "ACTIVE"]).get().catch(() => ({ docs: [] }))
          );
        }
        if (userId) {
          subQueries.push(
            db.collection("subscriptions").where("user_id", "==", userId).where("status", "in", ["active", "ACTIVE"]).get().catch(() => ({ docs: [] }))
          );
        }
        const snaps = await Promise.all(subQueries);
        const docs = snaps.flatMap((s) => s?.docs || []);

        if (docs.length > 0) {
          const curData = docs[0].data();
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
      amount: planRecurringPrice,
      recurring_amount_rupees: planRecurringPrice,
      paid_amount: effectiveTrial ? VERIFICATION_TOKEN_PAISE / 100 : amountInRupees,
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

    // 9. Upsert Subscription Record (supersede any previous lower-tier/expired docs for this business or user)
    let subDocId = subscriptionId || orderId || `sub_${businessId || userId || Date.now()}`;
    if (db && isConfigured) {
      const supersedeQueries: Promise<any>[] = [];
      if (businessId && !businessId.startsWith("pending_")) {
        supersedeQueries.push(
          db.collection("subscriptions").where("business_id", "==", businessId).get().catch(() => ({ docs: [] }))
        );
      }
      if (userId) {
        supersedeQueries.push(
          db.collection("subscriptions").where("user_id", "==", userId).get().catch(() => ({ docs: [] }))
        );
      }
      const supSnaps = await Promise.all(supersedeQueries);
      const allOldDocs = supSnaps.flatMap((s) => s?.docs || []);
      const seenDocIds = new Set<string>();
      for (const oldDoc of allOldDocs) {
        if (seenDocIds.has(oldDoc.id)) continue;
        seenDocIds.add(oldDoc.id);
        if (oldDoc.id !== subDocId) {
          await oldDoc.ref.update({
            status: "superseded",
            subscriptionStatus: "SUPERSEDED",
            updated_at: nowIso,
          }).catch(() => {});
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
      const resolvedPaymentMethod = String(verifiedRzpPayment?.method || "").toLowerCase() || "razorpay";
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
        payment_method: resolvedPaymentMethod,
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
              payment_method: resolvedPaymentMethod,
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
      const bizPaymentMethod =
        String(verifiedRzpPayment?.method || "").toLowerCase() ||
        busData?.payment_method ||
        (subscriptionId ? "upi" : "razorpay");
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
        payment_method: bizPaymentMethod,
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
        is_unlimited: effectiveTrial ? false : targetPlan === "business",
        paid_through_date: paidThroughIso,
        expires_at: paidThroughIso,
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
