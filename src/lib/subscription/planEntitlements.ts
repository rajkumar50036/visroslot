import { resolveTrustedPlanPricing } from "@/lib/subscription/autopayLifecycle";
import {
  fetchRazorpaySubscription,
  getRazorpayServerConfig,
} from "@/lib/subscription/razorpayServer";

export interface PlanEntitlements {
  plan: "professional" | "business";
  planLabel: string;
  maxStaff: number | "UNLIMITED";
  bookingQuota: number | "UNLIMITED";
  isFounder: boolean;
  isLifetimeFree: boolean;
  isTrial: boolean;
  isActive: boolean;
  isExpired: boolean;
  isCancelled: boolean;
  isManuallyPaused: boolean;
  hasPaymentVerified: boolean;
  publicBookingUnlocked: boolean;
  validThrough: string | null;
  billingCycle: "monthly" | "yearly";
  recurringAmountRupees: number;
  daysRemaining: number | null;
  features: {
    onlineBookingLink: boolean;
    qrCode: boolean;
    conflictPrevention: boolean;
    customerCrm: boolean;
    unlimitedBookings: boolean;
    advancedAnalytics: boolean;
    advancedCrm: boolean;
    staffWorkloadReports: boolean;
    automatedNotifications: boolean;
    prioritySupport: boolean;
  };
}

export const FOUNDER_UID = "vMZQTGlYSfM8adohQAZmSE3cNX02";
export const FOUNDER_EMAIL = "rajkumar50036@gmail.com";

export function normalizePlanId(
  rawPlan: unknown,
  amount?: unknown,
  isUnlimited?: unknown
): "professional" | "business" {
  const s = String(rawPlan || "").toLowerCase();
  const amt = Number(amount || 0);
  if (
    isUnlimited === true ||
    s.includes("business") ||
    s.includes("premium") ||
    s.includes("enterprise") ||
    s.includes("999") ||
    amt === 999 ||
    amt === 9990 ||
    amt === 99900
  ) {
    return "business";
  }
  return "professional";
}

export function resolvePlanEntitlements(params: {
  plan?: unknown;
  amount?: unknown;
  isUnlimited?: unknown;
  isFounder?: boolean;
  isLifetimeFree?: boolean;
  isTrial?: boolean;
  isActive?: boolean;
  isExpired?: boolean;
  isCancelled?: boolean;
  isManuallyPaused?: boolean;
  hasPaymentVerified?: boolean;
  validThrough?: string | null;
  billingCycle?: unknown;
}): PlanEntitlements {
  const isFounder = Boolean(params.isFounder);
  const isLifetimeFree = Boolean(params.isLifetimeFree || isFounder);
  const plan: "professional" | "business" = isLifetimeFree
    ? "business"
    : normalizePlanId(params.plan, params.amount, params.isUnlimited);
  const isBusiness = plan === "business";
  const billingCycle: "monthly" | "yearly" =
    String(params.billingCycle || "").toLowerCase() === "yearly" ? "yearly" : "monthly";
  const recurringAmountRupees = isLifetimeFree
    ? 0
    : isBusiness
    ? billingCycle === "yearly"
      ? 9990
      : 999
    : billingCycle === "yearly"
    ? 4990
    : 499;
  const daysRemaining = params.validThrough
    ? Math.max(0, Math.ceil((new Date(params.validThrough).getTime() - Date.now()) / 86400000))
    : null;
  const isTrial = Boolean(!isLifetimeFree && params.isTrial);
  const isManuallyPaused = Boolean(!isLifetimeFree && params.isManuallyPaused);
  const isExpired = Boolean(!isLifetimeFree && params.isExpired);
  const isCancelled = Boolean(!isLifetimeFree && params.isCancelled);
  const isActive = Boolean(
    isLifetimeFree || (params.isActive && !isExpired)
  );
  const hasPaymentVerified = Boolean(
    isLifetimeFree || params.hasPaymentVerified || isActive
  );
  const publicBookingUnlocked = Boolean(
    isLifetimeFree || (!isManuallyPaused && !isExpired && (hasPaymentVerified || isTrial) && (isActive || isTrial))
  );

  return {
    plan,
    planLabel: isFounder
      ? "Founder Lifetime Unlimited"
      : isBusiness
      ? "Premium Business Suite"
      : "Starter Plan (Professional)",
    maxStaff: isFounder ? "UNLIMITED" : isBusiness ? 10 : 3,
    bookingQuota: isFounder || isBusiness ? "UNLIMITED" : 300,
    isFounder,
    isLifetimeFree,
    isTrial,
    isActive,
    isExpired,
    isCancelled,
    isManuallyPaused,
    hasPaymentVerified,
    publicBookingUnlocked,
    validThrough: params.validThrough || null,
    billingCycle,
    recurringAmountRupees,
    daysRemaining,
    features: {
      onlineBookingLink: publicBookingUnlocked,
      qrCode: publicBookingUnlocked,
      conflictPrevention: publicBookingUnlocked,
      customerCrm: publicBookingUnlocked,
      unlimitedBookings: publicBookingUnlocked && (isBusiness || isFounder),
      advancedAnalytics: publicBookingUnlocked && (isBusiness || isFounder),
      advancedCrm: publicBookingUnlocked && (isBusiness || isFounder),
      staffWorkloadReports: publicBookingUnlocked && (isBusiness || isFounder),
      automatedNotifications: publicBookingUnlocked && (isBusiness || isFounder),
      prioritySupport: publicBookingUnlocked && (isBusiness || isFounder),
    },
  };
}

function scoreSubscriptionDoc(x: any): number {
  const st = String(x?.subscriptionStatus || x?.status || "").toUpperCase();
  if (st === "SUPERSEDED") return 0;
  const nowMs = Date.now();
  const expStr = x?.paidThrough || x?.paid_through_date || x?.expires_at || x?.trialEndAt || x?.trial_end_at;
  const expMs = expStr ? new Date(expStr).getTime() : NaN;
  const hasFutureExpiry = Number.isFinite(expMs) && expMs > nowMs;

  if (st === "ACTIVE" && (hasFutureExpiry || !expStr)) return 6;
  if (st === "AUTHENTICATED" && (hasFutureExpiry || !expStr)) return 5;
  if ((st === "TRIALING" || st === "TRIAL") && (hasFutureExpiry || !expStr)) return 5;
  if (st === "ACTIVE") return 4;
  if (st === "TRIALING" || st === "TRIAL") return 3;
  if ((st === "CANCELLED" || st === "HALTED" || st === "EXPIRED") && hasFutureExpiry) return 3;
  if (st === "CANCELLED" || st === "HALTED" || st === "EXPIRED") return 2;
  return 1;
}

export function pickHighestPrioritySub(docs: any[]): any | null {
  if (!docs || docs.length === 0) return null;
  const sorted = [...docs].sort((a, b) => {
    const da = typeof a.data === "function" ? a.data() : a;
    const dbData = typeof b.data === "function" ? b.data() : b;
    const diff = scoreSubscriptionDoc(dbData) - scoreSubscriptionDoc(da);
    if (diff !== 0) return diff;
    const planDiff =
      (normalizePlanId(dbData?.plan || dbData?.plan_id, dbData?.amount, dbData?.is_unlimited) === "business" ? 1 : 0) -
      (normalizePlanId(da?.plan || da?.plan_id, da?.amount, da?.is_unlimited) === "business" ? 1 : 0);
    if (planDiff !== 0) return planDiff;
    return String(dbData?.updated_at || dbData?.created_at || "").localeCompare(
      String(da?.updated_at || da?.created_at || "")
    );
  });
  const top = sorted[0];
  return {
    id: top.id,
    _ref: top.ref || null,
    ...(typeof top.data === "function" ? top.data() : top),
  };
}

export async function collectSubscriptionsForContext(
  db: any,
  params: { businessId?: string | null; userId?: string | null; userEmail?: string | null }
): Promise<any[]> {
  const { businessId, userId, userEmail } = params;
  const queries: Promise<any>[] = [];

  if (businessId && !businessId.startsWith("pending_")) {
    queries.push(
      db.collection("subscriptions").where("business_id", "==", businessId).get().catch(() => ({ docs: [] })),
      db.collection("subscriptions").where("businessId", "==", businessId).get().catch(() => ({ docs: [] }))
    );
  }
  if (userId) {
    queries.push(
      db.collection("subscriptions").where("user_id", "==", userId).get().catch(() => ({ docs: [] })),
      db.collection("subscriptions").where("uid", "==", userId).get().catch(() => ({ docs: [] }))
    );
  }
  if (userEmail) {
    queries.push(
      db.collection("subscriptions").where("user_email", "==", userEmail).get().catch(() => ({ docs: [] }))
    );
  }

  const snaps = await Promise.all(queries);
  const seen = new Set<string>();
  const merged: any[] = [];
  for (const s of snaps) {
    for (const d of s?.docs || []) {
      if (!seen.has(d.id)) {
        seen.add(d.id);
        merged.push(d);
      }
    }
  }
  return merged;
}

export async function findLatestVerifiedCommercialPayment(
  db: any,
  params: { businessId?: string | null; userId?: string | null }
): Promise<any | null> {
  const { businessId, userId } = params;
  const queries: Promise<any>[] = [];
  if (businessId && !businessId.startsWith("pending_")) {
    queries.push(
      db.collection("payments").where("business_id", "==", businessId).get().catch(() => ({ docs: [] })),
      db.collection("payment_transactions").where("business_id", "==", businessId).get().catch(() => ({ docs: [] }))
    );
  }
  if (userId) {
    queries.push(
      db.collection("payments").where("user_id", "==", userId).get().catch(() => ({ docs: [] })),
      db.collection("payment_transactions").where("user_id", "==", userId).get().catch(() => ({ docs: [] }))
    );
  }
  if (queries.length === 0) return null;

  const snaps = await Promise.all(queries);
  const records: any[] = [];
  for (const s of snaps) {
    for (const d of s?.docs || []) {
      const p = d.data() || {};
      const st = String(p.status || "").toUpperCase();
      const amt = Number(p.amount || 0);
      if (
        (st === "CAPTURED" || st === "SUCCESS" || st === "VERIFIED") &&
        amt >= 499 &&
        p.is_trial_authorization !== true
      ) {
        records.push({ id: d.id, ...p });
      }
    }
  }
  if (records.length === 0) return null;
  records.sort((a, b) =>
    String(b.created_at || b.updated_at || "").localeCompare(String(a.created_at || a.updated_at || ""))
  );
  return records[0];
}

/**
 * Authoritatively reconciles an owner's payment, subscription tier, and public booking link lock state.
 * Heals stale "PAUSED" / "EXPIRED" / "unlinked business_id" flags whenever a valid commercial payment,
 * active trial, or live Razorpay subscription proves paid access.
 */
export async function verifyAndSyncBusinessPaymentState(params: {
  db: any;
  uid: string;
  userEmail?: string | null;
  businessDoc: any | null;
  userData: Record<string, any> | null;
  syncRazorpayIfNeeded?: boolean;
}): Promise<{
  business: Record<string, any> | null;
  subscription: Record<string, any> | null;
  userData: Record<string, any> | null;
  entitlements: PlanEntitlements;
}> {
  const { db, uid, userEmail, businessDoc, userData, syncRazorpayIfNeeded = false } = params;
  const emailLower = String(userEmail || userData?.email || "").toLowerCase().trim();
  const businessRaw = businessDoc
    ? {
        id: businessDoc.id,
        ...(typeof businessDoc.data === "function" ? businessDoc.data() : businessDoc),
      }
    : null;
  const businessId = businessRaw?.id || null;

  const isFounder = Boolean(
    uid === FOUNDER_UID ||
      emailLower === FOUNDER_EMAIL ||
      (userData?.role === "OWNER" && userData?.lifetime_free === true) ||
      businessRaw?.lifetime_free === true ||
      String(businessRaw?.owner_email || "").toLowerCase().trim() === FOUNDER_EMAIL
  );

  const subDocs = await collectSubscriptionsForContext(db, {
    businessId,
    userId: uid,
    userEmail: emailLower || null,
  });
  let sub = pickHighestPrioritySub(subDocs);
  const subRef = sub?._ref || null;
  if (sub && "_ref" in sub) {
    delete sub._ref;
  }

  const latestPay = await findLatestVerifiedCommercialPayment(db, {
    businessId,
    userId: uid,
  });

  const now = new Date();
  const nowIso = now.toISOString();

  // Compute commercial payment expiry if we have a verified payment record
  let paymentValidThroughIso: string | null = null;
  if (latestPay?.created_at) {
    const cycleDays = String(latestPay.billing_period || latestPay.billing_cycle || "").toLowerCase() === "yearly" ? 365 : 30;
    const payDate = new Date(latestPay.created_at);
    if (Number.isFinite(payDate.getTime())) {
      const exp = new Date(payDate.getTime() + cycleDays * 86400 * 1000);
      if (exp > now) {
        paymentValidThroughIso = exp.toISOString();
      }
    }
  }

  // Optional live Razorpay check if state appears pending or paused despite having a Razorpay ID
  const subStatusUpper = String(
    sub?.subscriptionStatus ||
      sub?.status ||
      businessRaw?.subscriptionStatus ||
      businessRaw?.subscription_status ||
      userData?.subscriptionStatus ||
      userData?.subscription_status ||
      ""
  ).toUpperCase();
  const rzpSubId = String(
    sub?.razorpaySubscriptionId ||
      sub?.razorpay_subscription_id ||
      businessRaw?.razorpay_subscription_id ||
      ""
  );
  const isManuallyPaused = Boolean(
    String(businessRaw?.publicBookingStatus || "").toUpperCase() === "PAUSED" &&
      String(businessRaw?.publicBookingPauseReason || "").toUpperCase() === "MANUALLY_PAUSED"
  );

  if (
    syncRazorpayIfNeeded &&
    !isFounder &&
    rzpSubId.startsWith("sub_") &&
    ["PENDING", "CREATED", "EXPIRED", "PAST_DUE", "PAUSED"].includes(subStatusUpper)
  ) {
    try {
      const cfg = getRazorpayServerConfig();
      if (cfg.keySecret && !cfg.keySecret.includes("placeholder")) {
        const liveSub = await fetchRazorpaySubscription(rzpSubId);
        const liveSt = String(liveSub?.status || "").toLowerCase();
        if (liveSt === "active" || liveSt === "authenticated") {
          const curEndIso = liveSub?.current_end
            ? new Date(liveSub.current_end * 1000).toISOString()
            : new Date(Date.now() + 30 * 86400 * 1000).toISOString();
          const hasPaidCount = Number(liveSub?.paid_count || 0) >= 1;
          const nextSubSt = hasPaidCount || !sub?.is_trial ? "ACTIVE" : "TRIALING";
          const planFromSub = normalizePlanId(sub?.plan || businessRaw?.plan, sub?.amount, sub?.is_unlimited);
          const patchSub = {
            status: nextSubSt.toLowerCase(),
            subscriptionStatus: nextSubSt,
            mandateStatus: "AUTHORIZED",
            auto_debit_enabled: true,
            is_trial: nextSubSt === "TRIALING",
            paidThrough: curEndIso,
            paid_through_date: curEndIso,
            expires_at: curEndIso,
            updated_at: nowIso,
          };
          sub = { ...(sub || {}), ...patchSub, plan: planFromSub };
          if (subRef) {
            await subRef.update(patchSub).catch(() => {});
          }
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  // Evaluate verified paid / active trial status
  const resolvedSubSt = String(
    sub?.subscriptionStatus ||
      sub?.status ||
      businessRaw?.subscriptionStatus ||
      businessRaw?.subscription_status ||
      ""
  ).toUpperCase();

  const expIsoCandidates = [
    sub?.paidThrough,
    sub?.paid_through_date,
    sub?.expires_at,
    sub?.trialEndAt,
    sub?.trial_end_at,
    businessRaw?.paid_through_date,
    businessRaw?.subscription_expires_at,
    businessRaw?.trial_ends_at,
    userData?.paid_through_date,
    paymentValidThroughIso,
  ].filter(Boolean) as string[];

  const latestFutureExpiryIso =
    expIsoCandidates
      .filter((iso) => {
        const t = new Date(iso).getTime();
        return Number.isFinite(t) && t > now.getTime();
      })
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] || null;

  const isTrialCandidate = Boolean(
    sub?.is_trial === true ||
      businessRaw?.is_trial === true ||
      resolvedSubSt === "TRIALING" ||
      resolvedSubSt === "TRIAL"
  );

  const hasPaidEvidence = Boolean(
    latestPay !== null ||
      sub?.payment_verification_status === "verified" ||
      sub?.razorpay_payment_id ||
      sub?.razorpay_subscription_id ||
      sub?.razorpaySubscriptionId ||
      sub?.payment_id ||
      Number(sub?.paid_amount || 0) >= 499 ||
      (sub && (resolvedSubSt === "ACTIVE" || resolvedSubSt === "AUTHENTICATED") && !isTrialCandidate) ||
      businessRaw?.payment_verified === true ||
      businessRaw?.paymentVerified === true
  );

  const isActivePaidSub = Boolean(
    hasPaidEvidence &&
      (resolvedSubSt === "ACTIVE" || resolvedSubSt === "AUTHENTICATED") &&
      (latestFutureExpiryIso !== null || expIsoCandidates.length === 0)
  );

  const isActiveTrialSub = Boolean(
    isTrialCandidate &&
      !isActivePaidSub &&
      resolvedSubSt !== "EXPIRED" &&
      (latestFutureExpiryIso !== null ||
        ((resolvedSubSt === "TRIALING" || resolvedSubSt === "TRIAL") && expIsoCandidates.length === 0))
  );

  // Even if sub status was cancelled/paused, remaining paid access OR a newer captured commercial payment unlocks cleanly
  const isCancelledWithRemainingAccess = Boolean(
    resolvedSubSt === "CANCELLED" &&
      !isTrialCandidate &&
      latestFutureExpiryIso !== null &&
      businessRaw?.payment_verified !== false
  );

  const hasValidVerifiedPaymentRecord = Boolean(paymentValidThroughIso !== null);

  const verifiedPlan = isFounder
    ? "business"
    : normalizePlanId(
        sub?.plan || sub?.plan_id || latestPay?.plan || businessRaw?.plan || userData?.plan,
        sub?.amount || latestPay?.amount,
        sub?.is_unlimited || businessRaw?.is_unlimited
      );

  const hasVerifiedActiveAccess = Boolean(
    isFounder ||
      isActivePaidSub ||
      isActiveTrialSub ||
      isCancelledWithRemainingAccess ||
      hasValidVerifiedPaymentRecord
  );

  const validThrough =
    latestFutureExpiryIso ||
    paymentValidThroughIso ||
    sub?.expires_at ||
    sub?.paid_through_date ||
    businessRaw?.subscription_expires_at ||
    null;

  // Bind unlinked subscription to business & heal stale PAUSED/expired flags on Firestore + in-memory response
  let syncedBusiness = businessRaw ? { ...businessRaw } : null;
  let syncedUser = userData ? { ...userData } : null;

  const quotaReachedOnStarter = Boolean(
    !isFounder &&
      verifiedPlan === "professional" &&
      (syncedBusiness?.booking_quota_reached === true ||
        String(syncedBusiness?.publicBookingPauseReason || "").toUpperCase() === "QUOTA_EXCEEDED" ||
        String(syncedBusiness?.publicBookingPauseReason || "").toUpperCase() === "QUOTA_300_UPGRADE_REQUIRED")
  );

  if (syncedBusiness && hasVerifiedActiveAccess && !isManuallyPaused && !quotaReachedOnStarter) {
    const nextStatusUpper = isActiveTrialSub && !hasValidVerifiedPaymentRecord && !isActivePaidSub
      ? "TRIALING"
      : resolvedSubSt === "CANCELLED" && isCancelledWithRemainingAccess
      ? "CANCELLED"
      : "ACTIVE";
    const nextStatusLower = nextStatusUpper.toLowerCase();
    const needsBizHealing = Boolean(
      String(syncedBusiness.publicBookingStatus || "").toUpperCase() === "PAUSED" ||
        syncedBusiness.payment_verified !== true ||
        syncedBusiness.sharing_link_unlocked !== true ||
        syncedBusiness.plan !== verifiedPlan ||
        (syncedBusiness.subscriptionStatus || "").toUpperCase() !== nextStatusUpper ||
        (nextStatusUpper === "ACTIVE" &&
          String(syncedBusiness.subscription_status || "").toLowerCase() === "expired")
    );

    if (needsBizHealing) {
      const bizPatch: Record<string, any> = {
        plan: verifiedPlan,
        is_unlimited: verifiedPlan === "business" && nextStatusUpper === "ACTIVE",
        subscription_status: nextStatusLower,
        subscriptionStatus: nextStatusUpper,
        publicBookingStatus: "ACTIVE",
        publicBookingPauseReason: null,
        payment_verified: true,
        paymentVerified: true,
        sharing_link_unlocked: true,
        sharingLinkUnlocked: true,
        booking_quota_reached: false,
        updated_at: nowIso,
        updatedAt: nowIso,
      };
      if (validThrough) {
        bizPatch.paid_through_date = validThrough;
        bizPatch.subscription_expires_at = validThrough;
      }
      syncedBusiness = { ...syncedBusiness, ...bizPatch };
      if (businessId) {
        await db.collection("businesses").doc(businessId).set(bizPatch, { merge: true }).catch(() => {});
      }
    }

    // Bind pending subscription to this business if it came from pre-profile /pricing payment
    if (sub && subRef && (!sub.business_id || String(sub.business_id).startsWith("pending_")) && businessId) {
      sub = { ...sub, business_id: businessId, businessId: businessId };
      await subRef.update({ business_id: businessId, businessId: businessId, updated_at: nowIso }).catch(() => {});
    } else if (sub && subRef && hasValidVerifiedPaymentRecord && (resolvedSubSt === "EXPIRED" || resolvedSubSt === "PAUSED")) {
      const pricing = resolveTrustedPlanPricing(
        verifiedPlan,
        String(latestPay?.billing_period || "monthly").toLowerCase() === "yearly" ? "yearly" : "monthly"
      );
      const subPatch = {
        status: "active",
        subscriptionStatus: "ACTIVE",
        plan: verifiedPlan,
        plan_id: verifiedPlan,
        amount: pricing.amountInRupees,
        is_trial: false,
        is_unlimited: verifiedPlan === "business",
        payment_verification_status: "verified",
        paidThrough: validThrough,
        paid_through_date: validThrough,
        expires_at: validThrough,
        updated_at: nowIso,
      };
      sub = { ...sub, ...subPatch };
      await subRef.update(subPatch).catch(() => {});
    }

    if (syncedUser && (syncedUser.payment_verified !== true || syncedUser.plan !== verifiedPlan || String(syncedUser.subscriptionStatus || "").toUpperCase() === "EXPIRED")) {
      const userPatch = {
        payment_verified: true,
        paymentVerified: true,
        plan: verifiedPlan,
        subscription_status: nextStatusLower,
        subscriptionStatus: nextStatusUpper,
        accountStatus: nextStatusUpper === "TRIALING" ? "TRIAL_ACTIVE" : "ACTIVE",
        updatedAt: nowIso,
      };
      syncedUser = { ...syncedUser, ...userPatch };
      await db.collection("users").doc(uid).set(userPatch, { merge: true }).catch(() => {});
    }
  }

  const isExpired = Boolean(
    !isFounder &&
      !hasVerifiedActiveAccess &&
      (resolvedSubSt === "EXPIRED" ||
        (expIsoCandidates.length > 0 && latestFutureExpiryIso === null))
  );

  const entitlements = resolvePlanEntitlements({
    plan: verifiedPlan,
    amount: sub?.amount || latestPay?.amount,
    isUnlimited: syncedBusiness?.is_unlimited || sub?.is_unlimited,
    isFounder,
    isLifetimeFree: isFounder || syncedBusiness?.lifetime_free === true,
    isTrial: isActiveTrialSub && !isActivePaidSub && !hasValidVerifiedPaymentRecord,
    isActive: hasVerifiedActiveAccess && !quotaReachedOnStarter,
    isExpired,
    isCancelled: resolvedSubSt === "CANCELLED" && !isCancelledWithRemainingAccess,
    isManuallyPaused: isManuallyPaused || quotaReachedOnStarter,
    hasPaymentVerified: hasVerifiedActiveAccess || Boolean(syncedBusiness?.payment_verified || syncedUser?.payment_verified),
    validThrough,
    billingCycle: sub?.billing_cycle || sub?.billingFrequency || latestPay?.billing_period || syncedBusiness?.billing_cycle,
  });

  if (
    syncedBusiness &&
    !isFounder &&
    (quotaReachedOnStarter || isExpired || (!hasVerifiedActiveAccess && !isActiveTrialSub))
  ) {
    const targetPauseReason = quotaReachedOnStarter
      ? "QUOTA_EXCEEDED"
      : isExpired
      ? "PLAN_EXPIRED"
      : "PAYMENT_VERIFICATION_REQUIRED";
    if (
      String(syncedBusiness.publicBookingStatus || "").toUpperCase() !== "PAUSED" ||
      syncedBusiness.publicBookingPauseReason !== targetPauseReason
    ) {
      const pausePatch = {
        publicBookingStatus: "PAUSED",
        publicBookingPauseReason: targetPauseReason,
        updated_at: nowIso,
        updatedAt: nowIso,
      };
      syncedBusiness = { ...syncedBusiness, ...pausePatch };
      if (businessId) {
        await db.collection("businesses").doc(businessId).set(pausePatch, { merge: true }).catch(() => {});
      }
    }
  }

  return {
    business: syncedBusiness,
    subscription: sub,
    userData: syncedUser,
    entitlements,
  };
}

/**
 * Shared Server Guard: Enforces Premium (₹999 Business Suite) feature access on backend APIs.
 * Starter (₹499 Professional) and unpaid/paused accounts are rejected cleanly.
 */
export async function checkBusinessPremiumAccess(
  db: any,
  businessId: string
): Promise<{
  allowed: boolean;
  entitlements: PlanEntitlements;
  business: Record<string, any> | null;
  reason?: string;
}> {
  const busDoc = await db.collection("businesses").doc(businessId).get().catch(() => null);
  const busData = busDoc?.exists ? busDoc.data() || {} : null;
  const uid = String(busData?.owner_id || busData?.ownerUid || "").trim();
  const userEmail = busData?.owner_email ? String(busData.owner_email).toLowerCase().trim() : null;
  const userDoc = uid ? await db.collection("users").doc(uid).get().catch(() => null) : null;
  const userData = userDoc?.exists ? { uid, ...userDoc.data() } : null;

  const reconciled = await verifyAndSyncBusinessPaymentState({
    db,
    uid,
    userEmail,
    businessDoc: busDoc?.exists ? busDoc : null,
    userData,
    syncRazorpayIfNeeded: false,
  });

  const ent = reconciled.entitlements;
  const allowed = Boolean(
    ent.publicBookingUnlocked && (ent.plan === "business" || ent.isFounder || ent.isLifetimeFree)
  );

  return {
    allowed,
    entitlements: ent,
    business: reconciled.business,
    reason: allowed
      ? undefined
      : ent.plan !== "business"
      ? "Available on Premium (₹999/month). Upgrade to unlock."
      : "Active verified payment required to unlock Premium features.",
  };
}
