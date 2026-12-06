import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import {
  getRazorpayServerConfig,
  fetchRazorpaySubscription,
  refundRazorpayPayment,
  sweepPendingTrialTokenRefunds,
} from "@/lib/subscription/razorpayServer";
import {
  VERIFICATION_TOKEN_PAISE,
  getSubscriptionSettings,
  normalizeRefundStatus,
  recordVerificationRefundOutcome,
  syncVerificationAndRefundRecords,
} from "@/lib/subscription/autopayLifecycle";
import {
  sendPaymentConfirmationEmail,
  sendLifecycleNotificationEmail,
} from "@/lib/email/sender";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-razorpay-signature");

    const config = getRazorpayServerConfig();
    const webhookSecret = config.webhookSecret;

    // 1. Strict Webhook Signature Verification (Fail Closed in Production)
    const hasWebhookSecret = Boolean(webhookSecret && !webhookSecret.includes("placeholder"));
    if (process.env.NODE_ENV === "production" && !hasWebhookSecret) {
      return NextResponse.json(
        { error: "RAZORPAY_WEBHOOK_SECRET is not configured." },
        { status: 503 }
      );
    }

    if (hasWebhookSecret) {
      if (!signature) {
        return NextResponse.json(
          { error: "Missing x-razorpay-signature header" },
          { status: 400 }
        );
      }

      const expectedSignature = crypto
        .createHmac("sha256", webhookSecret!)
        .update(rawBody)
        .digest("hex");

      const sigBuf = Buffer.from(signature, "utf8");
      const expBuf = Buffer.from(expectedSignature, "utf8");
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return NextResponse.json(
          { error: "Invalid webhook cryptographic signature" },
          { status: 400 }
        );
      }
    }

    const payload = JSON.parse(rawBody);
    const event = payload.event;
    const eventId = payload.event_id || payload.id || `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    // 2. Idempotency Check: Prevent duplicate processing of the same webhook event
    const eventRef = db.collection("webhook_events").doc(eventId);
    const eventDoc = await eventRef.get();
    if (eventDoc.exists) {
      return NextResponse.json({
        received: true,
        idempotentReplay: true,
        message: `Webhook event ${eventId} already processed.`,
      });
    }

    // Record event as processed immediately in both collections for full backward compatibility
    const eventPayload = {
      event_id: eventId,
      event_type: event,
      received_at: new Date().toISOString(),
      processed: true,
    };
    await Promise.all([
      eventRef.set(eventPayload),
      db.collection("processed_webhook_events").doc(eventId).set(eventPayload),
    ]);

    const now = new Date();
    const nowIso = now.toISOString();

    // -------------------------------------------------------------
    // EVENT: subscription.authenticated (AutoPay Mandate Authorized)
    // -------------------------------------------------------------
    if (event === "subscription.authenticated") {
      const sub = payload.payload?.subscription?.entity;
      const subId = sub?.id;
      const notes = sub?.notes || {};
      const businessId = notes.businessId;
      const plan = notes.plan || "professional";
      const cycle = notes.cycle || "monthly";
      const isTrial = notes.isTrial === "true" || !sub?.paid_count;

      const isBusinessPlan = plan === "business" || String(plan).includes("999");
      const targetPlan = isBusinessPlan ? "business" : "professional";

      let trialEndIso = notes.trialEndAt;
      if (!trialEndIso) {
        const trialEndDate = new Date(now.getTime() + 7 * 86400 * 1000);
        trialEndIso = trialEndDate.toISOString();
      }

      if (businessId) {
        const subSnap = await db
          .collection("subscriptions")
          .where("business_id", "==", businessId)
          .limit(1)
          .get();

        const subUpdateData: any = {
          uid: notes.userId || null,
          user_id: notes.userId || null,
          businessId: businessId,
          business_id: businessId,
          plan: targetPlan,
          billingFrequency: cycle,
          billing_period: cycle,
          billing_cycle: cycle,
          status: isTrial ? "TRIALING" : "active",
          subscriptionStatus: isTrial ? "TRIALING" : "ACTIVE",
          mandateStatus: "AUTHORIZED",
          razorpaySubscriptionId: subId,
          razorpay_subscription_id: subId,
          autoPayAuthorizationStatus: "AUTHORIZED",
          trialStart: isTrial ? nowIso : null,
          trialEnd: isTrial ? trialEndIso : null,
          firstPaymentScheduledAt: isTrial ? trialEndIso : null,
          paidThrough: trialEndIso,
          nextRenewalAt: trialEndIso,
          cancellationStatus: "NONE",
          accessEndsAt: trialEndIso,
          renewal_date: trialEndIso,
          paid_through_date: trialEndIso,
          is_unlimited: isTrial ? false : isBusinessPlan,
          payment_verification_status: "verified",
          updated_at: nowIso,
          updatedAt: nowIso,
        };

        if (isTrial) {
          subUpdateData.trialStartAt = nowIso;
          subUpdateData.trialEndAt = trialEndIso;
          subUpdateData.trialAppointmentLimit = 10;
          if (!subSnap.empty && subSnap.docs[0].data().trialAppointmentsUsed !== undefined) {
            subUpdateData.trialAppointmentsUsed = subSnap.docs[0].data().trialAppointmentsUsed;
          } else {
            subUpdateData.trialAppointmentsUsed = 0;
          }
        }

        if (!subSnap.empty) {
          await subSnap.docs[0].ref.update(subUpdateData);
        } else {
          await db.collection("subscriptions").add({
            ...subUpdateData,
            created_at: nowIso,
          });
        }

        await db.collection("businesses").doc(businessId).update({
          plan: targetPlan,
          subscription_status: isTrial ? "TRIALING" : "active",
          subscription_expires_at: trialEndIso,
          trial_ends_at: isTrial ? trialEndIso : null,
          booking_quota_reached: false,
          is_unlimited: isTrial ? false : isBusinessPlan,
          updated_at: nowIso,
        });
      }

      if (notes.isTrial === "true" || !sub?.paid_count) {
        sweepPendingTrialTokenRefunds().catch(() => {});
      }
    }

    // -------------------------------------------------------------
    // EVENT: subscription.activated
    // -------------------------------------------------------------
    else if (event === "subscription.activated") {
      const sub = payload.payload?.subscription?.entity;
      const subId = sub?.id;
      const notes = sub?.notes || {};
      const businessId = notes.businessId;
      const plan = notes.plan || "professional";
      const cycle = notes.cycle || "monthly";
      const isYearly = cycle === "yearly";

      const isBusinessPlan = plan === "business" || String(plan).includes("999");
      const targetPlan = isBusinessPlan ? "business" : "professional";

      let paidThroughDate = new Date(now);
      if (sub?.current_end) {
        paidThroughDate = new Date(sub.current_end * 1000);
      } else {
        paidThroughDate.setDate(paidThroughDate.getDate() + (isYearly ? 365 : 30));
      }
      const paidThroughIso = paidThroughDate.toISOString();

      if (businessId) {
        // Upsert subscription
        const subSnap = await db
          .collection("subscriptions")
          .where("business_id", "==", businessId)
          .limit(1)
          .get();

        const subUpdateData = {
          business_id: businessId,
          user_id: notes.userId || null,
          plan: targetPlan,
          billing_period: cycle,
          billing_cycle: cycle,
          status: "active",
          razorpay_subscription_id: subId,
          start_date: sub?.start_at ? new Date(sub.start_at * 1000).toISOString() : nowIso,
          renewal_date: paidThroughIso,
          paid_through_date: paidThroughIso,
          activated_at: nowIso,
          expires_at: paidThroughIso,
          is_unlimited: isBusinessPlan,
          payment_verification_status: "verified",
          updated_at: nowIso,
        };

        if (!subSnap.empty) {
          await subSnap.docs[0].ref.update(subUpdateData);
        } else {
          await db.collection("subscriptions").add({
            ...subUpdateData,
            created_at: nowIso,
          });
        }

        // Enable business dashboard & booking page
        await db.collection("businesses").doc(businessId).update({
          plan: targetPlan,
          subscription_status: "active",
          subscription_expires_at: paidThroughIso,
          booking_quota_reached: false,
          is_unlimited: isBusinessPlan,
          updated_at: nowIso,
        });
      }
    }

    // -------------------------------------------------------------
    // EVENT: subscription.charged
    // -------------------------------------------------------------
    else if (event === "subscription.charged") {
      const sub = payload.payload?.subscription?.entity;
      const payment = payload.payload?.payment?.entity;
      const subId = sub?.id;
      const paymentId = payment?.id;
      const notes = sub?.notes || payment?.notes || {};
      const businessId = notes.businessId;
      const plan = notes.plan || "professional";
      const cycle = notes.cycle || "monthly";
      const amountInRupees = payment?.amount ? payment.amount / 100 : 0;

      const isBusinessPlan = plan === "business" || String(plan).includes("999");
      const targetPlan = isBusinessPlan ? "business" : "professional";

      let nextPaidThrough = new Date(now);
      if (sub?.current_end) {
        nextPaidThrough = new Date(sub.current_end * 1000);
      } else {
        nextPaidThrough.setDate(nextPaidThrough.getDate() + (cycle === "yearly" ? 365 : 30));
      }
      const nextPaidThroughIso = nextPaidThrough.toISOString();

      if (businessId && paymentId) {
        // Record payment in payments collection
        const paySnap = await db
          .collection("payments")
          .where("payment_id", "==", paymentId)
          .limit(1)
          .get();

        if (paySnap.empty) {
          await db.collection("payments").add({
            business_id: businessId,
            user_id: notes.userId || null,
            subscription_id: subId,
            payment_id: paymentId,
            amount: amountInRupees,
            currency: payment?.currency || "INR",
            plan: targetPlan,
            billing_period: cycle,
            billing_cycle: cycle,
            payment_method: payment?.method ? String(payment.method).toLowerCase() : null,
            status: "CAPTURED",
            verification_status: "verified",
            verification_method: "WEBHOOK",
            created_at: nowIso,
          });
        }

        // Extend subscription access
        const subSnap = await db
          .collection("subscriptions")
          .where("business_id", "==", businessId)
          .limit(1)
          .get();

        if (!subSnap.empty) {
          await subSnap.docs[0].ref.update({
            status: "active",
            subscriptionStatus: "ACTIVE",
            mandateStatus: "AUTHORIZED",
            is_trial: false,
            paidThrough: nextPaidThroughIso,
            nextRenewalAt: nextPaidThroughIso,
            accessEndsAt: nextPaidThroughIso,
            renewal_date: nextPaidThroughIso,
            paid_through_date: nextPaidThroughIso,
            expires_at: nextPaidThroughIso,
            payment_id: paymentId,
            updated_at: nowIso,
            updatedAt: nowIso,
          });
        }

        // Ensure business access remains active
        const busDoc = await db.collection("businesses").doc(businessId).get();
        const busData = busDoc.data();

        await db.collection("businesses").doc(businessId).update({
          plan: targetPlan,
          subscription_status: "active",
          subscriptionStatus: "ACTIVE",
          publicBookingStatus: "ACTIVE",
          publicBookingPauseReason: null,
          subscription_expires_at: nextPaidThroughIso,
          booking_quota_reached: false,
          is_unlimited: isBusinessPlan,
          updated_at: nowIso,
          updatedAt: nowIso,
        });

        if (notes.userId) {
          await db.collection("users").doc(notes.userId).set({
            accountStatus: "ACTIVE",
            subscription_status: "ACTIVE",
            subscriptionStatus: "ACTIVE",
            updatedAt: nowIso,
          }, { merge: true });
        }

        // Send recurring renewal confirmation email (Non-blocking)
        let renewEmail = busData?.owner_email || busData?.email || payment?.email;
        if (notes.userId && !renewEmail) {
          const uSnap = await db.collection("users").doc(notes.userId).get();
          renewEmail = uSnap.data()?.email;
        }

        if (renewEmail) {
          sendPaymentConfirmationEmail({
            customerEmail: renewEmail,
            customerName: busData?.name || "Business Owner",
            businessName: busData?.name || "VISROSLOT Business",
            planName:
              targetPlan === "business"
                ? "Business Suite (Unlimited Appointments)"
                : "Professional Plan (300 Bookings / Month)",
            billingCycle: cycle,
            amount: amountInRupees,
            razorpayPaymentId: paymentId,
            razorpaySubscriptionId: subId,
            paymentDate: nowIso,
            subscriptionStatus: "ACTIVE",
            nextBillingDate: nextPaidThroughIso,
            customerUid: notes.userId || undefined,
            isRenewal: true,
          }).catch((err) => {
            console.warn("[Webhook Renewal Email Warning]:", err.message);
          });

          const isFirstMonthlyCharge = Number(sub?.paid_count || 1) <= 1;
          sendLifecycleNotificationEmail({
            eventType: isFirstMonthlyCharge ? "FIRST_MONTHLY_PAYMENT_SUCCESS" : "MONTHLY_RENEWAL_SUCCESS",
            customerEmail: renewEmail,
            customerName: busData?.name || "Business Owner",
            businessName: busData?.name || "VISROSLOT Business",
            planName:
              targetPlan === "business"
                ? "Business Suite (Unlimited Appointments)"
                : "Professional Plan (300 Bookings / Month)",
            billingCycle: cycle,
            amountRupees: amountInRupees,
            nextBillingDate: nextPaidThroughIso,
            paymentId,
            subscriptionId: subId,
            customerUid: notes.userId || undefined,
            dedupKey: `charged_${subId}_${paymentId}`,
          }).catch(() => {});
        }
      }
    }

    // -------------------------------------------------------------
    // EVENT: subscription.pending
    // -------------------------------------------------------------
    else if (event === "subscription.pending") {
      const sub = payload.payload?.subscription?.entity;
      const subId = sub?.id;
      const businessId = sub?.notes?.businessId;

      if (businessId && subId) {
        const subSnap = await db
          .collection("subscriptions")
          .where("business_id", "==", businessId)
          .limit(1)
          .get();

        if (!subSnap.empty) {
          const settings = await getSubscriptionSettings(db);
          const graceEndIso = new Date(Date.now() + settings.gracePeriodDays * 86400 * 1000).toISOString();
          await subSnap.docs[0].ref.update({
            status: "pending",
            subscriptionStatus: "PAST_DUE",
            gracePeriodEndsAt: subSnap.docs[0].data()?.gracePeriodEndsAt || graceEndIso,
            retryCount: (Number(subSnap.docs[0].data()?.retryCount) || 0) + 1,
            updated_at: nowIso,
          });
          await db.collection("businesses").doc(businessId).set(
            {
              subscriptionStatus: "PAST_DUE",
              gracePeriodEndsAt: graceEndIso,
              updated_at: nowIso,
              updatedAt: nowIso,
            },
            { merge: true }
          );
        }
      }
    }

    // -------------------------------------------------------------
    // EVENT: subscription.halted / subscription.paused
    // -------------------------------------------------------------
    else if (event === "subscription.halted" || event === "subscription.paused") {
      const sub = payload.payload?.subscription?.entity;
      const subId = sub?.id;
      let businessId = sub?.notes?.businessId;

      if (subId) {
        let subDocRef: any = null;
        let haltedSubData: any = null;
        if (businessId) {
          const subSnap = await db.collection("subscriptions").where("business_id", "==", businessId).get();
          const best = [...(subSnap.docs || [])].sort((a: any, b: any) =>
            String(b.data()?.updated_at || "").localeCompare(String(a.data()?.updated_at || ""))
          )[0];
          if (best) {
            subDocRef = best.ref;
            haltedSubData = best.data();
          }
        }
        if (!subDocRef) {
          const subSnapAlt = await db.collection("subscriptions").where("razorpay_subscription_id", "==", subId).limit(1).get();
          if (!subSnapAlt.empty) {
            subDocRef = subSnapAlt.docs[0].ref;
            haltedSubData = subSnapAlt.docs[0].data();
            businessId = businessId || haltedSubData.business_id || haltedSubData.businessId;
          }
        }

        const trialEndStr =
          haltedSubData?.trialEnd ||
          haltedSubData?.trialEndAt ||
          haltedSubData?.trial_end_at ||
          haltedSubData?.trial_ends_at;
        const isStillInTrial = Boolean(
          (haltedSubData?.subscriptionStatus === "TRIALING" ||
            haltedSubData?.status === "TRIALING" ||
            haltedSubData?.is_trial === true) &&
            trialEndStr &&
            new Date(trialEndStr) > now
        );

        if (subDocRef) {
          await subDocRef.update({
            status: isStillInTrial ? "trialing" : "halted",
            subscriptionStatus: isStillInTrial ? "TRIALING" : "HALTED",
            mandateStatus: "HALTED",
            auto_debit_enabled: false,
            updated_at: nowIso,
            updatedAt: nowIso,
          });
        }

        if (businessId) {
          await db.collection("businesses").doc(businessId).update({
            subscription_status: isStillInTrial ? "trialing" : "halted",
            publicBookingStatus: isStillInTrial ? "ACTIVE" : "PAUSED",
            publicBookingPauseReason: isStillInTrial ? null : "RENEWAL_HALTED",
            auto_debit_enabled: false,
            updated_at: nowIso,
            updatedAt: nowIso,
          });
        }
      }
    }

    // -------------------------------------------------------------
    // EVENT: subscription.cancelled (Triggered when user cancels AutoPay from UPI App or Dashboard)
    // -------------------------------------------------------------
    else if (event === "subscription.cancelled") {
      const sub = payload.payload?.subscription?.entity;
      const subId = sub?.id;
      let businessId = sub?.notes?.businessId;

      if (subId) {
        let subDocRef: any = null;
        let sData: any = null;

        if (businessId) {
          const subSnap = await db.collection("subscriptions").where("business_id", "==", businessId).limit(1).get();
          if (!subSnap.empty) {
            subDocRef = subSnap.docs[0].ref;
            sData = subSnap.docs[0].data();
          }
        }

        if (!subDocRef) {
          // Look up directly by Razorpay Subscription ID (e.g. if cancelled from PhonePe/GPay without notes)
          const subSnapAlt = await db.collection("subscriptions").where("razorpay_subscription_id", "==", subId).limit(1).get();
          if (!subSnapAlt.empty) {
            subDocRef = subSnapAlt.docs[0].ref;
            sData = subSnapAlt.docs[0].data();
            businessId = businessId || sData.business_id || sData.businessId;
          }
        }

        let paidThroughIso = nowIso;
        if (sub?.current_end) {
          paidThroughIso = new Date(sub.current_end * 1000).toISOString();
        }

        let accessEndsAt = paidThroughIso;
        let isTrial = false;
        if (sData) {
          isTrial = Boolean(
            sData.subscriptionStatus === "TRIALING" ||
              sData.status === "TRIALING" ||
              sData.status === "trialing" ||
              sData.is_trial === true
          );
          accessEndsAt = isTrial
            ? (sData.trialEnd || sData.trialEndAt || sData.trial_end_at || sData.expires_at || paidThroughIso)
            : (sData.paidThrough || sData.paid_through_date || paidThroughIso);
        }

        const isStillIn7DayTrial = Boolean(
          isTrial && accessEndsAt && new Date(accessEndsAt) > now
        );
        const hasRemainingPaidPeriod = Boolean(
          !isTrial && accessEndsAt && new Date(accessEndsAt) > now
        );
        const hasRemainingAccess = isStillIn7DayTrial || hasRemainingPaidPeriod;
        const resolvedMethod = String(
          sData?.payment_method || sub?.notes?.paymentMethod || "upi"
        ).toLowerCase();
        const isUpiMandate = resolvedMethod === "upi";
        const resolvedMandateStatus = isUpiMandate ? "REVOKED_VIA_UPI_APP" : "CANCELLED";
        const nextStatusUpper = isStillIn7DayTrial
          ? "TRIALING"
          : hasRemainingPaidPeriod
          ? "ACTIVE"
          : "CANCELLED";

        if (subDocRef) {
          await subDocRef.update({
            status: nextStatusUpper.toLowerCase(),
            subscriptionStatus: nextStatusUpper,
            mandateStatus: resolvedMandateStatus,
            cancellationStatus: "CANCELLED",
            cancellation_channel: isUpiMandate ? "UPI_APP" : "PAYMENT_METHOD_OR_DASHBOARD",
            payment_method: resolvedMethod,
            token_id: sub?.token_id || sData?.token_id || null,
            auto_debit_enabled: false,
            cancelled_at: nowIso,
            cancel_at_cycle_end: true,
            accessEndsAt,
            paidThrough: accessEndsAt,
            paid_through_date: accessEndsAt,
            updated_at: nowIso,
            updatedAt: nowIso,
          });
        }

        if (businessId) {
          // Preserve paid features & active public booking link until the already-paid period or trial expires!
          // User data (appointments, staff, services, reviews, tables, payment history) is 100% preserved.
          await db.collection("businesses").doc(businessId).update({
            cancellationStatus: "CANCELLED",
            mandateStatus: resolvedMandateStatus,
            payment_method: resolvedMethod,
            auto_debit_enabled: false,
            publicBookingStatus: hasRemainingAccess ? "ACTIVE" : "PAUSED",
            publicBookingPauseReason: hasRemainingAccess
              ? null
              : isUpiMandate
              ? "AUTOPAY_CANCELLED_UPI"
              : "AUTOPAY_CANCELLED",
            subscription_status: nextStatusUpper.toLowerCase(),
            subscriptionStatus: nextStatusUpper,
            paid_through_date: accessEndsAt,
            updated_at: nowIso,
            updatedAt: nowIso,
          });

          await db.collection("autopay_verifications").doc(`autopay_${businessId}`).set({
            mandate_status: resolvedMandateStatus,
            cancellation_channel: isUpiMandate ? "UPI_APP" : "PAYMENT_METHOD_OR_DASHBOARD",
            auto_debit_enabled: false,
            revocation_date: nowIso,
            updated_at: nowIso,
          }, { merge: true });

          const cancelEmail = sub?.notes?.email || sData?.owner_email || null;
          if (cancelEmail) {
            sendLifecycleNotificationEmail({
              eventType: "AUTOPAY_CANCELLED",
              customerEmail: cancelEmail,
              subscriptionId: subId,
              nextBillingDate: accessEndsAt,
              customerUid: sub?.notes?.userId || sData?.user_id || undefined,
              dedupKey: `autopay_cancel_${subId}`,
            }).catch(() => {});
          }
        }
      }
    }

    // -------------------------------------------------------------
    // EVENT: token.cancelled / token.paused (Direct UPI App or Bank Mandate Revocation)
    // -------------------------------------------------------------
    else if (event === "token.cancelled" || event === "token.paused") {
      const token = payload.payload?.token?.entity;
      const tokenId = token?.id || null;
      const tokenMethod = String(token?.method || "upi").toLowerCase();
      const customerId = token?.customer_id || null;
      const linkedSubId = token?.razorpay_subscription_id || token?.notes?.subscriptionId || null;

      let subDocRef: any = null;
      let sData: any = null;

      if (linkedSubId) {
        const subSnap = await db.collection("subscriptions").doc(linkedSubId).get().catch(() => null);
        if (subSnap?.exists) {
          subDocRef = subSnap.ref;
          sData = subSnap.data();
        } else {
          const qSnap = await db.collection("subscriptions").where("razorpay_subscription_id", "==", linkedSubId).limit(1).get();
          if (!qSnap.empty) {
            subDocRef = qSnap.docs[0].ref;
            sData = qSnap.docs[0].data();
          }
        }
      }
      if (!subDocRef && tokenId) {
        const qTok = await db.collection("subscriptions").where("token_id", "==", tokenId).limit(1).get();
        if (!qTok.empty) {
          subDocRef = qTok.docs[0].ref;
          sData = qTok.docs[0].data();
        }
      }
      if (!subDocRef && customerId) {
        const qCust = await db.collection("subscriptions").where("razorpay_customer_id", "==", customerId).limit(1).get();
        if (!qCust.empty) {
          subDocRef = qCust.docs[0].ref;
          sData = qCust.docs[0].data();
        }
      }

      if (sData || token?.notes?.businessId) {
        const businessId = sData?.business_id || sData?.businessId || token?.notes?.businessId || null;
        const isTrial = Boolean(
          sData?.subscriptionStatus === "TRIALING" ||
            sData?.status === "trialing" ||
            sData?.is_trial === true
        );
        const accessEndsAt = isTrial
          ? (sData?.trialEnd || sData?.trial_ends_at || sData?.expires_at || null)
          : (sData?.paidThrough || sData?.paid_through_date || sData?.expires_at || sData?.nextRenewalAt || null);
        const hasRemainingAccess = Boolean(accessEndsAt && new Date(accessEndsAt) > now);
        const isPausedOnly = event === "token.paused";
        const newMandateStatus = isPausedOnly
          ? "PAUSED"
          : tokenMethod === "upi"
          ? "REVOKED_VIA_UPI_APP"
          : "CANCELLED";
        const nextStatusUpper = hasRemainingAccess
          ? isTrial
            ? "TRIALING"
            : "ACTIVE"
          : "CANCELLED";

        if (subDocRef) {
          await subDocRef.update({
            status: nextStatusUpper.toLowerCase(),
            subscriptionStatus: nextStatusUpper,
            mandateStatus: newMandateStatus,
            cancellationStatus: isPausedOnly ? "PAUSED" : "CANCELLED",
            cancellation_channel: tokenMethod === "upi" ? "UPI_APP" : "BANK_OR_CARD_MANDATE",
            payment_method: tokenMethod,
            token_id: tokenId || sData?.token_id || null,
            auto_debit_enabled: false,
            cancel_at_cycle_end: true,
            cancelled_at: nowIso,
            updated_at: nowIso,
            updatedAt: nowIso,
          });
        }

        if (businessId) {
          await db.collection("businesses").doc(businessId).set(
            {
              mandateStatus: newMandateStatus,
              cancellationStatus: isPausedOnly ? "PAUSED" : "CANCELLED",
              payment_method: tokenMethod,
              token_id: tokenId || null,
              auto_debit_enabled: false,
              publicBookingStatus: hasRemainingAccess ? "ACTIVE" : "PAUSED",
              publicBookingPauseReason: hasRemainingAccess
                ? null
                : tokenMethod === "upi"
                ? "MANDATE_REVOKED_VIA_UPI_APP"
                : "MANDATE_CANCELLED",
              subscription_status: nextStatusUpper.toLowerCase(),
              subscriptionStatus: nextStatusUpper,
              updated_at: nowIso,
              updatedAt: nowIso,
            },
            { merge: true }
          );

          await db.collection("autopay_verifications").doc(`autopay_${businessId}`).set(
            {
              mandate_status: newMandateStatus,
              payment_method: tokenMethod,
              token_id: tokenId || null,
              cancellation_channel: tokenMethod === "upi" ? "UPI_APP" : "BANK_OR_CARD_MANDATE",
              auto_debit_enabled: false,
              revocation_date: nowIso,
              updated_at: nowIso,
            },
            { merge: true }
          );

          const ownerEmail = sData?.owner_email || sData?.customer_email || token?.notes?.email || null;
          if (ownerEmail) {
            sendLifecycleNotificationEmail({
              eventType: "AUTOPAY_CANCELLED",
              customerEmail: ownerEmail,
              subscriptionId: sData?.razorpay_subscription_id || linkedSubId || undefined,
              nextBillingDate: accessEndsAt || undefined,
              customerUid: sData?.user_id || token?.notes?.userId || undefined,
              dedupKey: `token_cancel_${tokenId || businessId}_${event}`,
            }).catch(() => {});
          }
        }
      }
    }

    // -------------------------------------------------------------
    // EVENT: subscription.completed
    // -------------------------------------------------------------
    else if (event === "subscription.completed") {
      const sub = payload.payload?.subscription?.entity;
      const subId = sub?.id;
      const businessId = sub?.notes?.businessId;

      if (businessId && subId) {
        const subSnap = await db
          .collection("subscriptions")
          .where("business_id", "==", businessId)
          .limit(1)
          .get();

        if (!subSnap.empty) {
          await subSnap.docs[0].ref.update({
            status: "completed",
            subscriptionStatus: "EXPIRED",
            updated_at: nowIso,
          });
        }
        await db.collection("businesses").doc(businessId).update({
          subscription_status: "expired",
          publicBookingStatus: "PAUSED",
          publicBookingPauseReason: "SUBSCRIPTION_COMPLETED",
          updated_at: nowIso,
          updatedAt: nowIso,
        });
      }
    }

    // -------------------------------------------------------------
    // EVENT: payment.authorized (eMandate or Order Authorization)
    // -------------------------------------------------------------
    else if (event === "payment.authorized") {
      const payment = payload.payload?.payment?.entity;
      const paymentId = payment?.id;
      const notes = payment?.notes || {};
      const businessId = notes.businessId;

      if (businessId && paymentId) {
        const paySnap = await db
          .collection("payments")
          .where("payment_id", "==", paymentId)
          .limit(1)
          .get();

        if (paySnap.empty) {
          await db.collection("payments").add({
            business_id: businessId,
            user_id: notes.userId || null,
            subscription_id: notes.subscriptionId || payment?.subscription_id || null,
            payment_id: paymentId,
            amount: payment?.amount ? payment.amount / 100 : 0,
            currency: payment?.currency || "INR",
            status: "AUTHORIZED",
            verification_status: "verified",
            verification_method: "WEBHOOK",
            created_at: nowIso,
          });
        }
      }
    }

    // -------------------------------------------------------------
    // EVENT: payment.captured
    // -------------------------------------------------------------
    else if (event === "payment.captured") {
      const payment = payload.payload?.payment?.entity;
      const paymentId = payment?.id;
      const notes = payment?.notes || {};
      const businessId = notes.businessId;
      const amountInPaise = payment?.amount || 0;
      const amountInRupees = amountInPaise / 100;

      // Strict Exclusion: Commercial subscription payments (>= ₹499 or non-AutoPay orders) must NEVER be refunded
      const isActualSubscriptionPayment =
        amountInRupees >= 499 ||
        notes.record_type === "SUBSCRIPTION_PAYMENT" ||
        notes.isTrial === "false" ||
        (notes.plan && !notes.isTrial && (notes.plan === "professional" || notes.plan === "business"));

      // Identify temporary AutoPay verification deduction (₹2 token with AutoPay subscription) exclusively
      const hasAutoPayMandate = Boolean(
        payment?.subscription_id ||
        payment?.invoice_id ||
        notes.subscriptionId ||
        notes.isTrial === "true" ||
        notes.autoRefundToken === "true"
      );
      const isTrialTokenPayment =
        !isActualSubscriptionPayment &&
        amountInPaise === VERIFICATION_TOKEN_PAISE &&
        hasAutoPayMandate;

      let tokenRefundData: any = null;
      let tokenRefundErr: string | null = null;
      if (isTrialTokenPayment && paymentId) {
        try {
          tokenRefundData = await refundRazorpayPayment({
            paymentId,
            amountInPaise: VERIFICATION_TOKEN_PAISE,
            autopayVerificationOnly: true,
            verifiedSubscriptionId: payment?.subscription_id || notes.subscriptionId || undefined,
            notes: {
              reason: "VISROSLOT 7-Day Free Trial AutoPay Token Instant Refund (Webhook)",
              businessId: businessId || "",
              userId: notes.userId || "",
            },
          });
          if (!tokenRefundData) {
            tokenRefundErr = "Webhook could not obtain Razorpay refund response.";
          }
        } catch (rfErr: any) {
          tokenRefundErr = rfErr.message;
          console.warn(`[Webhook Auto-Refund Warning] Could not refund token for ${paymentId}:`, rfErr.message);
        }

        const outcome = await recordVerificationRefundOutcome({
          db,
          paymentId,
          businessId: businessId || null,
          userId: notes.userId || null,
          subscriptionId: payment?.subscription_id || notes.subscriptionId || null,
          refundResult: tokenRefundData,
          errorMessage: tokenRefundErr,
        });

        const notifyEmail = payment?.email || notes.email || null;
        if (notifyEmail) {
          sendLifecycleNotificationEmail({
            eventType: outcome.code === "REFUND_FAILED" ? "REFUND_FAILED" : "REFUND_INITIATED",
            customerEmail: notifyEmail,
            paymentId,
            refundId: outcome.refundId || undefined,
            reason: tokenRefundErr || undefined,
          }).catch(() => {});
        }
      }

      if (businessId && paymentId) {
        if (isTrialTokenPayment) {
          await db.collection("autopay_verifications").doc(`autopay_${businessId}`).set({
            id: `autopay_${businessId}`,
            business_id: businessId,
            user_id: notes.userId || null,
            authorization_ref: payment?.subscription_id || notes.subscriptionId || paymentId,
            payment_method: payment?.method || "upi",
            verification_deduction_amount: 2,
            verification_payment_ref: paymentId,
            mandate_status: "AUTHORIZED",
            authorization_date: nowIso,
            created_at: nowIso,
            updated_at: nowIso,
          }, { merge: true });
        } else {
          // Record genuine subscription payment in payments collection
          const paySnap = await db
            .collection("payments")
            .where("payment_id", "==", paymentId)
            .limit(1)
            .get();

          if (paySnap.empty) {
            await db.collection("payments").add({
              business_id: businessId,
              user_id: notes.userId || null,
              subscription_id: notes.subscriptionId || payment?.subscription_id || null,
              payment_id: paymentId,
              amount: amountInRupees,
              currency: payment?.currency || "INR",
              payment_method: payment?.method ? String(payment.method).toLowerCase() : null,
              status: "CAPTURED",
              record_type: "SUBSCRIPTION_PAYMENT",
              is_trial_authorization: false,
              verification_status: "verified",
              verification_method: "WEBHOOK",
              created_at: nowIso,
            });
          }

          // Unpause public booking link upon successful payment capture
          await db.collection("businesses").doc(businessId).update({
            publicBookingStatus: "ACTIVE",
            publicBookingPauseReason: null,
            subscription_status: "active",
            subscriptionStatus: "ACTIVE",
            booking_quota_reached: false,
            updated_at: nowIso,
            updatedAt: nowIso,
          });
        }
      }
    }

    // -------------------------------------------------------------
    // EVENT: refund.created / refund.processed / refund.failed
    // -------------------------------------------------------------
    else if (
      event === "refund.created" ||
      event === "refund.processed" ||
      event === "refund.failed"
    ) {
      const refund = payload.payload?.refund?.entity;
      const refundId = refund?.id || null;
      const paymentId = refund?.payment_id || null;
      const rawRzpStatus =
        event === "refund.processed"
          ? "processed"
          : event === "refund.failed"
          ? "failed"
          : refund?.status || "created";

      if (paymentId) {
        const autoSnap = await db
          .collection("autopay_verifications")
          .where("verification_payment_ref", "==", paymentId)
          .limit(1)
          .get();
        const existingAuto = !autoSnap.empty ? autoSnap.docs[0].data() : null;

        const outcome = await recordVerificationRefundOutcome({
          db,
          paymentId,
          businessId: existingAuto?.business_id || refund?.notes?.businessId || null,
          userId: existingAuto?.user_id || refund?.notes?.userId || null,
          subscriptionId: existingAuto?.authorization_ref || null,
          refundResult:
            event === "refund.failed"
              ? null
              : { id: refundId, status: rawRzpStatus, speed_processed: refund?.speed_processed },
          errorMessage:
            event === "refund.failed"
              ? refund?.error_description || "Razorpay reported refund.failed"
              : null,
        });

        await syncVerificationAndRefundRecords({
          db,
          paymentId,
          userId: existingAuto?.user_id || refund?.notes?.userId || null,
          businessId: existingAuto?.business_id || refund?.notes?.businessId || null,
          paymentVerified: true,
          refundId,
          refundStatusRaw: rawRzpStatus,
          refundError:
            event === "refund.failed"
              ? refund?.error_description || "Razorpay reported refund.failed"
              : null,
        }).catch(() => {});

        let customerEmail = refund?.notes?.email || null;
        if (!customerEmail && existingAuto?.user_id) {
          const uDoc = await db.collection("users").doc(existingAuto.user_id).get();
          customerEmail = uDoc.data()?.email || null;
        }
        if (customerEmail) {
          if (outcome.code === "REFUND_COMPLETED") {
            sendLifecycleNotificationEmail({
              eventType: "REFUND_COMPLETED",
              customerEmail,
              paymentId,
              refundId: refundId || undefined,
            }).catch(() => {});
          } else if (outcome.code === "REFUND_FAILED") {
            sendLifecycleNotificationEmail({
              eventType: "REFUND_FAILED",
              customerEmail,
              paymentId,
              refundId: refundId || undefined,
              reason: refund?.error_description || undefined,
            }).catch(() => {});
          }
        }
      }
    }

    // -------------------------------------------------------------
    // EVENT: subscription.updated (Plan / Schedule / Mandate Change)
    // -------------------------------------------------------------
    else if (event === "subscription.updated") {
      const sub = payload.payload?.subscription?.entity;
      const subId = sub?.id;
      const businessId = sub?.notes?.businessId;
      if (subId) {
        await db.collection("subscriptions").doc(subId).set(
          {
            razorpay_plan_id: sub.plan_id || null,
            live_razorpay_status: sub.status || null,
            nextRenewalAt: sub.charge_at ? new Date(sub.charge_at * 1000).toISOString() : undefined,
            updated_at: nowIso,
          },
          { merge: true }
        );
      }
      if (businessId && sub?.charge_at) {
        const nextIso = new Date(sub.charge_at * 1000).toISOString();
        await db.collection("businesses").doc(businessId).set(
          {
            auto_debit_scheduled_at: nextIso,
            updated_at: nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }
    }

    // -------------------------------------------------------------
    // EVENT: subscription.resumed
    // -------------------------------------------------------------
    else if (event === "subscription.resumed") {
      const sub = payload.payload?.subscription?.entity;
      const businessId = sub?.notes?.businessId;
      if (businessId) {
        await db.collection("businesses").doc(businessId).set(
          {
            subscription_status: "active",
            subscriptionStatus: "ACTIVE",
            publicBookingStatus: "ACTIVE",
            publicBookingPauseReason: null,
            auto_debit_enabled: true,
            updated_at: nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }
    }

    // -------------------------------------------------------------
    // EVENT: qr_code.credited
    // -------------------------------------------------------------
    else if (event === "qr_code.credited") {
      const qr = payload.payload?.qr_code?.entity;
      const payment = payload.payload?.payment?.entity;
      if (qr?.id && payment?.id) {
        await db.collection("webhook_events").doc(`qr_${qr.id}_${payment.id}`).set({
          event_type: "qr_code.credited",
          qr_id: qr.id,
          payment_id: payment.id,
          amount: payment.amount ? payment.amount / 100 : 0,
          received_at: nowIso,
        });
      }
    }

    // -------------------------------------------------------------
    // EVENT: payment.failed
    // -------------------------------------------------------------
    else if (event === "payment.failed") {
      const payment = payload.payload?.payment?.entity;
      const paymentId = payment?.id;
      const notes = payment?.notes || {};
      const businessId = notes.businessId;

      if (businessId && paymentId) {
        await db.collection("payments").add({
          business_id: businessId,
          user_id: notes.userId || null,
          payment_id: paymentId,
          amount: payment?.amount ? payment.amount / 100 : 0,
          currency: payment?.currency || "INR",
          status: "FAILED",
          error_code: payment?.error_code || null,
          error_description: payment?.error_description || "Payment authorization failed",
          created_at: nowIso,
        });

        // If a new user's ₹2 AutoPay verification transaction failed after capture/authorization, trigger ₹2-only instant refund
        if (
          Number(payment?.amount || 0) === VERIFICATION_TOKEN_PAISE &&
          notes.isTrial === "true" &&
          notes.isOldUser !== "true" &&
          notes.record_type !== "SUBSCRIPTION_PAYMENT"
        ) {
          refundRazorpayPayment({
            paymentId,
            amountInPaise: VERIFICATION_TOKEN_PAISE,
            autopayVerificationOnly: true,
            verifiedSubscriptionId: payment?.subscription_id || notes.subscriptionId || undefined,
            notes: {
              reason: "Failed AutoPay setup ₹2 verification automatic refund (new user only)",
              businessId: businessId || "",
              userId: notes.userId || "",
            },
          }).catch(() => {});
        }

        // If recurring renewal debit failed outside the 7-day trial, pause public booking link
        if (payment?.subscription_id || notes.subscriptionId || notes.record_type === "SUBSCRIPTION_PAYMENT") {
          const bDocSnap = await db.collection("businesses").doc(businessId).get().catch(() => null);
          const bData = bDocSnap?.exists ? bDocSnap.data() || {} : {};
          const trialEnd = bData.trial_ends_at || notes.trialEndAt;
          const inActiveTrial = Boolean(
            (bData.is_trial === true || notes.isTrial === "true") &&
              trialEnd &&
              new Date(trialEnd) > now
          );
          if (!inActiveTrial) {
            const subSettings = await getSubscriptionSettings(db);
            const curRetry = (Number(bData?.retryCount) || 0) + 1;
            const existingGraceEnd = bData?.gracePeriodEndsAt || null;
            const computedGraceEnd = existingGraceEnd || new Date(Date.now() + subSettings.gracePeriodDays * 86400 * 1000).toISOString();
            const stillInGrace =
              subSettings.gracePeriodDays > 0 &&
              curRetry <= subSettings.retryMaxAttempts &&
              computedGraceEnd > nowIso;

            if (stillInGrace) {
              await db.collection("businesses").doc(businessId).set({
                subscription_status: "past_due",
                subscriptionStatus: "PAST_DUE",
                retryCount: curRetry,
                gracePeriodEndsAt: computedGraceEnd,
                updated_at: nowIso,
                updatedAt: nowIso,
              }, { merge: true });
            } else {
              await db.collection("businesses").doc(businessId).update({
                publicBookingStatus: "PAUSED",
                publicBookingPauseReason: "RENEWAL_PAYMENT_FAILED",
                subscription_status: "payment_failed",
                subscriptionStatus: "PAYMENT_FAILED",
                updated_at: nowIso,
                updatedAt: nowIso,
              });
            }
          }
        }

        const failEmail = payment?.email || notes.email;
        if (failEmail) {
          sendLifecycleNotificationEmail({
            eventType: "RECURRING_PAYMENT_FAILED",
            customerEmail: failEmail,
            amountRupees: payment?.amount ? payment.amount / 100 : undefined,
            paymentId,
            reason: payment?.error_description || undefined,
          }).catch(() => {});
        }
      }
    }

    // Optional server reconciliation with Razorpay API
    const subId = payload.payload?.subscription?.entity?.id;
    if (subId && config.keySecret && !config.keySecret.includes("placeholder")) {
      try {
        await fetchRazorpaySubscription(subId);
      } catch (recErr: any) {
        console.warn("Reconciliation fetch notice:", recErr.message);
      }
    }

    return NextResponse.json({
      received: true,
      event,
      eventId,
      status: "processed",
    });
  } catch (err: any) {
    console.error("Razorpay webhook processing error:", err);
    return NextResponse.json(
      { error: "Webhook processing error", details: err.message },
      { status: 500 }
    );
  }
}
