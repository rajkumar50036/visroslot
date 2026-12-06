import { NextRequest, NextResponse } from "next/server";
import { VISRO_PLANS, calculateUpgradePrice } from "@/lib/subscription/quota";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import {
  getRazorpayServerConfig,
  getRazorpayPlanId,
  createRazorpaySubscription,
  createRazorpayOrder,
  fetchRazorpaySubscription,
  getOrCreateRazorpayCustomer,
} from "@/lib/subscription/razorpayServer";
import {
  BILLING_FLOW_VERSION,
  VERIFICATION_TOKEN_PAISE,
  VERIFICATION_TOKEN_RUPEES,
  buildConsentStatementText,
  checkTrialEligibility,
  classifyCustomerForSubscription,
  getSubscriptionSettings,
  resolveDynamicPlanPricing,
  resolveTrustedPlanPricing,
  saveBillingConsent,
} from "@/lib/subscription/autopayLifecycle";

/**
 * VISROSLOT Server-Side Subscription & Order Initialization
 * Supports:
 * 1. Eligible new customers: 7-day free trial via Razorpay Subscription + ₹2 refundable AutoPay verification.
 * 2. Existing / returning customers: Direct server-validated plan checkout without charging ₹2 again.
 * 3. Session recovery: Reuses open pending checkout session if the browser reloads or drops.
 */
export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "sub_create_order",
      req,
      limit: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many payment attempts. Please wait a minute." }, { status: 429 });
    }

    const body = await req.json();
    const {
      businessId,
      userId,
      plan = "professional",
      cycle = "monthly",
      trial = false,
      directPayment = false,
      consentAccepted,
      consentText,
      customerEmail,
      customerPhone,
      customerName,
      flowPhase,
      verificationPaymentId,
      reauthorizeMandate = false,
      allowPlanSwitch = false,
    } = body;

    const { db, isConfigured } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json(
        { error: "Authentication session required before creating a subscription." },
        { status: 401 }
      );
    }

    if (userId && userId !== authUser.uid && !authUser.isPlatformOwner) {
      return NextResponse.json(
        { error: "Forbidden: Cannot create subscription orders on behalf of another user." },
        { status: 403 }
      );
    }

    const authenticatedUserId = authUser.uid;
    if (!businessId && !authenticatedUserId) {
      return NextResponse.json({ error: "Missing businessId parameter." }, { status: 400 });
    }

    const pricing = resolveTrustedPlanPricing(plan, cycle);
    const targetPlan = pricing.planId;
    const billingCycle = pricing.cycle;
    const planRecurringPrice = pricing.amountInRupees;

    const trialStartAtEpoch = Math.floor(Date.now() / 1000);
    const trialEndAtEpoch = trialStartAtEpoch + 7 * 86400;
    const trialStartIso = new Date(trialStartAtEpoch * 1000).toISOString();
    const trialEndIso = new Date(trialEndAtEpoch * 1000).toISOString();

    // 1. Resolve contact info for identity / eligibility verification
    let resolvedEmail: string | null = customerEmail || null;
    let resolvedPhone: string | null = customerPhone || null;
    let resolvedName: string | null = null;
    let existingBusData: any = null;

    if (db && isConfigured) {
      try {
        if (authenticatedUserId) {
          const uDoc = await db.collection("users").doc(authenticatedUserId).get();
          if (uDoc.exists) {
            const uData = uDoc.data() || {};
            resolvedName = uData.displayName || uData.name || null;
            resolvedEmail = resolvedEmail || uData.email || null;
            resolvedPhone =
              resolvedPhone ||
              uData.phone ||
              uData.mobile ||
              uData.phoneNumber ||
              uData.whatsapp ||
              null;
          }
        }
        if (businessId && !businessId.startsWith("pending_")) {
          const bDoc = await db.collection("businesses").doc(businessId).get();
          if (bDoc.exists) {
            existingBusData = bDoc.data() || {};
            if (existingBusData.owner_id && existingBusData.owner_id !== authenticatedUserId) {
              return NextResponse.json(
                { error: "Forbidden: You do not own this business workspace." },
                { status: 403 }
              );
            }
            resolvedName = existingBusData.name || resolvedName;
            resolvedEmail = resolvedEmail || existingBusData.owner_email || existingBusData.email || null;
            resolvedPhone =
              resolvedPhone ||
              existingBusData.phone ||
              existingBusData.whatsapp ||
              existingBusData.owner_phone ||
              null;
          }
        }
      } catch (lookupErr) {
        console.warn("Contact/business lookup warning:", lookupErr);
      }
    }

    const rawDigits = String(resolvedPhone || "").replace(/\D/g, "");
    const normalizedContact =
      rawDigits.length >= 10 ? `+91${rawDigits.slice(-10)}` : "";

    // 2. Duplicate Active Subscription Guard
    if (db && isConfigured) {
      try {
        let activeSubData: any = null;
        if (businessId && !businessId.startsWith("pending_")) {
          const subSnap = await db
            .collection("subscriptions")
            .where("business_id", "==", businessId)
            .where("status", "in", ["active", "ACTIVE", "TRIALING", "trialing"])
            .limit(1)
            .get();
          if (!subSnap.empty) activeSubData = subSnap.docs[0].data();
        }
        if (!activeSubData && authenticatedUserId) {
          const userSubSnap = await db
            .collection("subscriptions")
            .where("user_id", "==", authenticatedUserId)
            .where("status", "in", ["active", "ACTIVE", "TRIALING", "trialing"])
            .limit(1)
            .get();
          if (!userSubSnap.empty) activeSubData = userSubSnap.docs[0].data();
        }

        if (activeSubData) {
          const exp = activeSubData.expires_at ? new Date(activeSubData.expires_at) : null;
          const isValid = !exp || exp > new Date();
          const currentPlan = activeSubData.plan || activeSubData.plan_id;
          const isUpgrading = currentPlan === "professional" && targetPlan === "business";
          const hasSubPaymentProof = Boolean(
            activeSubData.payment_verification_status === "verified" ||
              activeSubData.razorpay_payment_id ||
              activeSubData.razorpay_subscription_id ||
              Number(activeSubData.paid_amount || 0) >= 499
          );
          const isQuotaPausedOnStarter = Boolean(
            currentPlan === "professional" &&
              (existingBusData?.booking_quota_reached === true ||
                String(existingBusData?.publicBookingPauseReason || "").toUpperCase() === "QUOTA_EXCEEDED")
          );

          if (
            isValid &&
            hasSubPaymentProof &&
            !isQuotaPausedOnStarter &&
            !isUpgrading &&
            !activeSubData.cancel_at_cycle_end &&
            !allowPlanSwitch &&
            !reauthorizeMandate
          ) {
            if (businessId && !businessId.startsWith("pending_")) {
              const isBizTier = currentPlan === "business";
              await db
                .collection("businesses")
                .doc(businessId)
                .set(
                  {
                    plan: isBizTier ? "business" : "professional",
                    is_unlimited: isBizTier,
                    max_staff: isBizTier ? 10 : 3,
                    booking_quota: isBizTier ? null : 300,
                    advanced_analytics_unlocked: isBizTier,
                    payment_verified: true,
                    paymentVerified: true,
                    sharing_link_unlocked: true,
                    sharingLinkUnlocked: true,
                    publicBookingStatus: "ACTIVE",
                    publicBookingPauseReason: null,
                    subscription_status: "active",
                    subscriptionStatus: "ACTIVE",
                    updated_at: new Date().toISOString(),
                  },
                  { merge: true }
                )
                .catch(() => {});
            }
            return NextResponse.json({
              success: true,
              alreadySubscribed: true,
              unlocked: true,
              message: "Payment verified on backend! Your subscription and public booking link are active.",
              subscription: {
                plan: currentPlan,
                status: activeSubData.status,
                expires_at: activeSubData.expires_at,
              },
            });
          }
        }
      } catch (dupErr) {
        console.warn("Duplicate subscription check warning:", dupErr);
      }
    }

    // 3. Strictly Evaluate Trial Eligibility (New Customers Only, Existing Customers Preserved)
    const eligibility = await checkTrialEligibility({
      db: db && isConfigured ? db : null,
      userId: authenticatedUserId,
      businessId: businessId || null,
      email: resolvedEmail,
      phone: resolvedPhone,
    });

    const isOldUser = eligibility.isExistingCustomer || !eligibility.eligible;
    const requestedTrial = Boolean(trial) && !directPayment;
    const effectiveTrial = requestedTrial && eligibility.eligible;

    // 4. Require explicit unchecked-by-default consent before initializing AutoPay trial
    if (effectiveTrial && consentAccepted === false) {
      return NextResponse.json(
        {
          error:
            "Explicit customer consent is required before authorizing recurring UPI AutoPay payments.",
        },
        { status: 400 }
      );
    }

    if (effectiveTrial && consentAccepted === true && db && isConfigured) {
      await saveBillingConsent({
        db,
        userId: authenticatedUserId,
        businessId: businessId || null,
        planId: targetPlan,
        cycle: billingCycle,
        amountRupees: planRecurringPrice,
        consentText: consentText || buildConsentStatementText(planRecurringPrice, billingCycle),
        accepted: true,
        userAgent: req.headers.get("user-agent"),
      }).catch((e) => console.warn("Consent save notice:", e.message));
    }

    // 5. Server-Calculated Amount (Never Trust Client Amount)
    let amountInRupees = effectiveTrial ? VERIFICATION_TOKEN_RUPEES : planRecurringPrice;
    let isUpgrade = false;
    let creditApplied = 0;

    if (!effectiveTrial && db && isConfigured && targetPlan === "business") {
      try {
        const subQueries: Promise<any>[] = [];
        if (businessId && !businessId.startsWith("pending_")) {
          subQueries.push(
            db.collection("subscriptions").where("business_id", "==", businessId).where("status", "in", ["active", "ACTIVE"]).get().catch(() => ({ docs: [] }))
          );
        }
        if (authenticatedUserId) {
          subQueries.push(
            db.collection("subscriptions").where("user_id", "==", authenticatedUserId).where("status", "in", ["active", "ACTIVE"]).get().catch(() => ({ docs: [] }))
          );
        }
        const snaps = await Promise.all(subQueries);
        const docs = snaps.flatMap((s) => s?.docs || []);

        if (docs.length > 0) {
          const curData = docs[0].data();
          const curExp = curData.expires_at ? new Date(curData.expires_at) : null;
          const isUnexpiredActive =
            (!curExp || curExp > new Date()) &&
            !curData.is_trial &&
            !curData.cancel_at_cycle_end;
          if (isUnexpiredActive) {
            const curPlan = curData.plan || curData.plan_id || "professional";
            const curCycle = curData.billing_period || curData.billing_cycle || "monthly";

            const upgradeCalc = calculateUpgradePrice(curPlan, "business", billingCycle, curCycle);
            if (upgradeCalc.isUpgrade) {
              isUpgrade = true;
              creditApplied = upgradeCalc.creditApplied;
              amountInRupees = upgradeCalc.finalAmountToPay;
            }
          }
        }
      } catch (upgErr) {
        console.warn("Upgrade calculation fallback:", upgErr);
      }
    }

    const amountInPaise = effectiveTrial
      ? VERIFICATION_TOKEN_PAISE
      : Math.round(amountInRupees * 100);

    const config = getRazorpayServerConfig();
    if (!config.keySecret || config.keySecret.includes("placeholder") || !config.keyId) {
      return NextResponse.json(
        { error: "Razorpay live API credentials are not configured on the server." },
        { status: 503 }
      );
    }

    const keyId = config.keyId;

    // 2-Step Separate Verification + AutoPay Authorization Flow
    if (flowPhase === "VERIFICATION_2RS" || flowPhase === "AUTOPAY_AUTHORIZATION") {
      const subSettings = await getSubscriptionSettings(db);
      const dynPricing = resolveDynamicPlanPricing(plan, cycle, subSettings);
      const classification = await classifyCustomerForSubscription({
        db,
        userId: authenticatedUserId,
        businessId,
        email: authUser.email || customerEmail || null,
        phone: customerPhone || null,
        requestedPlan: plan,
        requestedCycle: cycle,
      });

      if (classification.hasActiveSubscription && !allowPlanSwitch && !reauthorizeMandate) {
        return NextResponse.json(
          {
            error:
              "An active subscription is already running on your account. Please use Upgrade, Downgrade, or Update Payment Details instead.",
            existingActive: true,
            classification,
          },
          { status: 409 }
        );
      }

      if (flowPhase === "VERIFICATION_2RS") {
        if (!classification.trialEligible || !subSettings.trialEnabled) {
          return NextResponse.json(
            {
              error:
                classification.eligibilityReason ||
                "Free trial is only available to eligible new customers. Please proceed with monthly billing.",
              trialEligible: false,
              isExistingCustomer: true,
              classification,
            },
            { status: 409 }
          );
        }

        let razorpayCustomerId: string | null = classification.razorpayCustomerId || null;
        if (!razorpayCustomerId) {
          try {
            const cust = await getOrCreateRazorpayCustomer({
              name: customerName || authUser.email || "VISRO Customer",
              email: authUser.email || customerEmail || undefined,
              contact: customerPhone || undefined,
              notes: { userId: authenticatedUserId, businessId: businessId || "" },
            });
            if (cust?.id) {
              razorpayCustomerId = cust.id;
              if (db && isConfigured) {
                await db.collection("users").doc(authenticatedUserId).set(
                  { razorpayCustomerId: cust.id, updatedAt: new Date().toISOString() },
                  { merge: true }
                ).catch(() => {});
              }
            }
          } catch {
            // Non-blocking customer pre-create; Step 2 ensures Razorpay customer exists
          }
        }

        const rzpOrder = await createRazorpayOrder({
          amountInPaise: VERIFICATION_TOKEN_PAISE,
          currency: "INR",
          receipt: `vis2rs_${String(authenticatedUserId).slice(0, 10)}_${Date.now()}`,
          notes: {
            type: "VISRO_2RS_VERIFICATION",
            flowPhase: "VERIFICATION_2RS",
            autoRefundToken: "true",
            businessId: businessId || "",
            userId: authenticatedUserId,
            plan: dynPricing.planId,
            cycle: dynPricing.cycle,
            flowVersion: BILLING_FLOW_VERSION,
          },
        });

        if (db && isConfigured) {
          await db.collection("checkout_sessions").doc(rzpOrder.id).set({
            id: rzpOrder.id,
            flowPhase: "VERIFICATION_2RS",
            user_id: authenticatedUserId,
            business_id: businessId || null,
            plan: dynPricing.planId,
            cycle: dynPricing.cycle,
            amountInPaise: VERIFICATION_TOKEN_PAISE,
            razorpayCustomerId,
            status: "CREATED_2RS_VERIFICATION",
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });
        }

        return NextResponse.json({
          success: true,
          flowPhase: "VERIFICATION_2RS",
          mode: "VERIFICATION_2RS",
          keyId,
          orderId: rzpOrder.id,
          amountInPaise: VERIFICATION_TOKEN_PAISE,
          amountRupees: VERIFICATION_TOKEN_RUPEES,
          currency: "INR",
          razorpayCustomerId,
          classification,
        });
      }

      // flowPhase === "AUTOPAY_AUTHORIZATION"
      if (!subSettings.autoPayEnabled && !reauthorizeMandate) {
        return NextResponse.json(
          { error: "New AutoPay enrollments are temporarily paused by the platform owner." },
          { status: 403 }
        );
      }

      if (!consentAccepted) {
        return NextResponse.json(
          { error: "Explicit customer authorization consent is required before setting up monthly AutoPay." },
          { status: 400 }
        );
      }

      const isNewTrialAutoPay = classification.trialEligible && subSettings.trialEnabled;
      let resolvedVpId: string | null =
        typeof verificationPaymentId === "string" && verificationPaymentId.trim()
          ? verificationPaymentId.trim()
          : classification.latestVerification?.payment_id || null;

      if (isNewTrialAutoPay) {
        let verifiedVpFound = classification.hasUnusedVerified2Rs;
        if (!verifiedVpFound && resolvedVpId && db && isConfigured) {
          const vpDoc = await db.collection("verification_payments").doc(resolvedVpId).get().catch(() => null);
          const vpData = vpDoc?.exists ? vpDoc.data() : null;
          if (
            vpData &&
            vpData.user_id === authenticatedUserId &&
            String(vpData.payment_status || "").toUpperCase() === "VERIFIED" &&
            vpData.trial_consumed !== true
          ) {
            verifiedVpFound = true;
          }
        }
        if (!verifiedVpFound) {
          return NextResponse.json(
            {
              error: "Please complete the ₹2 verification payment first before authorizing monthly AutoPay.",
              requiresVerification2Rs: true,
            },
            { status: 400 }
          );
        }
      }

      let razorpayCustomerId: string | null = classification.razorpayCustomerId || null;
      if (!razorpayCustomerId) {
        try {
          const cust = await getOrCreateRazorpayCustomer({
            name: customerName || authUser.email || "VISRO Customer",
            email: authUser.email || customerEmail || undefined,
            contact: customerPhone || undefined,
            notes: { userId: authenticatedUserId, businessId: businessId || "" },
          });
          if (cust?.id) {
            razorpayCustomerId = cust.id;
            if (db && isConfigured) {
              await db.collection("users").doc(authenticatedUserId).set(
                { razorpayCustomerId: cust.id, updatedAt: new Date().toISOString() },
                { merge: true }
              ).catch(() => {});
            }
          }
        } catch (custErr: any) {
          console.warn("[AutoPay Customer Lookup Warning]:", custErr?.message);
        }
      }

      const trustedPlanId = getRazorpayPlanId(dynPricing.planId, dynPricing.cycle);
      if (!trustedPlanId) {
        return NextResponse.json(
          { error: `Razorpay subscription plan ID is not configured for ${dynPricing.displayName} (${dynPricing.cycle}).` },
          { status: 503 }
        );
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const startAtSec = isNewTrialAutoPay ? nowSec + subSettings.trialDurationDays * 86400 : undefined;
      const firstBillingIso = startAtSec
        ? new Date(startAtSec * 1000).toISOString()
        : new Date().toISOString();

      const rzpSub = await createRazorpaySubscription({
        planId: trustedPlanId,
        customerId: razorpayCustomerId || undefined,
        totalCount: dynPricing.cycle === "yearly" ? 10 : 60,
        startAt: startAtSec,
        notes: {
          businessId: businessId || "",
          userId: authenticatedUserId,
          plan: dynPricing.planId,
          cycle: dynPricing.cycle,
          flowPhase: "AUTOPAY_AUTHORIZATION",
          flowVersion: BILLING_FLOW_VERSION,
          isTrial: isNewTrialAutoPay ? "true" : "false",
          verificationPaymentId: resolvedVpId || "",
          razorpayCustomerId: razorpayCustomerId || "",
        },
      });

      const resolvedConsentText =
        consentText || buildConsentStatementText(dynPricing.amountInRupees, dynPricing.cycle);

      await saveBillingConsent({
        db: isConfigured ? db : null,
        businessId: businessId || null,
        userId: authenticatedUserId,
        planId: dynPricing.planId,
        cycle: dynPricing.cycle,
        amountRupees: dynPricing.amountInRupees,
        consentText: resolvedConsentText,
        accepted: true,
        userAgent: req.headers.get("user-agent") || undefined,
      }).catch(() => {});

      if (db && isConfigured) {
        const nowIso = new Date().toISOString();
        await db.collection("subscriptions").doc(rzpSub.id).set(
          {
            id: rzpSub.id,
            razorpay_subscription_id: rzpSub.id,
            razorpay_plan_id: trustedPlanId,
            razorpay_customer_id: razorpayCustomerId,
            short_url: rzpSub.short_url || null,
            business_id: businessId || null,
            user_id: authenticatedUserId,
            uid: authenticatedUserId,
            plan_id: dynPricing.planId,
            plan_name: dynPricing.displayName,
            billing_cycle: dynPricing.cycle,
            recurring_amount_rupees: dynPricing.amountInRupees,
            is_trial: isNewTrialAutoPay,
            trial_days: isNewTrialAutoPay ? subSettings.trialDurationDays : 0,
            verification_payment_id: resolvedVpId || null,
            status: "PENDING_AUTHORIZATION",
            subscriptionStatus: "PENDING_AUTHORIZATION",
            mandateStatus: "PENDING",
            firstBillingDate: firstBillingIso,
            flowVersion: BILLING_FLOW_VERSION,
            created_at: nowIso,
            updated_at: nowIso,
          },
          { merge: true }
        );
      }

      return NextResponse.json({
        success: true,
        flowPhase: "AUTOPAY_AUTHORIZATION",
        mode: isNewTrialAutoPay ? "TRIAL_AUTOPAY_SETUP" : "EXISTING_MONTHLY_AUTOPAY",
        keyId,
        subscriptionId: rzpSub.id,
        shortUrl: rzpSub.short_url || null,
        razorpayCustomerId,
        trialEligible: isNewTrialAutoPay,
        trialDurationDays: isNewTrialAutoPay ? subSettings.trialDurationDays : 0,
        firstBillingDate: firstBillingIso,
        recurringAmountRupees: dynPricing.amountInRupees,
        verificationPaymentId: resolvedVpId,
        classification,
      });
    }
    const trustedPlanId = getRazorpayPlanId(targetPlan, billingCycle);
    let razorpaySubscriptionId: string | null = null;
    let razorpayShortUrl: string | null = null;
    let razorpayOrderId: string | null = null;
    let recoveredSession = false;

    // 6. Session Recovery Check (Resume unfinished checkout cleanly after reload/disconnect)
    const sessionDocId = `chk_${authenticatedUserId}_${targetPlan}_${billingCycle}_${effectiveTrial ? "trial" : "direct"}`;
    if (db && isConfigured) {
      try {
        const prevSession = await db.collection("checkout_sessions").doc(sessionDocId).get();
        if (prevSession.exists) {
          const sd = prevSession.data() || {};
          const ageMs = Date.now() - new Date(sd.created_at || 0).getTime();
          if (ageMs < 6 * 3600 * 1000 && sd.status === "CREATED" && sd.subscriptionId) {
            const liveSub = await fetchRazorpaySubscription(sd.subscriptionId).catch(() => null);
            if (liveSub && liveSub.status === "created") {
              razorpaySubscriptionId = liveSub.id;
              razorpayShortUrl = liveSub.short_url || sd.shortUrl || null;
              recoveredSession = true;
            }
          }
        }
      } catch (recErr) {
        console.warn("Checkout session recovery check notice:", recErr);
      }
    }

    // 7. Create Razorpay Subscription for AutoPay 7-Day Free Trial (with exact ₹2 addon)
    if (effectiveTrial && trustedPlanId && !razorpaySubscriptionId) {
      try {
        const trialStartSec = Math.floor(Date.now() / 1000);
        const trialEndSec = trialStartSec + 7 * 86400;

        const rzpSub = await createRazorpaySubscription({
          planId: trustedPlanId,
          totalCount: billingCycle === "yearly" ? 10 : 60,
          startAt: trialEndSec,
          addons: [
            {
              item: {
                name: "VISROSLOT AutoPay Mandate Verification",
                amount: VERIFICATION_TOKEN_PAISE,
                currency: "INR",
              },
            },
          ],
          notes: {
            businessId: businessId || "",
            userId: authenticatedUserId,
            plan: targetPlan,
            cycle: billingCycle,
            saas: "VISROSLOT",
            billingFlowVersion: BILLING_FLOW_VERSION,
            isTrial: "true",
            isOldUser: "false",
            trialEndAt: trialEndIso,
            mandateTokenAmount: String(VERIFICATION_TOKEN_RUPEES),
            autoRefundToken: "true",
          },
        });
        razorpaySubscriptionId = rzpSub.id;
        razorpayShortUrl = rzpSub.short_url || null;
      } catch (subErr: any) {
        console.warn("Razorpay Subscription API error:", subErr.message);
      }
    }

    // 8. If direct paid plan or subscription API fallback, create official Razorpay Order
    if (!razorpaySubscriptionId) {
      const rzpOrder = await createRazorpayOrder({
        amountInPaise,
        currency: "INR",
        receipt: `vis_${String(businessId || authenticatedUserId).slice(0, 12)}_${Date.now()}`,
        notes: {
          businessId: businessId || "",
          userId: authenticatedUserId,
          plan: targetPlan,
          cycle: billingCycle,
          billingFlowVersion: effectiveTrial ? BILLING_FLOW_VERSION : eligibility.flowVersion,
          isTrial: effectiveTrial ? "true" : "false",
          isOldUser: isOldUser ? "true" : "false",
          isUpgrade: isUpgrade ? "true" : "false",
          creditApplied: String(creditApplied),
          mandateTokenAmount: effectiveTrial ? String(VERIFICATION_TOKEN_RUPEES) : "0",
        },
      });
      razorpayOrderId = rzpOrder.id;
    }

    const nowIso = new Date().toISOString();

    // Persist recoverable checkout session & pending subscription record
    const sessionRecord = {
      id: sessionDocId,
      user_id: authenticatedUserId,
      business_id: businessId || null,
      plan: targetPlan,
      cycle: billingCycle,
      isTrial: effectiveTrial,
      isOldUser,
      billing_flow_version: effectiveTrial ? BILLING_FLOW_VERSION : eligibility.flowVersion,
      subscriptionId: razorpaySubscriptionId,
      orderId: razorpayOrderId,
      shortUrl: razorpayShortUrl,
      amountInPaise,
      amountInRupees,
      recurringAmount: planRecurringPrice,
      status: "CREATED",
      trialStartAt: effectiveTrial ? trialStartIso : null,
      trialEndAt: effectiveTrial ? trialEndIso : null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (db && isConfigured) {
      await db.collection("checkout_sessions").doc(sessionDocId).set(sessionRecord, { merge: true });

      const draftSubId = razorpaySubscriptionId || razorpayOrderId;
      if (draftSubId) {
        await db
          .collection("subscriptions")
          .doc(draftSubId)
          .set(
            {
              user_id: authenticatedUserId,
              uid: authenticatedUserId,
              business_id: businessId || null,
              businessId: businessId || null,
              plan: targetPlan,
              plan_id: targetPlan,
              billing_cycle: billingCycle,
              billing_period: billingCycle,
              razorpay_subscription_id: razorpaySubscriptionId,
              razorpaySubscriptionId: razorpaySubscriptionId,
              order_id: razorpayOrderId,
              status: "PENDING_AUTHORIZATION",
              subscriptionStatus: "PENDING_AUTHORIZATION",
              mandateStatus: "PENDING",
              is_trial: effectiveTrial,
              billing_flow_version: effectiveTrial ? BILLING_FLOW_VERSION : eligibility.flowVersion,
              amount: planRecurringPrice,
              currency: "INR",
              created_at: nowIso,
              updated_at: nowIso,
            },
            { merge: true }
          )
          .catch(() => {});
      }
    }

    return NextResponse.json({
      success: true,
      keyId,
      subscriptionId: razorpaySubscriptionId,
      shortUrl: razorpayShortUrl,
      orderId: razorpayOrderId,
      // Explicitly report merchant QR AutoPay status rather than generating a misleading non-mandate QR
      qrCodeId: null,
      qrImageUrl: null,
      qrAutoPaySupported: false,
      mandateFlow: effectiveTrial ? "RAZORPAY_SUBSCRIPTION_AUTOPAY" : "RAZORPAY_DIRECT_ORDER",
      recoveredSession,
      billingFlowVersion: effectiveTrial ? BILLING_FLOW_VERSION : eligibility.flowVersion,
      eligibilityReason: eligibility.reason,
      planId: trustedPlanId || null,
      amount: amountInPaise,
      amountInRupees,
      recurringAmount: planRecurringPrice,
      verificationTokenAmount: effectiveTrial ? VERIFICATION_TOKEN_RUPEES : 0,
      currency: "INR",
      plan: targetPlan,
      cycle: billingCycle,
      userId: authenticatedUserId,
      isUpgrade,
      creditApplied,
      isTrial: effectiveTrial,
      isOldUser,
      trialDays: effectiveTrial ? 7 : 0,
      trialStartAt: effectiveTrial ? trialStartIso : null,
      trialEndAt: effectiveTrial ? trialEndIso : null,
      trialAppointmentLimit: 10,
      planConfig: VISRO_PLANS[targetPlan],
      isRecurringMandate: Boolean(razorpaySubscriptionId),
      prefill: {
        name: resolvedName || "VISROSLOT Business Owner",
        email: resolvedEmail || "",
        contact: normalizedContact,
      },
      mandateDisclosure: effectiveTrial
        ? `7-day free trial via AutoPay. ₹${planRecurringPrice}/${billingCycle} begins after your 7-day free trial unless cancelled.`
        : `Direct Plan Activation: Immediate payment of ₹${amountInRupees} for ${pricing.displayName} (${billingCycle}).`,
    });
  } catch (err: any) {
    console.error("Subscription checkout initialization error:", err);
    return NextResponse.json(
      {
        error: "Failed to initialize subscription checkout",
        details: err.message,
      },
      { status: 500 }
    );
  }
}
