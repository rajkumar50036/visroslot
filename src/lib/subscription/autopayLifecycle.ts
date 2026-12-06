import crypto from "crypto";
import {
  callRazorpayApi,
  fetchRazorpaySubscription,
  getRazorpayServerConfig,
} from "./razorpayServer";

/**
 * VISROSLOT — Production AutoPay, ₹2 Verification Refund & Trial Eligibility Engine
 * Shared pure + Firestore-compatible primitives for server routes and tests.
 */

export const BILLING_FLOW_VERSION = "v2_autopay_2rs" as const;
export const LEGACY_FLOW_VERSION = "v1_legacy" as const;
export const VERIFICATION_TOKEN_PAISE = 200; // Strictly ₹2.00
export const VERIFICATION_TOKEN_RUPEES = 2;
export const TRIAL_DURATION_DAYS = 7;

export type CanonicalPlanId = "professional" | "business";
export type BillingCycle = "monthly" | "yearly";

export type RefundStatusCode =
  | "VERIFICATION_PAYMENT_SUCCESSFUL"
  | "REFUND_INITIATED"
  | "REFUND_PROCESSING"
  | "REFUND_COMPLETED"
  | "REFUND_FAILED";

export type CanonicalRefundLabel =
  | "Verification Payment Successful"
  | "Refund Initiated"
  | "Refund Processing"
  | "Refund Processed"
  | "Refund Failed";

export interface TrustedPlanPricing {
  planId: CanonicalPlanId;
  displayName: string;
  cycle: BillingCycle;
  amountInRupees: number;
  amountInPaise: number;
  maxStaff: number;
  bookingQuota: number | "UNLIMITED";
}

const TRUSTED_PRICE_CATALOG: Record<
  CanonicalPlanId,
  {
    displayName: string;
    maxStaff: number;
    bookingQuota: number | "UNLIMITED";
    monthlyRupees: number;
    yearlyRupees: number;
  }
> = {
  professional: {
    displayName: "Starter (Professional)",
    maxStaff: 3,
    bookingQuota: 300,
    monthlyRupees: 499,
    yearlyRupees: 4990,
  },
  business: {
    displayName: "Premium (Business Suite)",
    maxStaff: 10,
    bookingQuota: "UNLIMITED",
    monthlyRupees: 999,
    yearlyRupees: 9990,
  },
};

/**
 * Resolves trusted server-side plan and exact INR paise pricing.
 * Never trusts client-submitted pricing or amounts.
 */
export function resolveTrustedPlanPricing(
  rawPlan?: string | null,
  rawCycle?: string | null
): TrustedPlanPricing {
  const normalizedPlan = String(rawPlan || "professional").toLowerCase().trim();
  const planId: CanonicalPlanId =
    normalizedPlan === "business" ||
    normalizedPlan === "premium" ||
    normalizedPlan.includes("999")
      ? "business"
      : "professional";

  const normalizedCycle = String(rawCycle || "monthly").toLowerCase().trim();
  const cycle: BillingCycle =
    normalizedCycle === "yearly" || normalizedCycle === "annual"
      ? "yearly"
      : "monthly";

  const entry = TRUSTED_PRICE_CATALOG[planId];
  const amountInRupees = cycle === "yearly" ? entry.yearlyRupees : entry.monthlyRupees;

  return {
    planId,
    displayName: entry.displayName,
    cycle,
    amountInRupees,
    amountInPaise: amountInRupees * 100,
    maxStaff: entry.maxStaff,
    bookingQuota: entry.bookingQuota,
  };
}

/**
 * Validates that a Razorpay payment entity matches expected currency and amount.
 */
export function validateRazorpayPaymentAmountAndCurrency(
  payment: { amount?: number; currency?: string; status?: string } | null | undefined,
  expectedAmountPaise: number
): { valid: boolean; reason?: string } {
  if (!payment) {
    return { valid: false, reason: "Payment record not returned by Razorpay." };
  }
  const currency = String(payment.currency || "").toUpperCase();
  if (currency !== "INR") {
    return { valid: false, reason: `Unsupported payment currency: ${currency || "UNKNOWN"}. Expected INR.` };
  }
  const actualAmount = Number(payment.amount || 0);
  if (actualAmount !== expectedAmountPaise) {
    return {
      valid: false,
      reason: `Payment amount mismatch: expected ${expectedAmountPaise} paise, got ${actualAmount} paise.`,
    };
  }
  const st = String(payment.status || "").toLowerCase();
  if (st !== "captured" && st !== "authorized") {
    return {
      valid: false,
      reason: `Payment not authorized or captured on Razorpay (status: ${st || "unknown"}).`,
    };
  }
  return { valid: true };
}

/**
 * Maps internal / Razorpay refund statuses to strict 4-state display model.
 */
export function normalizeRefundStatus(rawStatus?: string | null): {
  code: RefundStatusCode;
  label: CanonicalRefundLabel;
} {
  const s = String(rawStatus || "").toLowerCase().trim();
  if (s === "verification_payment_successful" || s === "payment_successful" || s === "verified") {
    return { code: "VERIFICATION_PAYMENT_SUCCESSFUL", label: "Verification Payment Successful" };
  }
  if (
    s === "processed" ||
    s === "refund_completed" ||
    s === "refund_processed" ||
    s === "completed"
  ) {
    return { code: "REFUND_COMPLETED", label: "Refund Processed" };
  }
  if (s === "failed" || s === "refund_failed" || s === "unsuccessful") {
    return { code: "REFUND_FAILED", label: "Refund Failed" };
  }
  if (s === "pending" || s === "processing" || s === "refund_processing" || s === "pending_settlement") {
    return { code: "REFUND_PROCESSING", label: "Refund Processing" };
  }
  return { code: "REFUND_INITIATED", label: "Refund Initiated" };
}

/**
 * Builds the exact legally explicit consent text shown to customers before AutoPay setup.
 */
export function buildConsentStatementText(amountRupees: number, cycle: BillingCycle): string {
  const periodWord = cycle === "yearly" ? "yearly" : "monthly";
  return `I authorize recurring ${periodWord} payments of ₹${amountRupees.toLocaleString(
    "en-IN"
  )} after my seven-day free trial. I understand that the ₹2 verification payment will be refunded, and I can cancel AutoPay through my subscription settings.`;
}

/**
 * Keyed privacy-compliant SHA-256 fingerprint for anti-duplicate-trial detection.
 * Stores zero raw PII (no plaintext email or phone number).
 */
export function computeEligibilityFingerprints(params: {
  userId?: string | null;
  email?: string | null;
  phone?: string | null;
  salt?: string;
}): Array<{ key: string; kind: "email" | "phone" | "uid" }> {
  const secretSalt =
    params.salt ||
    process.env.RAZORPAY_KEY_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY ||
    "visroslot_eligibility_v2";

  const results: Array<{ key: string; kind: "email" | "phone" | "uid" }> = [];
  const hmac = (prefix: string, val: string) =>
    crypto.createHmac("sha256", secretSalt).update(`${prefix}:${val}`).digest("hex").slice(0, 40);

  if (params.userId && params.userId.trim()) {
    results.push({ key: `uid_${hmac("uid", params.userId.trim())}`, kind: "uid" });
  }

  if (params.email && params.email.includes("@")) {
    const cleanEmail = params.email.trim().toLowerCase();
    results.push({ key: `em_${hmac("email", cleanEmail)}`, kind: "email" });
  }

  if (params.phone) {
    const digits = params.phone.replace(/\D/g, "");
    const tail10 = digits.length >= 10 ? digits.slice(-10) : digits;
    if (tail10.length >= 8) {
      results.push({ key: `ph_${hmac("phone", tail10)}`, kind: "phone" });
    }
  }

  return results;
}

export type DbLike = {
  collection(name: string): any;
};

export interface TrialEligibilityResult {
  eligible: boolean;
  isExistingCustomer: boolean;
  reason: string;
  flowVersion: typeof BILLING_FLOW_VERSION | typeof LEGACY_FLOW_VERSION;
  blockedBy?: string;
  uncertainIdentity?: boolean;
  requiresVerification?: boolean;
}

/**
 * Determines whether a user/business is strictly an eligible NEW customer for the
 * 7-day ₹2 refundable AutoPay trial, while safeguarding ALL existing customers.
 */
export async function checkTrialEligibility(params: {
  db: DbLike | null;
  userId?: string | null;
  businessId?: string | null;
  email?: string | null;
  phone?: string | null;
  allowActiveVerificationReuse?: boolean;
}): Promise<TrialEligibilityResult> {
  const { db, userId, businessId, email, phone, allowActiveVerificationReuse } = params;
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const normalizedPhone = String(phone || "").replace(/\D/g, "");

  if (!db) {
    return {
      eligible: false,
      isExistingCustomer: false,
      reason: "Database unavailable for eligibility verification.",
      flowVersion: BILLING_FLOW_VERSION,
    };
  }

  try {
    // 1. Check existing business status first (never disturb existing customers)
    if (businessId && !businessId.startsWith("pending_")) {
      const busDoc = await db.collection("businesses").doc(businessId).get();
      if (busDoc.exists) {
        const b = busDoc.data() || {};
        const bStatus = String(b.subscription_status || b.subscriptionStatus || "").toUpperCase();
        if (b.lifetime_free) {
          return {
            eligible: false,
            isExistingCustomer: true,
            reason: "Existing founder/lifetime business account preserved without changes.",
            flowVersion: b.billing_flow_version || LEGACY_FLOW_VERSION,
            blockedBy: "lifetime_free",
          };
        }
        if (
          bStatus === "ACTIVE" ||
          bStatus === "TRIALING" ||
          bStatus === "CANCELLED" ||
          bStatus === "EXPIRED" ||
          bStatus === "HALTED" ||
          b.payment_verified === true
        ) {
          return {
            eligible: false,
            isExistingCustomer: true,
            reason: "Existing customer record detected; direct plan renewal applies without ₹2 trial flow.",
            flowVersion: b.billing_flow_version || LEGACY_FLOW_VERSION,
            blockedBy: "existing_business_subscription",
          };
        }
      }
    }

    // 2. Check user document & any owned business / prior subscription history (7-day trial strictly for NEW users)
    if (userId) {
      const userDoc = await db.collection("users").doc(userId).get();
      if (userDoc.exists) {
        const u = userDoc.data() || {};
        if (u.hasUsedTrial === true || u.trial_used === true || u.trialClaimedAt) {
          return {
            eligible: false,
            isExistingCustomer: true,
            reason: "Trial already used on this account.",
            flowVersion: u.billing_flow_version || LEGACY_FLOW_VERSION,
            blockedBy: "user_hasUsedTrial",
          };
        }
        const uSubStatus = String(u.subscriptionStatus || u.subscription_status || "").toUpperCase();
        if (
          u.isOldUser === true ||
          u.payment_verified === true ||
          u.paymentVerified === true ||
          u.lifetime_free === true ||
          ["ACTIVE", "TRIALING", "CANCELLED", "EXPIRED", "HALTED"].includes(uSubStatus)
        ) {
          return {
            eligible: false,
            isExistingCustomer: true,
            reason: "Existing customer account; direct pay applies without AutoPay trial.",
            flowVersion: u.billing_flow_version || LEGACY_FLOW_VERSION,
            blockedBy: "existing_user",
          };
        }
      }

      // Check ANY owned business, prior subscriptions, payments, or autopay verifications linked to userId
      const [ownedBiz, priorSubs, priorSubsUid, priorPays, priorAuto] = await Promise.all([
        db.collection("businesses").where("owner_id", "==", userId).get(),
        db.collection("subscriptions").where("user_id", "==", userId).get(),
        db.collection("subscriptions").where("uid", "==", userId).get(),
        db.collection("payments").where("user_id", "==", userId).get(),
        db.collection("autopay_verifications").where("user_id", "==", userId).get(),
      ]);

      const hasExistingBizBilling = ownedBiz.docs.some((d: any) => {
        const b = d.data() || {};
        const st = String(b.subscription_status || b.subscriptionStatus || "").toUpperCase();
        return (
          b.lifetime_free === true ||
          b.trial_used === true ||
          b.payment_verified === true ||
          ["ACTIVE", "TRIALING", "CANCELLED", "EXPIRED", "HALTED"].includes(st)
        );
      });
      if (hasExistingBizBilling) {
        return {
          eligible: false,
          isExistingCustomer: true,
          reason: "Existing store subscription history detected; direct pay applies without AutoPay trial.",
          flowVersion: LEGACY_FLOW_VERSION,
          blockedBy: "existing_owned_business",
        };
      }

      const allSubDocs = [...priorSubs.docs, ...priorSubsUid.docs];
      const hasPriorNonDraftSub = allSubDocs.some((d: any) => {
        const subStatus = String(d.data()?.status || d.data()?.subscriptionStatus || "").toUpperCase();
        return subStatus && subStatus !== "CREATED" && subStatus !== "PENDING_AUTHORIZATION";
      });
      if (hasPriorNonDraftSub) {
        return {
          eligible: false,
          isExistingCustomer: true,
          reason: "Prior subscription history exists on this account; direct pay applies.",
          flowVersion: LEGACY_FLOW_VERSION,
          blockedBy: "prior_subscription",
        };
      }

      if (!priorAuto.empty) {
        const aData = priorAuto.docs[0].data();
        const isCompletedAutoPay = Boolean(
          String(aData?.authorization_ref || "").startsWith("sub_") ||
            String(aData?.subscription_id || "").startsWith("sub_")
        );
        if (
          isCompletedAutoPay ||
          (!allowActiveVerificationReuse &&
            (aData?.mandate_status === "AUTHORIZED" || aData?.verification_payment_ref))
        ) {
          return {
            eligible: false,
            isExistingCustomer: true,
            reason: "AutoPay trial verification was already completed previously.",
            flowVersion: BILLING_FLOW_VERSION,
            blockedBy: "prior_autopay_verification",
          };
        }
      }

      const hasPaidOrTrialPayment = priorPays.docs.some((d: any) => {
        const st = String(d.data()?.status || "").toUpperCase();
        return st === "CAPTURED" || st === "SUCCESS" || st === "PAID" || st === "REFUNDED";
      });
      if (hasPaidOrTrialPayment) {
        return {
          eligible: false,
          isExistingCustomer: true,
          reason: "Existing payment history detected; new-customer trial is not applicable.",
          flowVersion: LEGACY_FLOW_VERSION,
          blockedBy: "prior_payment",
        };
      }
    }

    // 2.5 Check `verification_payments` & `refunds` for prior ₹2 verification history by userId/email/phone
    if (userId || normalizedEmail || normalizedPhone) {
      const vpChecks: Array<Promise<any>> = [];
      if (userId) vpChecks.push(db.collection("verification_payments").where("user_id", "==", userId).get());
      if (normalizedEmail) vpChecks.push(db.collection("verification_payments").where("customer_email", "==", normalizedEmail).get());
      if (normalizedPhone) vpChecks.push(db.collection("verification_payments").where("customer_phone", "==", normalizedPhone).get());
      const vpSnaps = await Promise.all(vpChecks);
      const hasPriorVp = vpSnaps.some((s: any) =>
        s?.docs?.some((d: any) => {
          const st = String(d.data()?.payment_status || "").toUpperCase();
          return st === "SUCCESS" || st === "VERIFIED" || st === "CAPTURED" || Boolean(d.data()?.trial_consumed);
        })
      );
      if (hasPriorVp && !allowActiveVerificationReuse) {
        // Note: a customer in Step 1 -> Step 2 (verified ₹2 today without an active trial/sub yet)
        // must still be allowed to complete Step 2 AutoPay setup if `allowActiveVerificationReuse` is set.
        return {
          eligible: false,
          isExistingCustomer: true,
          reason: "Prior ₹2 verification or trial history found on this account; existing customer billing applies.",
          flowVersion: BILLING_FLOW_VERSION,
          blockedBy: "prior_verification_payment",
        };
      }
    }

    // 3. Check privacy-preserving hashed fingerprints against `trial_eligibility`
    // Prevents repeated trial claims across deleted accounts / recreated stores.
    const fingerprints = computeEligibilityFingerprints({ userId, email, phone });
    if (fingerprints.length > 0) {
      const snaps = await Promise.all(
        fingerprints.map((fp) => db.collection("trial_eligibility").doc(fp.key).get())
      );
      for (let i = 0; i < snaps.length; i++) {
        if (snaps[i].exists && snaps[i].data()?.trialGranted === true) {
          return {
            eligible: false,
            isExistingCustomer: true,
            reason: "This identity has already claimed a free trial previously.",
            flowVersion: BILLING_FLOW_VERSION,
            blockedBy: `fingerprint_${fingerprints[i].kind}`,
          };
        }
      }
    } else {
      // Identity cannot be reliably checked -> flag for verification instead of blindly granting trial
      return {
        eligible: false,
        isExistingCustomer: false,
        uncertainIdentity: true,
        reason: "Verified email, phone, or customer ID is required to verify trial eligibility.",
        flowVersion: BILLING_FLOW_VERSION,
        blockedBy: "uncertain_identity",
      };
    }

    const globalSettings = await getSubscriptionSettings(db).catch(() => DEFAULT_SUBSCRIPTION_SETTINGS);
    if (!globalSettings.trialEnabled) {
      return {
        eligible: false,
        isExistingCustomer: false,
        reason: "Free trials are currently paused by the platform owner; direct monthly subscription applies.",
        flowVersion: BILLING_FLOW_VERSION,
        blockedBy: "owner_trial_disabled",
      };
    }

    return {
      eligible: true,
      isExistingCustomer: false,
      reason: `Eligible new customer for ${globalSettings.trialDurationDays}-day free trial with ₹2 refundable verification.`,
      flowVersion: BILLING_FLOW_VERSION,
    };
  } catch (err: any) {
    console.warn("[Eligibility Check Warning]:", err.message);
    return {
      eligible: true,
      isExistingCustomer: false,
      reason: "Defaulted to eligible due to non-blocking query warning.",
      flowVersion: BILLING_FLOW_VERSION,
    };
  }
}

/**
 * Persists anonymized trial claim fingerprints so deleted/re-created accounts cannot abuse trial.
 */
export async function recordTrialClaim(params: {
  db: DbLike | null;
  userId?: string | null;
  businessId?: string | null;
  email?: string | null;
  phone?: string | null;
  subscriptionId?: string | null;
}): Promise<void> {
  const { db, userId, businessId, email, phone, subscriptionId } = params;
  if (!db) return;

  const nowIso = new Date().toISOString();
  const fingerprints = computeEligibilityFingerprints({ userId, email, phone });

  await Promise.all(
    fingerprints.map((fp) =>
      db
        .collection("trial_eligibility")
        .doc(fp.key)
        .set(
          {
            kind: fp.kind,
            trialGranted: true,
            billing_flow_version: BILLING_FLOW_VERSION,
            subscriptionId: subscriptionId || null,
            businessId: businessId || null,
            claimedAt: nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        )
    )
  );
}

/**
 * Persists explicit customer billing & AutoPay consent on checkout / verification.
 */
export async function saveBillingConsent(params: {
  db: DbLike | null;
  userId?: string | null;
  businessId?: string | null;
  planId: CanonicalPlanId;
  cycle: BillingCycle;
  amountRupees: number;
  consentText: string;
  accepted: boolean;
  userAgent?: string | null;
}): Promise<string | null> {
  const { db } = params;
  if (!db || !params.accepted) return null;

  const docId = `consent_${params.businessId || params.userId || "anon"}_${Date.now()}`;
  const nowIso = new Date().toISOString();

  await db.collection("billing_consents").doc(docId).set({
    id: docId,
    user_id: params.userId || null,
    business_id: params.businessId || null,
    plan: params.planId,
    billing_cycle: params.cycle,
    recurring_amount: params.amountRupees,
    verification_amount: VERIFICATION_TOKEN_RUPEES,
    currency: "INR",
    consent_text: params.consentText,
    accepted: true,
    billing_flow_version: BILLING_FLOW_VERSION,
    user_agent_hash: params.userAgent
      ? crypto.createHash("sha256").update(params.userAgent).digest("hex").slice(0, 24)
      : null,
    accepted_at: nowIso,
    created_at: nowIso,
  });

  return docId;
}

/**
 * Checks whether a payment row represents a ₹2 verification token (excluded from subscription revenue).
 */
export function isVerificationTokenPayment(p: {
  amount?: number;
  is_trial_authorization?: boolean;
  record_type?: string;
}): boolean {
  if (p.is_trial_authorization === true) return true;
  if (String(p.record_type || "").toUpperCase() === "AUTOPAY_VERIFICATION_TOKEN") return true;
  const amt = Number(p.amount || 0);
  return amt > 0 && amt <= VERIFICATION_TOKEN_RUPEES;
}

export interface RefundTrackingInput {
  db: DbLike | null;
  paymentId: string;
  businessId?: string | null;
  userId?: string | null;
  subscriptionId?: string | null;
  refundResult: any;
  errorMessage?: string | null;
}

/**
 * Records exact refund status (`Refund initiated` / `Refund processing` / `Refund completed` / `Refund unsuccessful`)
 * cleanly in `refund_transactions` + `autopay_verifications` and writes admin alert on failure.
 */
export async function recordVerificationRefundOutcome(
  input: RefundTrackingInput
): Promise<{ code: RefundStatusCode; label: string; refundId: string | null }> {
  const { db, paymentId, businessId, userId, subscriptionId, refundResult, errorMessage } = input;
  const nowIso = new Date().toISOString();

  const refundId: string | null = refundResult?.id || null;
  const normalized = refundResult
    ? normalizeRefundStatus(refundResult.status || "created")
    : normalizeRefundStatus("failed");

  const payload = {
    id: `rf_tx_${paymentId}`,
    payment_id: paymentId,
    refund_id: refundId,
    business_id: businessId || null,
    user_id: userId || null,
    subscription_id: subscriptionId || null,
    amount_in_paise: VERIFICATION_TOKEN_PAISE,
    amount_rupees: VERIFICATION_TOKEN_RUPEES,
    currency: "INR",
    refund_status_code: normalized.code,
    refund_status_label: normalized.label,
    razorpay_refund_status: refundResult?.status || (errorMessage ? "failed" : "created"),
    speed_processed: refundResult?.speed_processed || refundResult?.speed_requested || null,
    error_message: errorMessage || null,
    updated_at: nowIso,
  };

  if (db) {
    const txRef = db.collection("refund_transactions").doc(`rf_tx_${paymentId}`);
    const existing = await txRef.get();
    const prevRetryCount = Number(existing.data()?.retry_count || 0);

    await txRef.set(
      {
        ...payload,
        retry_count: normalized.code === "REFUND_FAILED" ? prevRetryCount + 1 : prevRetryCount,
        created_at: existing.exists ? existing.data()?.created_at : nowIso,
      },
      { merge: true }
    );

    if (businessId) {
      await db.collection("autopay_verifications").doc(`autopay_${businessId}`).set(
        {
          id: `autopay_${businessId}`,
          business_id: businessId,
          user_id: userId || null,
          authorization_ref: subscriptionId || null,
          verification_deduction_amount: VERIFICATION_TOKEN_RUPEES,
          verification_payment_ref: paymentId,
          automatic_refund_ref: refundId,
          refund_status: normalized.code,
          refund_status_label: normalized.label,
          refund_date: normalized.code === "REFUND_COMPLETED" ? nowIso : null,
          refund_initiated_at: refundId ? nowIso : null,
          updated_at: nowIso,
        },
        { merge: true }
      );
    }

    if (normalized.code === "REFUND_FAILED") {
      await db.collection("admin_audit_logs").add({
        action: "TRIAL_REFUND_FAILED_ALERT",
        target_type: "refund",
        target_id: paymentId,
        target_record: paymentId,
        outcome: "ALERT_UNRESOLVED",
        details: {
          businessId: businessId || null,
          userId: userId || null,
          paymentId,
          amountRupees: VERIFICATION_TOKEN_RUPEES,
          errorMessage: errorMessage || "Automatic ₹2 refund failed and requires reconciliation retry.",
        },
        created_at: nowIso,
      });
    }
  }

  return {
    code: normalized.code,
    label: normalized.label,
    refundId,
  };
}

/**
 * Pure computation for Super Admin Payments & AutoPay analytics.
 * Strictly excludes ₹2 verification tokens from subscription revenue.
 */
export function computeAdminSubscriptionMetrics(params: {
  payments: any[];
  subscriptions: any[];
  businesses: any[];
  autopayVerifications?: any[];
  refundTransactions?: any[];
  startIso?: string;
  endIso?: string;
  now?: Date;
}) {
  const {
    payments = [],
    subscriptions = [],
    businesses = [],
    autopayVerifications = [],
    refundTransactions = [],
    startIso,
    endIso,
    now = new Date(),
  } = params;

  const inRange = (iso?: string) => {
    if (!startIso && !endIso) return true;
    if (!iso) return false;
    if (startIso && iso < startIso) return false;
    if (endIso && iso > endIso) return false;
    return true;
  };

  const commercialPayments = payments.filter((p) => !isVerificationTokenPayment(p));
  const tokenPaymentsInPayments = payments.filter((p) => isVerificationTokenPayment(p));

  const filteredCommercial = commercialPayments.filter((p) => inRange(p.created_at));
  const successfulCommercial = filteredCommercial.filter((p) => {
    const st = String(p.status || "").toUpperCase();
    return st === "SUCCESS" || st === "PAID" || st === "CAPTURED";
  });

  const grossCollections = successfulCommercial.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const refundsTotal = filteredCommercial
    .filter((p) => String(p.status || "").toUpperCase() === "REFUNDED")
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const netCollections = Math.max(0, grossCollections - refundsTotal);

  const failedPayments = payments.filter((p) => String(p.status || "").toUpperCase() === "FAILED");
  const pendingPayments = payments.filter((p) => {
    const st = String(p.status || "").toUpperCase();
    return st === "PENDING" || st === "CREATED" || st === "AUTHORIZED";
  });

  // Plan-wise breakdown across commercial successful payments
  const planBreakdown = {
    starterMonthly: { count: 0, revenue: 0 },
    starterYearly: { count: 0, revenue: 0 },
    premiumMonthly: { count: 0, revenue: 0 },
    premiumYearly: { count: 0, revenue: 0 },
  };

  for (const p of successfulCommercial) {
    const isBiz = p.plan === "business" || p.plan === "premium" || Number(p.amount) >= 999 && Number(p.amount) !== 4990;
    const isYr = String(p.billing_cycle || p.billing_period || "").toLowerCase() === "yearly" || Number(p.amount) >= 4000;
    const amt = Number(p.amount) || 0;
    if (isBiz && isYr) {
      planBreakdown.premiumYearly.count += 1;
      planBreakdown.premiumYearly.revenue += amt;
    } else if (isBiz) {
      planBreakdown.premiumMonthly.count += 1;
      planBreakdown.premiumMonthly.revenue += amt;
    } else if (isYr) {
      planBreakdown.starterYearly.count += 1;
      planBreakdown.starterYearly.revenue += amt;
    } else {
      planBreakdown.starterMonthly.count += 1;
      planBreakdown.starterMonthly.revenue += amt;
    }
  }

  // Subscription & Mandate breakdowns
  const activePayingSubs = subscriptions.filter((s) => {
    const st = String(s.subscriptionStatus || s.status || "").toUpperCase();
    return st === "ACTIVE" && s.plan_id !== "free" && !s.lifetime_free;
  });
  const activeTrialSubs = subscriptions.filter((s) => {
    const st = String(s.subscriptionStatus || s.status || "").toUpperCase();
    return st === "TRIALING";
  });
  const cancelledSubs = subscriptions.filter((s) => {
    const st = String(s.subscriptionStatus || s.status || "").toUpperCase();
    const cs = String(s.cancellationStatus || s.cancellation_status || "").toUpperCase();
    return st === "CANCELLED" || cs === "CANCELLED" || s.cancel_at_cycle_end === true;
  });
  const haltedSubs = subscriptions.filter((s) => {
    const st = String(s.subscriptionStatus || s.status || "").toUpperCase();
    return st === "HALTED" || st === "PAYMENT_FAILED" || st === "PAST_DUE";
  });
  const activeMandates = subscriptions.filter((s) => {
    const ms = String(s.mandateStatus || "").toUpperCase();
    const cs = String(s.cancellationStatus || s.cancellation_status || "").toUpperCase();
    return ms === "AUTHORIZED" && cs !== "CANCELLED";
  });

  const upcomingRenewalsNext7Days = subscriptions.filter((s) => {
    const dtStr = s.nextRenewalAt || s.renewal_date || s.expires_at;
    if (!dtStr) return false;
    const dt = new Date(dtStr);
    const diffDays = (dt.getTime() - now.getTime()) / 86400000;
    const st = String(s.subscriptionStatus || s.status || "").toUpperCase();
    return (st === "ACTIVE" || st === "TRIALING") && diffDays >= 0 && diffDays <= 7;
  });

  // Manual / Founder grants separated from Razorpay paid revenue
  const manualGrants = businesses.filter((b) => Boolean(b.lifetime_free || b.manual_grant));

  // ₹2 Refund Reconciliation Metrics (merge autopay_verifications + refund_transactions)
  const mergedRefundMap = new Map<string, any>();
  for (const av of autopayVerifications) {
    const key = av.verification_payment_ref || av.id;
    const norm = normalizeRefundStatus(av.refund_status_code || av.refund_status);
    mergedRefundMap.set(key, {
      id: av.id,
      payment_id: av.verification_payment_ref || av.id,
      refund_id: av.automatic_refund_ref || null,
      business_id: av.business_id || "",
      user_id: av.user_id || "",
      amount: VERIFICATION_TOKEN_RUPEES,
      status_code: norm.code,
      status_label: norm.label,
      mandate_status: av.mandate_status || "AUTHORIZED",
      updated_at: av.refund_date || av.updated_at || av.created_at || "",
    });
  }
  for (const rt of refundTransactions) {
    const key = rt.payment_id || rt.id;
    const norm = normalizeRefundStatus(rt.refund_status_code || rt.razorpay_refund_status);
    mergedRefundMap.set(key, {
      id: rt.id,
      payment_id: rt.payment_id || rt.id,
      refund_id: rt.refund_id || null,
      business_id: rt.business_id || "",
      user_id: rt.user_id || "",
      amount: VERIFICATION_TOKEN_RUPEES,
      status_code: norm.code,
      status_label: norm.label,
      mandate_status: "AUTHORIZED",
      error_message: rt.error_message || null,
      updated_at: rt.updated_at || rt.created_at || "",
    });
  }

  const verificationRefundRows = Array.from(mergedRefundMap.values());
  const initiatedOrProcessingRefunds = verificationRefundRows.filter(
    (r) => r.status_code === "REFUND_INITIATED" || r.status_code === "REFUND_PROCESSING"
  );
  const completedRefunds = verificationRefundRows.filter(
    (r) => r.status_code === "REFUND_COMPLETED"
  );
  const failedRefunds = verificationRefundRows.filter(
    (r) => r.status_code === "REFUND_FAILED"
  );

  const trialUsedCustomers = businesses.filter((b) => {
    const st = String(b.subscriptionStatus || b.subscription_status || "").toUpperCase();
    return b.trial_used === true && st !== "TRIALING";
  });
  const existingCustomers = businesses.filter((b) => {
    const st = String(b.subscriptionStatus || b.subscription_status || "").toUpperCase();
    return Boolean(b.trial_used || b.payment_verified || b.lifetime_free || ["ACTIVE", "TRIALING", "CANCELLED", "EXPIRED", "HALTED", "PAST_DUE"].includes(st));
  });
  const newCustomers = businesses.filter((b) => {
    const st = String(b.subscriptionStatus || b.subscription_status || "").toUpperCase();
    return !b.trial_used && !b.payment_verified && !b.lifetime_free && !["ACTIVE", "TRIALING", "CANCELLED", "EXPIRED", "HALTED", "PAST_DUE"].includes(st);
  });

  return {
    revenue: {
      grossCollections,
      refundsTotal,
      netCollections,
      successfulPaymentsCount: successfulCommercial.length,
      excludedVerificationTokensCount:
        tokenPaymentsInPayments.length + verificationRefundRows.length,
    },
    planBreakdown,
    counts: {
      activePayingSubscriptions: activePayingSubs.length,
      activeTrials: activeTrialSubs.length,
      activeAutoPayMandates: activeMandates.length,
      cancelledSubscriptions: cancelledSubs.length,
      haltedSubscriptions: haltedSubs.length,
      failedPayments: failedPayments.length,
      pendingPayments: pendingPayments.length,
      upcomingRenewalsNext7Days: upcomingRenewalsNext7Days.length,
      manualAdminGrants: manualGrants.length,
      tokenRefundsInitiatedOrProcessing: initiatedOrProcessingRefunds.length,
      tokenRefundsCompleted: completedRefunds.length,
      tokenRefundsFailed: failedRefunds.length,
      newCustomers: newCustomers.length,
      existingCustomers: existingCustomers.length,
      trialUsedCustomers: trialUsedCustomers.length,
    },
    lists: {
      commercialPayments,
      failedPayments,
      pendingPayments,
      upcomingRenewalsNext7Days,
      verificationRefundRows,
      manualGrants,
    },
  };
}

function escapeXml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function makeXmlRow(cells: Array<string | number>): string {
  const xmlCells = cells
    .map((c) => {
      const isNum = typeof c === "number" && Number.isFinite(c);
      return `<Cell><Data ss:Type="${isNum ? "Number" : "String"}">${escapeXml(c)}</Data></Cell>`;
    })
    .join("");
  return `<Row>${xmlCells}</Row>`;
}

/**
 * Generates an authentic multi-worksheet Excel XML (.xls) workbook for Super Admin exports.
 */
export function generateAdminExcelWorkbook(params: {
  metrics: ReturnType<typeof computeAdminSubscriptionMetrics>;
  subscriptions: any[];
  businesses: any[];
}): string {
  const { metrics, subscriptions, businesses } = params;
  const bizMap = new Map(businesses.map((b) => [b.id, b.name || b.id]));

  const summaryRows = [
    makeXmlRow(["VISROSLOT Admin Billing & AutoPay Report", new Date().toISOString()]),
    makeXmlRow(["Metric", "Value"]),
    makeXmlRow(["Subscription Gross Revenue (INR, excludes ₹2 tokens)", metrics.revenue.grossCollections]),
    makeXmlRow(["Subscription Refunds (INR)", metrics.revenue.refundsTotal]),
    makeXmlRow(["Net Subscription Revenue (INR)", metrics.revenue.netCollections]),
    makeXmlRow(["Successful Commercial Payments", metrics.revenue.successfulPaymentsCount]),
    makeXmlRow(["Active Paid Subscriptions", metrics.counts.activePayingSubscriptions]),
    makeXmlRow(["Active 7-Day Free Trials", metrics.counts.activeTrials]),
    makeXmlRow(["Active AutoPay Mandates", metrics.counts.activeAutoPayMandates]),
    makeXmlRow(["Upcoming Renewals (7 Days)", metrics.counts.upcomingRenewalsNext7Days]),
    makeXmlRow(["Cancelled Subscriptions", metrics.counts.cancelledSubscriptions]),
    makeXmlRow(["Failed / Halted Payments", metrics.counts.failedPayments]),
    makeXmlRow(["₹2 Refunds Completed", metrics.counts.tokenRefundsCompleted]),
    makeXmlRow(["₹2 Refunds Initiated / Processing", metrics.counts.tokenRefundsInitiatedOrProcessing]),
    makeXmlRow(["₹2 Refunds Unsuccessful (Alerts)", metrics.counts.tokenRefundsFailed]),
    makeXmlRow(["Manual Admin / Lifetime Grants", metrics.counts.manualAdminGrants]),
  ].join("");

  const paymentRows = [
    makeXmlRow(["Date", "Payment ID", "Business", "Email", "Plan", "Cycle", "Amount (INR)", "Status"]),
    ...metrics.lists.commercialPayments.map((p) =>
      makeXmlRow([
        p.created_at || "",
        p.payment_id || p.id,
        bizMap.get(p.business_id) || p.business_name || p.business_id,
        p.customer_email || "",
        p.plan || "",
        p.billing_cycle || "monthly",
        Number(p.amount) || 0,
        p.status || "",
      ])
    ),
  ].join("");

  const subRows = [
    makeXmlRow([
      "Subscription ID",
      "Business",
      "Plan",
      "Cycle",
      "Status",
      "Mandate",
      "Next Renewal / Trial End",
      "Cancellation Status",
      "Manual Grant",
    ]),
    ...subscriptions.map((s) =>
      makeXmlRow([
        s.razorpay_subscription_id || s.id,
        bizMap.get(s.business_id) || s.business_name || s.business_id,
        s.plan_id || s.plan || "",
        s.billing_cycle || "monthly",
        s.subscriptionStatus || s.status || "",
        s.mandateStatus || (s.auto_pay ? "AUTHORIZED" : "NONE"),
        s.nextRenewalAt || s.expires_at || "",
        s.cancellationStatus || s.cancellation_status || "NONE",
        s.lifetime_free ? "YES" : "NO",
      ])
    ),
  ].join("");

  const refundRows = [
    makeXmlRow([
      "Payment ID",
      "Refund ID",
      "Business",
      "Amount (INR)",
      "Refund Status",
      "Razorpay State",
      "Updated At",
    ]),
    ...metrics.lists.verificationRefundRows.map((r) =>
      makeXmlRow([
        r.payment_id || "",
        r.refund_id || "PENDING",
        bizMap.get(r.business_id) || r.business_id || "",
        Number(r.amount) || 2,
        r.status_label || "",
        r.status_code || "",
        r.updated_at || "",
      ])
    ),
  ].join("");

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Revenue Summary">
  <Table>${summaryRows}</Table>
 </Worksheet>
 <Worksheet ss:Name="Subscription Payments">
  <Table>${paymentRows}</Table>
 </Worksheet>
 <Worksheet ss:Name="Subscriptions">
  <Table>${subRows}</Table>
 </Worksheet>
 <Worksheet ss:Name="2Rs Token Refunds">
  <Table>${refundRows}</Table>
 </Worksheet>
</Workbook>`;
}

export interface PostTrialVerificationResult {
  businessId: string;
  status: string;
  paused: boolean;
  deducted: boolean;
  pauseReason: string | null;
  alertAction: "NONE" | "RENEW_OR_UPGRADE";
  razorpayLiveStatus?: string | null;
  verifiedPaymentId?: string | null;
  dataPreserved: true;
}

/**
 * Verifies after the 7-day trial (or renewal boundary) whether the actual subscription
 * amount was deducted from the owner's account. If cancelled or not deducted, pauses the
 * public booking link WITHOUT deleting any customer, appointment, staff, or service data.
 */
export async function verifyPostTrialDeductionAndEnforcePause(params: {
  db: DbLike | null;
  businessId: string;
  syncWithRazorpay?: boolean;
  forceRazorpaySync?: boolean;
}): Promise<PostTrialVerificationResult> {
  const { db, businessId, syncWithRazorpay = true, forceRazorpaySync = false } = params;
  if (!db || !businessId) {
    return {
      businessId,
      status: "ACTIVE",
      paused: false,
      deducted: false,
      pauseReason: null,
      alertAction: "NONE",
      dataPreserved: true,
    };
  }

  const busRef = db.collection("businesses").doc(businessId);
  const busSnap = await busRef.get();
  if (!busSnap.exists) {
    return {
      businessId,
      status: "NOT_FOUND",
      paused: false,
      deducted: false,
      pauseReason: null,
      alertAction: "NONE",
      dataPreserved: true,
    };
  }

  const bData = busSnap.data() || {};
  if (
    String(bData.publicBookingStatus || "").toUpperCase() === "PAUSED" &&
    String(bData.publicBookingPauseReason || "").toUpperCase() === "MANUALLY_PAUSED"
  ) {
    return {
      businessId,
      status: "PAUSED",
      paused: true,
      deducted: false,
      pauseReason: "MANUALLY_PAUSED",
      alertAction: "NONE",
      dataPreserved: true,
    };
  }

  const ownerEmail = String(bData.owner_email || "").toLowerCase().trim();
  const isLifetime = bData.lifetime_free === true || ownerEmail === "rajkumar50036@gmail.com";
  if (isLifetime) {
    return {
      businessId,
      status: "ACTIVE",
      paused: false,
      deducted: true,
      pauseReason: null,
      alertAction: "NONE",
      dataPreserved: true,
    };
  }

  // Collect all subscription docs for this business AND owner uid (so /pricing pre-link or direct-pay subs win)
  const ownerUid = bData.owner_id || bData.ownerUid || null;
  const [subBySnake, subByCamel, subByOwnerUid] = await Promise.all([
    db.collection("subscriptions").where("business_id", "==", businessId).get().catch(() => ({ docs: [] })),
    db.collection("subscriptions").where("businessId", "==", businessId).get().catch(() => ({ docs: [] })),
    ownerUid
      ? db.collection("subscriptions").where("user_id", "==", ownerUid).get().catch(() => ({ docs: [] }))
      : Promise.resolve({ docs: [] }),
  ]);

  const seenSubIds = new Set<string>();
  const subDocs: any[] = [];
  for (const d of [...(subBySnake.docs || []), ...(subByCamel.docs || []), ...(subByOwnerUid.docs || [])]) {
    if (!seenSubIds.has(d.id)) {
      seenSubIds.add(d.id);
      subDocs.push(d);
    }
  }
  subDocs.sort((a, b) => {
    const da = a.data() || {};
    const dbData = b.data() || {};
    const score = (x: any) => {
      const st = String(x.subscriptionStatus || x.status || "").toUpperCase();
      if (st === "ACTIVE") return 5;
      if (st === "TRIALING" || st === "TRIAL") return 4;
      if (
        (st === "CANCELLED" || st === "HALTED" || st === "EXPIRED") &&
        (x.trialEndAt || x.trial_end_at || x.paid_through_date || x.razorpay_subscription_id)
      ) {
        return 3;
      }
      if (st === "CANCELLED" || st === "HALTED" || st === "EXPIRED") return 2;
      return 1;
    };
    const diff = score(dbData) - score(da);
    if (diff !== 0) return diff;
    return String(dbData.updated_at || dbData.created_at || "").localeCompare(
      String(da.updated_at || da.created_at || "")
    );
  });

  const primarySubDoc = subDocs[0] || null;
  const subData = primarySubDoc ? primarySubDoc.data() || {} : {};

  const now = new Date();
  const nowIso = now.toISOString();
  const rawStatus = String(
    subData.subscriptionStatus ||
      subData.status ||
      bData.subscription_status ||
      bData.subscriptionStatus ||
      ""
  ).toUpperCase();

  const isTrialRecord = Boolean(
    rawStatus === "TRIALING" ||
      rawStatus === "TRIAL" ||
      subData.is_trial === true ||
      bData.is_trial === true ||
      subData.trialStartAt ||
      subData.trial_start_at ||
      subData.trialEndAt ||
      subData.trial_end_at ||
      bData.trial_ends_at
  );

  const trialStartIso =
    subData.trialStartAt ||
    subData.trial_start_at ||
    subData.start_date ||
    bData.created_at ||
    nowIso;
  const trialStartMs = new Date(trialStartIso).getTime();

  const trialEndIso =
    subData.trialEndAt ||
    subData.trial_end_at ||
    subData.trial_ends_at ||
    subData.firstPaymentScheduledAt ||
    bData.trial_ends_at ||
    subData.expires_at ||
    bData.subscription_expires_at ||
    new Date(trialStartMs + TRIAL_DURATION_DAYS * 86400 * 1000).toISOString();
  const trialEndMs = new Date(trialEndIso).getTime();

  const withinActiveTrial = Boolean(
    isTrialRecord &&
      rawStatus !== "ACTIVE" &&
      !isNaN(trialEndMs) &&
      now.getTime() <= trialEndMs
  );

  const paidThroughIso =
    subData.paidThrough ||
    subData.paid_through_date ||
    subData.expires_at ||
    bData.subscription_expires_at;
  const paidThroughMs = paidThroughIso ? new Date(paidThroughIso).getTime() : trialEndMs;

  const razorpaySubId: string | null =
    subData.razorpaySubscriptionId || subData.razorpay_subscription_id || null;

  // Determine whether we need post-trial or renewal deduction verification
  const pastTrialBoundary = isTrialRecord && !isNaN(trialEndMs) && now.getTime() > trialEndMs;
  const pastPaidBoundary =
    !isTrialRecord && rawStatus === "ACTIVE" && !isNaN(paidThroughMs) && now.getTime() > paidThroughMs;

  let preCheckedLiveSub: any = null;
  let preCheckedLiveStatus: string | null = null;
  const lastSyncedMs = subData.last_synced_at ? new Date(subData.last_synced_at).getTime() : 0;
  const shouldCheckLiveAutoPay = Boolean(
    syncWithRazorpay &&
      razorpaySubId &&
      razorpaySubId.startsWith("sub_") &&
      (forceRazorpaySync || !lastSyncedMs || now.getTime() - lastSyncedMs > 45_000)
  );

  // RULE 1: NEVER pause the public booking link during the 7-day free trial period,
  // even if AutoPay is turned off in the UPI app during those 7 days.
  if (withinActiveTrial) {
    let liveAutoPayOn =
      subData.auto_debit_enabled !== false &&
      bData.auto_debit_enabled !== false &&
      rawStatus !== "CANCELLED" &&
      rawStatus !== "HALTED" &&
      String(subData.mandateStatus || bData.mandateStatus || "").toUpperCase() !== "REVOKED_VIA_UPI_APP";

    if (shouldCheckLiveAutoPay && razorpaySubId) {
      const cfg = getRazorpayServerConfig();
      if (cfg.keySecret && !cfg.keySecret.includes("placeholder")) {
        try {
          preCheckedLiveSub = await fetchRazorpaySubscription(razorpaySubId);
          preCheckedLiveStatus = String(preCheckedLiveSub?.status || "").toLowerCase();

          if (["cancelled", "halted", "paused", "expired", "completed"].includes(preCheckedLiveStatus)) {
            liveAutoPayOn = false;
            const isRevoked = preCheckedLiveStatus === "cancelled";
            if (primarySubDoc?.ref) {
              await primarySubDoc.ref.update({
                mandateStatus: isRevoked ? "REVOKED_VIA_UPI_APP" : "HALTED",
                auto_debit_enabled: false,
                cancellationStatus: isRevoked ? "CANCELLED" : (subData.cancellationStatus || "NONE"),
                live_razorpay_status: preCheckedLiveStatus,
                last_synced_at: nowIso,
                updated_at: nowIso,
                updatedAt: nowIso,
              }).catch(() => {});
            }
            await busRef.update({
              publicBookingStatus: "ACTIVE",
              publicBookingPauseReason: null,
              is_trial: true,
              trial_ends_at: trialEndIso,
              mandateStatus: isRevoked ? "REVOKED_VIA_UPI_APP" : "HALTED",
              auto_debit_enabled: false,
              updated_at: nowIso,
              updatedAt: nowIso,
            }).catch(() => {});
          } else if (["active", "authenticated"].includes(preCheckedLiveStatus)) {
            liveAutoPayOn = true;
            if (primarySubDoc?.ref) {
              await primarySubDoc.ref.update({
                status: "trialing",
                subscriptionStatus: "TRIALING",
                live_razorpay_status: preCheckedLiveStatus,
                mandateStatus: "AUTHORIZED",
                auto_debit_enabled: true,
                last_synced_at: nowIso,
              }).catch(() => {});
            }
          }
        } catch {}
      }
    }

    // Heal any stale pause left on the business/subscription while still inside the 7-day trial
    if (
      String(bData.publicBookingStatus || "").toUpperCase() === "PAUSED" ||
      (rawStatus === "CANCELLED" && !liveAutoPayOn)
    ) {
      if (primarySubDoc?.ref && rawStatus === "CANCELLED") {
        await primarySubDoc.ref.update({
          status: "trialing",
          subscriptionStatus: "TRIALING",
          is_trial: true,
          trialEndAt: trialEndIso,
          expires_at: trialEndIso,
          auto_debit_enabled: false,
          mandateStatus: subData.mandateStatus || "REVOKED_VIA_UPI_APP",
          updated_at: nowIso,
          updatedAt: nowIso,
        }).catch(() => {});
      }
      await busRef.update({
        publicBookingStatus: "ACTIVE",
        publicBookingPauseReason: null,
        subscription_status: "trialing",
        subscriptionStatus: "TRIALING",
        is_trial: true,
        trial_ends_at: trialEndIso,
        subscription_expires_at: trialEndIso,
        auto_debit_enabled: liveAutoPayOn,
        updated_at: nowIso,
        updatedAt: nowIso,
      }).catch(() => {});
    }

    return {
      businessId,
      status: "TRIALING",
      paused: false,
      deducted: false,
      pauseReason: null,
      alertAction: "NONE",
      razorpayLiveStatus: preCheckedLiveStatus,
      dataPreserved: true,
    };
  }

  // If paid plan (outside 7-day trial) was explicitly stopped, go straight to post-boundary check.
  // NOTE: A stale publicBookingStatus === "PAUSED" is healed below if an ACTIVE subscription / valid period exists.
  const explicitlyStopped =
    rawStatus === "CANCELLED" ||
    rawStatus === "HALTED" ||
    rawStatus === "PAYMENT_FAILED" ||
    rawStatus === "EXPIRED" ||
    String(bData.cancellationStatus || "").toUpperCase() === "CANCELLED";

  // Active paid plan not yet past its billing boundary: verify AutoPay mandate health & heal stale PAUSED flags if needed
  if (!explicitlyStopped && !pastTrialBoundary && !pastPaidBoundary) {
    if (String(bData.publicBookingStatus || "").toUpperCase() === "PAUSED" && (rawStatus === "ACTIVE" || bData.payment_verified === true)) {
      await busRef.update({
        publicBookingStatus: "ACTIVE",
        publicBookingPauseReason: null,
        sharing_link_unlocked: true,
        sharingLinkUnlocked: true,
        payment_verified: true,
        paymentVerified: true,
        subscription_status: "active",
        subscriptionStatus: "ACTIVE",
        updated_at: nowIso,
        updatedAt: nowIso,
      }).catch(() => {});
    }
    if (shouldCheckLiveAutoPay && razorpaySubId) {
      const cfg = getRazorpayServerConfig();
      if (cfg.keySecret && !cfg.keySecret.includes("placeholder")) {
        try {
          preCheckedLiveSub = await fetchRazorpaySubscription(razorpaySubId);
          preCheckedLiveStatus = String(preCheckedLiveSub?.status || "").toLowerCase();

          if (["cancelled", "halted", "paused", "expired", "completed"].includes(preCheckedLiveStatus)) {
            const isRevoked = preCheckedLiveStatus === "cancelled";
            const pauseReason = isRevoked ? "AUTOPAY_CANCELLED_UPI" : "AUTOPAY_OFF_OR_HALTED";
            const nextSt = isRevoked ? "CANCELLED" : "HALTED";
            if (primarySubDoc?.ref) {
              await primarySubDoc.ref.update({
                status: nextSt.toLowerCase(),
                subscriptionStatus: nextSt,
                mandateStatus: isRevoked ? "REVOKED_VIA_UPI_APP" : "HALTED",
                auto_debit_enabled: false,
                live_razorpay_status: preCheckedLiveStatus,
                last_synced_at: nowIso,
                updated_at: nowIso,
                updatedAt: nowIso,
              }).catch(() => {});
            }
            await busRef.update({
              publicBookingStatus: "PAUSED",
              publicBookingPauseReason: pauseReason,
              subscription_status: nextSt.toLowerCase(),
              subscriptionStatus: nextSt,
              mandateStatus: isRevoked ? "REVOKED_VIA_UPI_APP" : "HALTED",
              auto_debit_enabled: false,
              updated_at: nowIso,
              updatedAt: nowIso,
            }).catch(() => {});

            return {
              businessId,
              status: nextSt,
              paused: true,
              deducted: false,
              pauseReason,
              alertAction: "RENEW_OR_UPGRADE",
              razorpayLiveStatus: preCheckedLiveStatus,
              dataPreserved: true,
            };
          }

          if (primarySubDoc?.ref && ["active", "authenticated"].includes(preCheckedLiveStatus)) {
            await primarySubDoc.ref.update({
              live_razorpay_status: preCheckedLiveStatus,
              mandateStatus: "AUTHORIZED",
              auto_debit_enabled: true,
              last_synced_at: nowIso,
            }).catch(() => {});
          }
        } catch {}
      }
    }

    return {
      businessId,
      status: rawStatus || "ACTIVE",
      paused: false,
      deducted: rawStatus === "ACTIVE",
      pauseReason: null,
      alertAction: "NONE",
      razorpayLiveStatus: preCheckedLiveStatus,
      dataPreserved: true,
    };
  }

  // RULE 2 (Post-trial or renewal boundary): Verify commercial subscription payment (>= ₹499)
  let verifiedPayment: any = null;
  try {
    const paySnap = await db.collection("payments").where("business_id", "==", businessId).get();
    verifiedPayment = paySnap.docs
      .map((d: any) => d.data())
      .find((p: any) => {
        const st = String(p.status || "").toUpperCase();
        const amt = Number(p.amount || 0);
        const createdMs = new Date(p.created_at || 0).getTime();
        const isAfterTrial = !pastTrialBoundary || isNaN(trialEndMs) || createdMs >= trialEndMs - 12 * 3600 * 1000;
        const isAfterPaid = !pastPaidBoundary || isNaN(paidThroughMs) || createdMs >= paidThroughMs - 12 * 3600 * 1000;
        return (st === "CAPTURED" || st === "SUCCESS") && amt >= 499 && p.is_trial_authorization !== true && isAfterTrial && isAfterPaid;
      });
  } catch {}

  let razorpayLiveStatus: string | null = null;
  let razorpayCancelledOrHalted = false;
  let razorpayAutoPayOn = false;

  // Verify live with Razorpay API when AutoPay subscription exists
  if (!verifiedPayment && syncWithRazorpay && razorpaySubId && razorpaySubId.startsWith("sub_")) {
    const cfg = getRazorpayServerConfig();
    if (cfg.keySecret && !cfg.keySecret.includes("placeholder")) {
      try {
        const liveSub = await fetchRazorpaySubscription(razorpaySubId);
        razorpayLiveStatus = String(liveSub?.status || "").toLowerCase();

        if (["cancelled", "halted", "paused", "expired", "completed"].includes(razorpayLiveStatus)) {
          razorpayCancelledOrHalted = true;
        } else {
          razorpayAutoPayOn = ["active", "authenticated", "created", "pending"].includes(razorpayLiveStatus);
          const rzpPayments = await callRazorpayApi(`/subscriptions/${razorpaySubId}/payments`).catch(() => null);
          const capturedRenewal = (rzpPayments?.items || []).find((p: any) => {
            const amtPaise = Number(p.amount || 0);
            const createdMs = (Number(p.created_at || 0) || 0) * 1000;
            const boundaryMs = pastTrialBoundary ? trialEndMs : paidThroughMs;
            return (
              p.status === "captured" &&
              amtPaise >= 49900 &&
              (!boundaryMs || createdMs >= boundaryMs - 12 * 3600 * 1000)
            );
          });

          if (capturedRenewal) {
            verifiedPayment = {
              payment_id: capturedRenewal.id,
              amount: Math.round(Number(capturedRenewal.amount) / 100),
              created_at: new Date((capturedRenewal.created_at || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
            };
          } else if (razorpayLiveStatus === "active" && Number(liveSub?.paid_count || 0) >= 1 && Number(liveSub?.current_end || 0) * 1000 > now.getTime()) {
            const plan = String(subData.plan || bData.plan || "professional") === "business" ? "business" : "professional";
            const cycle = String(subData.billing_cycle || subData.billingFrequency || "monthly") === "yearly" ? "yearly" : "monthly";
            verifiedPayment = {
              payment_id: `rzp_sub_verified_${razorpaySubId}_${liveSub.paid_count}`,
              amount: resolveTrustedPlanPricing(plan, cycle).amountInRupees,
              created_at: nowIso,
            };
          }
        }
      } catch (rzpErr: any) {
        console.warn("[Post-Trial Razorpay Verification Notice]:", rzpErr.message);
      }
    }
  }

  // CASE 1: AutoPay is ON and payment is verified -> REACTIVATE plan & UNPAUSE booking link
  if (verifiedPayment && !razorpayCancelledOrHalted) {
    const plan = String(subData.plan || bData.plan || "professional") === "business" ? "business" : "professional";
    const cycle = String(subData.billing_cycle || subData.billingFrequency || "monthly") === "yearly" ? "yearly" : "monthly";
    const nextEnd = new Date(now);
    nextEnd.setDate(nextEnd.getDate() + (cycle === "yearly" ? 365 : 30));
    const nextEndIso = nextEnd.toISOString();

    if (primarySubDoc?.ref) {
      await primarySubDoc.ref.update({
        plan,
        plan_id: plan,
        status: "active",
        subscriptionStatus: "ACTIVE",
        mandateStatus: "AUTHORIZED",
        payment_verification_status: "verified",
        auto_debit_enabled: true,
        is_trial: false,
        is_unlimited: plan === "business",
        paidThrough: nextEndIso,
        paid_through_date: nextEndIso,
        expires_at: nextEndIso,
        nextRenewalAt: nextEndIso,
        renewal_date: nextEndIso,
        last_verified_deduction_payment_id: verifiedPayment.payment_id,
        updated_at: nowIso,
        updatedAt: nowIso,
      }).catch(() => {});
    }

    await busRef.update({
      plan,
      subscription_status: "active",
      subscriptionStatus: "ACTIVE",
      publicBookingStatus: "ACTIVE",
      publicBookingPauseReason: null,
      mandateStatus: "AUTHORIZED",
      auto_debit_enabled: true,
      is_trial: false,
      is_unlimited: plan === "business",
      max_staff: plan === "business" ? 10 : 3,
      booking_quota: plan === "business" ? null : 300,
      advanced_analytics_unlocked: plan === "business",
      payment_verified: true,
      paymentVerified: true,
      sharing_link_unlocked: true,
      sharingLinkUnlocked: true,
      subscription_expires_at: nextEndIso,
      paid_through_date: nextEndIso,
      updated_at: nowIso,
      updatedAt: nowIso,
    }).catch(() => {});

    const targetUid = subData.user_id || bData.owner_id;
    if (targetUid) {
      await db.collection("users").doc(targetUid).set({
        accountStatus: "ACTIVE",
        subscription_status: "ACTIVE",
        subscriptionStatus: "ACTIVE",
        payment_verified: true,
        paymentVerified: true,
        updatedAt: nowIso,
      }, { merge: true }).catch(() => {});
    }

    return {
      businessId,
      status: "ACTIVE",
      paused: false,
      deducted: true,
      pauseReason: null,
      alertAction: "NONE",
      razorpayLiveStatus,
      verifiedPaymentId: verifiedPayment.payment_id || null,
      dataPreserved: true,
    };
  }

  // CASE 2: Trial ended and AutoPay is OFF (or deduction could not be verified) -> PAUSE booking link, NEVER delete data, ask to renew
  const isCancelled =
    razorpayLiveStatus === "cancelled" ||
    (!razorpayAutoPayOn &&
      (rawStatus === "CANCELLED" ||
        String(subData.mandateStatus || bData.mandateStatus || "").toUpperCase() === "REVOKED_VIA_UPI_APP" ||
        String(bData.cancellationStatus || "").toUpperCase() === "CANCELLED"));

  const pauseReason = isCancelled
    ? "AUTOPAY_CANCELLED"
    : pastTrialBoundary
    ? razorpayAutoPayOn
      ? "TRIAL_ENDED_PAYMENT_VERIFICATION_PENDING"
      : "TRIAL_ENDED_DEDUCTION_NOT_VERIFIED"
    : "PLAN_EXPIRED_RENEWAL_REQUIRED";

  const nextStatus = isCancelled ? "CANCELLED" : "EXPIRED";
  const preserveAutoDebitFlag = razorpayAutoPayOn;

  if (primarySubDoc?.ref) {
    await primarySubDoc.ref.update({
      status: nextStatus.toLowerCase(),
      subscriptionStatus: nextStatus,
      mandateStatus: isCancelled
        ? "REVOKED_VIA_UPI_APP"
        : razorpayAutoPayOn
        ? "AUTHORIZED"
        : "DEDUCTION_NOT_VERIFIED",
      auto_debit_enabled: preserveAutoDebitFlag,
      live_razorpay_status: razorpayLiveStatus || subData.live_razorpay_status || null,
      last_checked_at: nowIso,
      updated_at: nowIso,
      updatedAt: nowIso,
    }).catch(() => {});
  }

  await busRef.update({
    publicBookingStatus: "PAUSED",
    publicBookingPauseReason: pauseReason,
    subscription_status: nextStatus.toLowerCase(),
    subscriptionStatus: nextStatus,
    auto_debit_enabled: preserveAutoDebitFlag,
    updated_at: nowIso,
    updatedAt: nowIso,
  }).catch(() => {});

  const targetUid = subData.user_id || bData.owner_id;
  if (targetUid) {
    await db.collection("users").doc(targetUid).set({
      accountStatus: nextStatus,
      subscription_status: nextStatus.toLowerCase(),
      subscriptionStatus: nextStatus,
      updatedAt: nowIso,
    }, { merge: true }).catch(() => {});
  }

  return {
    businessId,
    status: nextStatus,
    paused: true,
    deducted: false,
    pauseReason,
    alertAction: "RENEW_OR_UPGRADE",
    razorpayLiveStatus,
    dataPreserved: true,
  };
}

// ---------------------------------------------------------------------------
// SUBSCRIPTION SETTINGS, CUSTOMER CLASSIFICATION & ₹2 VERIFICATION / REFUNDS
// ---------------------------------------------------------------------------

export interface SubscriptionSettings {
  trialEnabled: boolean;
  trialDurationDays: number;
  autoPayEnabled: boolean;
  defaultBillingCycle: "monthly";
  starterMonthlyRupees: number;
  premiumMonthlyRupees: number;
  starterYearlyRupees: number;
  premiumYearlyRupees: number;
  gracePeriodDays: number;
  retryMaxAttempts: number;
  retryIntervalHours: number;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_SUBSCRIPTION_SETTINGS: SubscriptionSettings = {
  trialEnabled: true,
  trialDurationDays: TRIAL_DURATION_DAYS,
  autoPayEnabled: true,
  defaultBillingCycle: "monthly",
  starterMonthlyRupees: 499,
  premiumMonthlyRupees: 999,
  starterYearlyRupees: 4990,
  premiumYearlyRupees: 9990,
  gracePeriodDays: 3,
  retryMaxAttempts: 3,
  retryIntervalHours: 24,
};

export async function getSubscriptionSettings(db: DbLike | null): Promise<SubscriptionSettings> {
  if (!db) return { ...DEFAULT_SUBSCRIPTION_SETTINGS };
  try {
    const snap = await db.collection("subscription_settings").doc("global").get();
    if (!snap.exists) return { ...DEFAULT_SUBSCRIPTION_SETTINGS };
    const data = snap.data() || {};
    const parseNum = (val: unknown, fallback: number, min = 0) => {
      const n = Number(val);
      return Number.isFinite(n) && n >= min ? n : fallback;
    };
    return {
      trialEnabled: data.trialEnabled !== undefined ? Boolean(data.trialEnabled) : DEFAULT_SUBSCRIPTION_SETTINGS.trialEnabled,
      trialDurationDays: parseNum(data.trialDurationDays, DEFAULT_SUBSCRIPTION_SETTINGS.trialDurationDays, 0),
      autoPayEnabled: data.autoPayEnabled !== undefined ? Boolean(data.autoPayEnabled) : DEFAULT_SUBSCRIPTION_SETTINGS.autoPayEnabled,
      defaultBillingCycle: "monthly",
      starterMonthlyRupees: parseNum(data.starterMonthlyRupees, DEFAULT_SUBSCRIPTION_SETTINGS.starterMonthlyRupees, 1),
      premiumMonthlyRupees: parseNum(data.premiumMonthlyRupees, DEFAULT_SUBSCRIPTION_SETTINGS.premiumMonthlyRupees, 1),
      starterYearlyRupees: parseNum(data.starterYearlyRupees, DEFAULT_SUBSCRIPTION_SETTINGS.starterYearlyRupees, 1),
      premiumYearlyRupees: parseNum(data.premiumYearlyRupees, DEFAULT_SUBSCRIPTION_SETTINGS.premiumYearlyRupees, 1),
      gracePeriodDays: parseNum(data.gracePeriodDays, DEFAULT_SUBSCRIPTION_SETTINGS.gracePeriodDays, 0),
      retryMaxAttempts: parseNum(data.retryMaxAttempts, DEFAULT_SUBSCRIPTION_SETTINGS.retryMaxAttempts, 1),
      retryIntervalHours: parseNum(data.retryIntervalHours, DEFAULT_SUBSCRIPTION_SETTINGS.retryIntervalHours, 1),
      updatedAt: data.updatedAt || undefined,
      updatedBy: data.updatedBy || undefined,
    };
  } catch {
    return { ...DEFAULT_SUBSCRIPTION_SETTINGS };
  }
}

export async function saveSubscriptionSettings(
  db: DbLike | null,
  patch: Partial<SubscriptionSettings>,
  updatedBy: string
): Promise<SubscriptionSettings> {
  const current = await getSubscriptionSettings(db);
  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
  };
  const next: SubscriptionSettings = {
    trialEnabled: patch.trialEnabled !== undefined ? Boolean(patch.trialEnabled) : current.trialEnabled,
    trialDurationDays: clamp(patch.trialDurationDays, current.trialDurationDays, 0, 90),
    autoPayEnabled: patch.autoPayEnabled !== undefined ? Boolean(patch.autoPayEnabled) : current.autoPayEnabled,
    defaultBillingCycle: "monthly",
    starterMonthlyRupees: clamp(patch.starterMonthlyRupees, current.starterMonthlyRupees, 1, 100000),
    premiumMonthlyRupees: clamp(patch.premiumMonthlyRupees, current.premiumMonthlyRupees, 1, 100000),
    starterYearlyRupees: clamp(patch.starterYearlyRupees, current.starterYearlyRupees, 1, 1000000),
    premiumYearlyRupees: clamp(patch.premiumYearlyRupees, current.premiumYearlyRupees, 1, 1000000),
    gracePeriodDays: clamp(patch.gracePeriodDays, current.gracePeriodDays, 0, 30),
    retryMaxAttempts: clamp(patch.retryMaxAttempts, current.retryMaxAttempts, 1, 10),
    retryIntervalHours: clamp(patch.retryIntervalHours, current.retryIntervalHours, 1, 168),
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  if (db) {
    await db.collection("subscription_settings").doc("global").set(next, { merge: true });
  }
  return next;
}

export function resolveDynamicPlanPricing(
  planInput?: string | null,
  cycleInput?: string | null,
  settings?: SubscriptionSettings
) {
  const base = resolveTrustedPlanPricing(planInput, cycleInput);
  if (!settings) {
    return {
      ...base,
      canonicalPlanId: base.planId,
      planName: base.displayName,
      billingCycle: base.cycle,
      amountRupees: base.amountInRupees,
      amountPaise: base.amountInPaise,
    };
  }
  let amountInRupees = base.amountInRupees;
  if (base.planId === "professional" && base.cycle === "monthly") {
    amountInRupees = settings.starterMonthlyRupees;
  } else if (base.planId === "business" && base.cycle === "monthly") {
    amountInRupees = settings.premiumMonthlyRupees;
  } else if (base.planId === "professional" && base.cycle === "yearly") {
    amountInRupees = settings.starterYearlyRupees;
  } else if (base.planId === "business" && base.cycle === "yearly") {
    amountInRupees = settings.premiumYearlyRupees;
  }
  return {
    ...base,
    canonicalPlanId: base.planId,
    planName: base.displayName,
    billingCycle: base.cycle,
    amountInRupees,
    amountInPaise: Math.round(amountInRupees * 100),
    amountRupees: amountInRupees,
    amountPaise: Math.round(amountInRupees * 100),
  };
}

export function mapToCanonicalFiveRefundLabel(rawStatus?: string | null): {
  code: RefundStatusCode;
  label: CanonicalRefundLabel;
} {
  const s = String(rawStatus || "").toLowerCase().trim();
  if (s === "verification_payment_successful" || s === "payment_successful" || s === "verified") {
    return { code: "VERIFICATION_PAYMENT_SUCCESSFUL", label: "Verification Payment Successful" };
  }
  if (s === "processed" || s === "completed" || s === "refund_completed" || s === "refund_processed") {
    return { code: "REFUND_COMPLETED", label: "Refund Processed" };
  }
  if (s === "failed" || s === "refund_failed") {
    return { code: "REFUND_FAILED", label: "Refund Failed" };
  }
  if (s === "processing" || s === "pending" || s === "refund_processing") {
    return { code: "REFUND_PROCESSING", label: "Refund Processing" };
  }
  return { code: "REFUND_INITIATED", label: "Refund Initiated" };
}

export async function syncVerificationAndRefundRecords(params: {
  db: DbLike | null;
  paymentId: string;
  orderId?: string | null;
  userId?: string | null;
  businessId?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  razorpayCustomerId?: string | null;
  planName?: string | null;
  amountPaise?: number;
  paymentVerified: boolean;
  refundId?: string | null;
  refundStatusRaw?: string | null;
  refundError?: string | null;
  trialConsumed?: boolean;
}) {
  const { db, paymentId } = params;
  const nowIso = new Date().toISOString();
  const norm = params.paymentVerified && !params.refundId && !params.refundStatusRaw && !params.refundError
    ? mapToCanonicalFiveRefundLabel("verification_payment_successful")
    : mapToCanonicalFiveRefundLabel(params.refundStatusRaw || (params.refundError ? "failed" : "initiated"));

  if (db && paymentId) {
    await db
      .collection("verification_payments")
      .doc(paymentId)
      .set(
        {
          id: paymentId,
          payment_id: paymentId,
          order_id: params.orderId || null,
          user_id: params.userId || null,
          customer_uid: params.userId || null,
          business_id: params.businessId || null,
          customer_email: params.customerEmail || null,
          customer_phone: params.customerPhone || null,
          razorpay_customer_id: params.razorpayCustomerId || null,
          plan_name: params.planName || null,
          amount_paise: params.amountPaise || VERIFICATION_TOKEN_PAISE,
          amount: VERIFICATION_TOKEN_RUPEES,
          currency: "INR",
          payment_status: params.paymentVerified ? "VERIFIED" : "PENDING",
          status_code: norm.code,
          status_label: norm.label,
          refund_id: params.refundId || null,
          trial_consumed: params.trialConsumed === true,
          updated_at: nowIso,
          created_at: nowIso,
        },
        { merge: true }
      )
      .catch(() => {});

    if (params.refundId || params.refundStatusRaw || params.refundError) {
      const refundDocId = params.refundId || `ref_for_${paymentId}`;
      await db
        .collection("refunds")
        .doc(refundDocId)
        .set(
          {
            id: refundDocId,
            refund_id: params.refundId || null,
            original_payment_id: paymentId,
            order_id: params.orderId || null,
            user_id: params.userId || null,
            customer_uid: params.userId || null,
            business_id: params.businessId || null,
            amount_paise: VERIFICATION_TOKEN_PAISE,
            amount: VERIFICATION_TOKEN_RUPEES,
            currency: "INR",
            refund_type: "FULL",
            refund_status_code: norm.code,
            refund_status_label: norm.label,
            razorpay_refund_status: params.refundStatusRaw || null,
            error_message: params.refundError || null,
            updated_at: nowIso,
            created_at: nowIso,
          },
          { merge: true }
        )
        .catch(() => {});
    }
  }

  return norm;
}

export type CustomerCategory =
  | "NEW_ELIGIBLE"
  | "EXISTING_CUSTOMER"
  | "EXISTING_ACTIVE_SUBSCRIBER";

export async function classifyCustomerForSubscription(params: {
  db: DbLike | null;
  userId?: string | null;
  businessId?: string | null;
  email?: string | null;
  phone?: string | null;
  requestedPlan?: string | null;
  requestedCycle?: string | null;
}) {
  const { db, userId, businessId, email, phone } = params;
  const settings = await getSubscriptionSettings(db);
  const pricing = resolveDynamicPlanPricing(
    params.requestedPlan || "professional",
    params.requestedCycle || settings.defaultBillingCycle,
    settings
  );

  let activeSubscription: any = null;
  let razorpayCustomerId: string | null = null;
  let latestVerification: any = null;
  let hasValidMandate = false;
  let hasAnyHistory = false;

  if (db && (userId || businessId || email || phone)) {
    // Look up existing subscriptions for this user or business
    const subQueries: Array<Promise<any>> = [];
    if (businessId) subQueries.push(db.collection("subscriptions").where("business_id", "==", businessId).get());
    if (userId) subQueries.push(db.collection("subscriptions").where("user_id", "==", userId).get());
    const subSnaps = await Promise.all(subQueries);
    const seenIds = new Set<string>();
    const subs: any[] = [];
    for (const snap of subSnaps) {
      for (const doc of snap?.docs || []) {
        if (!seenIds.has(doc.id)) {
          seenIds.add(doc.id);
          subs.push({ id: doc.id, ...doc.data() });
        }
      }
    }
    subs.sort((a, b) => String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || "")));

    for (const s of subs) {
      if (s.razorpay_customer_id && !razorpayCustomerId) razorpayCustomerId = s.razorpay_customer_id;
      const st = String(s.subscriptionStatus || s.status || "").toUpperCase();
      if (st && st !== "CREATED" && st !== "PENDING_AUTHORIZATION") hasAnyHistory = true;
      if (st === "ACTIVE" || st === "TRIALING" || st === "PAST_DUE") {
        if (!activeSubscription) activeSubscription = s;
        const ms = String(s.mandateStatus || "").toUpperCase();
        if (ms === "AUTHORIZED" || s.auto_debit_enabled === true) {
          hasValidMandate = true;
        }
      }
    }

    if (userId) {
      const [userDoc, vpSnap] = await Promise.all([
        db.collection("users").doc(userId).get().catch(() => null),
        db.collection("verification_payments").where("user_id", "==", userId).get().catch(() => null),
      ]);
      const uData = userDoc?.exists ? userDoc.data() || {} : {};
      if (!razorpayCustomerId && (uData.razorpayCustomerId || uData.razorpay_customer_id)) {
        razorpayCustomerId = uData.razorpayCustomerId || uData.razorpay_customer_id;
      }
      const vpList = (vpSnap?.docs || [])
        .map((d: any) => ({ id: d.id, ...d.data() }))
        .sort((a: any, b: any) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
      if (vpList.length > 0) {
        latestVerification = vpList[0];
        if (!razorpayCustomerId && latestVerification.razorpay_customer_id) {
          razorpayCustomerId = latestVerification.razorpay_customer_id;
        }
      }
    }
  }

  // Allow reusing an unused ₹2 verification created during Step 1 of the current new signup
  const hasUnusedVerified2Rs =
    Boolean(latestVerification) &&
    String(latestVerification.payment_status || "").toUpperCase() === "VERIFIED" &&
    latestVerification.trial_consumed !== true &&
    !activeSubscription &&
    !hasAnyHistory;

  const eligibility = await checkTrialEligibility({
    db,
    userId,
    businessId,
    email,
    phone,
    allowActiveVerificationReuse: hasUnusedVerified2Rs,
  } as any);

  let category: CustomerCategory = "EXISTING_CUSTOMER";
  if (activeSubscription) {
    category = "EXISTING_ACTIVE_SUBSCRIBER";
  } else if (eligibility.eligible && settings.trialEnabled) {
    category = "NEW_ELIGIBLE";
  } else {
    category = "EXISTING_CUSTOMER";
  }

  const trialDays = category === "NEW_ELIGIBLE" ? settings.trialDurationDays : 0;
  const firstBillingDate = new Date(Date.now() + trialDays * 86400 * 1000).toISOString();

  return {
    category,
    isNewCustomer: category === "NEW_ELIGIBLE",
    isExistingCustomer: category !== "NEW_ELIGIBLE",
    hasActiveSubscription: Boolean(activeSubscription),
    trialEligible: category === "NEW_ELIGIBLE",
    trialDurationDays: trialDays,
    requiresTwoStepVerification: category === "NEW_ELIGIBLE",
    uncertainIdentity: Boolean((eligibility as any).uncertainIdentity),
    eligibilityReason: eligibility.reason,
    blockedBy: eligibility.blockedBy || null,
    razorpayCustomerId,
    hasValidMandate,
    activeSubscription: activeSubscription
      ? {
          id: activeSubscription.id,
          planId: activeSubscription.plan_id,
          planName: activeSubscription.plan_name || pricing.displayName,
          status: activeSubscription.subscriptionStatus || activeSubscription.status,
          billingCycle: activeSubscription.billing_cycle || "monthly",
          mandateStatus: activeSubscription.mandateStatus || null,
          paymentMethod: activeSubscription.payment_method || null,
          tokenId: activeSubscription.token_id || null,
          recurringAmountRupees: activeSubscription.recurring_amount_rupees || pricing.amountInRupees,
          nextBillingDate: activeSubscription.nextRenewalAt || activeSubscription.expires_at || null,
          razorpaySubscriptionId: activeSubscription.razorpay_subscription_id || null,
          trialStartDate: activeSubscription.trial_start_at || activeSubscription.trial_started_at || null,
          trialExpiryDate: activeSubscription.trial_ends_at || null,
          cancellationStatus: activeSubscription.cancellationStatus || (activeSubscription.cancel_at_cycle_end ? "CANCELLED" : "ACTIVE"),
        }
      : null,
    latestVerification,
    hasUnusedVerified2Rs,
    planDisclosure: {
      planId: pricing.canonicalPlanId,
      planName: pricing.planName,
      monthlyPriceRupees: pricing.amountRupees,
      billingCycle: pricing.billingCycle,
      trialEligible: category === "NEW_ELIGIBLE",
      trialDurationDays: trialDays,
      firstBillingDate,
      monthlyRenewalAmountRupees: pricing.amountRupees,
      verificationFeeRupees: category === "NEW_ELIGIBLE" ? VERIFICATION_TOKEN_RUPEES : 0,
      cancellationConditions:
        category === "NEW_ELIGIBLE"
          ? `Cancel anytime during your ${trialDays}-day free trial with zero subscription charges, or anytime after billing starts before the next monthly renewal date.`
          : "Cancel anytime from your Subscription Settings to stop future monthly renewals at the end of your current billing cycle.",
    },
    settings,
  };
}
