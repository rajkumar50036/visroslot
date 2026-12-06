import { Firestore, collection, query, where, getDocs, doc, getDoc } from "firebase/firestore";
import { Business } from "@/types/database";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import type { PlanEntitlements } from "@/lib/subscription/planEntitlements";

export interface UserBusinessContext {
  userId: string;
  userEmail: string;
  isOwner: boolean;
  isFounder: boolean;
  lifetimeFree: boolean;
  business: Business | null;
  subscription: any | null;
  plan: "professional" | "business";
  userData?: Record<string, any> | null;
  entitlements?: PlanEntitlements | null;
}

export const OWNER_EMAIL = "rajkumar50036@gmail.com";

function pickPrimarySubscriptionData(docs: any[]): any | null {
  if (!docs || docs.length === 0) return null;
  const score = (x: any) => {
    const st = String(x?.subscriptionStatus || x?.status || "").toUpperCase();
    if (st === "SUPERSEDED") return 0;
    const expStr = x?.paidThrough || x?.paid_through_date || x?.expires_at || x?.trialEndAt || x?.trial_end_at;
    const expMs = expStr ? new Date(expStr).getTime() : NaN;
    const hasFuture = Number.isFinite(expMs) && expMs > Date.now();
    if (st === "ACTIVE" && (hasFuture || !expStr)) return 6;
    if (st === "AUTHENTICATED" && (hasFuture || !expStr)) return 5;
    if ((st === "TRIALING" || st === "TRIAL") && (hasFuture || !expStr)) return 5;
    if (st === "ACTIVE") return 4;
    if (st === "TRIALING" || st === "TRIAL") return 3;
    if ((st === "CANCELLED" || st === "HALTED" || st === "EXPIRED") && hasFuture) return 3;
    if (st === "CANCELLED" || st === "HALTED" || st === "EXPIRED") return 2;
    return 1;
  };
  const sorted = [...docs].sort((a, b) => {
    const da = a.data() || {};
    const dbData = b.data() || {};
    return (
      score(dbData) - score(da) ||
      String(dbData.updated_at || dbData.created_at || "").localeCompare(
        String(da.updated_at || da.created_at || "")
      )
    );
  });
  return { id: sorted[0].id, ...sorted[0].data() };
}

/**
 * Loads the authenticated user's strictly private business profile, reconciled against server payment verification.
 * NEVER leaks or falls back to another user's business profile.
 */
export async function getUserPersonalBusiness(
  db: Firestore,
  uid: string,
  emailHint?: string | null
): Promise<UserBusinessContext> {
  const result: UserBusinessContext = {
    userId: uid,
    userEmail: emailHint || "",
    isOwner: false,
    isFounder: false,
    lifetimeFree: false,
    business: null,
    subscription: null,
    plan: "professional",
    userData: null,
    entitlements: null,
  };

  if (!uid) return result;

  // Run authoritative server context sync in parallel in the browser so stale client cache or unlinked payments heal immediately
  const serverCtxPromise =
    typeof window !== "undefined"
      ? authFetch("/api/business/context", { cache: "no-store" })
          .then((r) => (r.ok ? r.json().catch(() => null) : null))
          .catch(() => null)
      : Promise.resolve(null);

  try {
    // 1. Fetch User Record to verify Identity & Claims
    const userSnap = await getDoc(doc(db, "users", uid));
    const userData = userSnap.exists() ? userSnap.data() : null;
    result.userData = userData;
    const userEmail = (userData?.email || emailHint || "").toLowerCase().trim();
    result.userEmail = userEmail;

    const isPlatformOwner =
      userEmail === OWNER_EMAIL ||
      (userData?.role === "OWNER" && userData?.lifetime_free === true);

    if (isPlatformOwner) {
      result.isOwner = true;
      result.isFounder = true;
      result.lifetimeFree = true;
      result.plan = "business";
    }

    // 2. Query Strictly by owner_id
    let busSnap = await getDocs(
      query(collection(db, "businesses"), where("owner_id", "==", uid))
    );

    // Fallback: If not found by UID, check if owner_email matches (for the verified user only)
    if (busSnap.empty && userEmail) {
      busSnap = await getDocs(
        query(collection(db, "businesses"), where("owner_email", "==", userEmail))
      );
    }

    // 3. Privacy Rule: If user has a business, load ONLY their business
    if (!busSnap.empty) {
      const bDoc = busSnap.docs[0];
      const bData = bDoc.data();
      result.business = { id: bDoc.id, ...bData } as Business;

      // 4. Collect subscriptions across BOTH business_id and user_id so active plan always wins
      const [subByBus, subByUid] = await Promise.all([
        getDocs(query(collection(db, "subscriptions"), where("business_id", "==", bDoc.id))).catch(() => ({ empty: true, docs: [] })),
        getDocs(query(collection(db, "subscriptions"), where("user_id", "==", uid))).catch(() => ({ empty: true, docs: [] })),
      ]);
      const seen = new Set<string>();
      const mergedDocs: any[] = [];
      for (const d of [...(subByBus.docs || []), ...(subByUid.docs || [])]) {
        if (!seen.has(d.id)) {
          seen.add(d.id);
          mergedDocs.push(d);
        }
      }
      if (mergedDocs.length > 0) {
        result.subscription = pickPrimarySubscriptionData(mergedDocs);
      }

      const sData = result.subscription;
      const subPlan = (sData?.plan || sData?.plan_id || "").toLowerCase();
      const busPlan = (bData.plan || "").toLowerCase();

      const isBusinessPlan =
        isPlatformOwner ||
        bData.lifetime_free === true ||
        bData.is_unlimited === true ||
        sData?.is_unlimited === true ||
        sData?.amount === 999 ||
        sData?.amount === 9990 ||
        busPlan.includes("business") ||
        busPlan.includes("999") ||
        subPlan.includes("business") ||
        subPlan.includes("999");

      if (isBusinessPlan) {
        result.plan = "business";
        if (isPlatformOwner || bData.lifetime_free) {
          result.lifetimeFree = true;
        }
      } else {
        result.plan = "professional";
      }
    } else {
      // User does NOT have a business yet, but MAY ALREADY HAVE A VERIFIED SUBSCRIPTION!
      result.business = null;

      // Query subscription directly by authenticated user_id
      const userSubSnap = await getDocs(
        query(collection(db, "subscriptions"), where("user_id", "==", uid))
      );

      if (!userSubSnap.empty) {
        result.subscription = pickPrimarySubscriptionData(userSubSnap.docs);
        const sData = result.subscription;
        const subPlan = (sData?.plan || sData?.plan_id || "").toLowerCase();
        if (
          isPlatformOwner ||
          sData?.is_unlimited === true ||
          sData?.amount === 999 ||
          sData?.amount === 9990 ||
          subPlan.includes("business") ||
          subPlan.includes("999")
        ) {
          result.plan = "business";
        } else {
          result.plan = "professional";
        }
      } else if (userData?.subscription_status === "active" || userData?.subscription_status === "TRIALING") {
        // Fallback from user record
        result.subscription = {
          plan: userData.plan || "professional",
          status: userData.subscription_status,
          subscription_id: userData.subscription_id || null,
          paid_through_date: userData.paid_through_date || null,
        };
        result.plan = userData.plan === "business" ? "business" : "professional";
      } else {
        result.subscription = null;
      }
    }
  } catch (err) {
    console.warn("Client Firestore lookup blocked/unavailable, falling back to authenticated server context:", err);
  }

  // Merge authoritative server-verified payment, subscription, business & plan entitlements
  const ctxJson = await serverCtxPromise;
  if (ctxJson?.success) {
    if (ctxJson.userData) {
      result.userData = { ...(result.userData || {}), ...ctxJson.userData };
      if (ctxJson.userData.email && !result.userEmail) {
        result.userEmail = String(ctxJson.userData.email).toLowerCase().trim();
      }
    }
    const emailLower = (result.userEmail || "").toLowerCase().trim();
    const isPlatOwner =
      emailLower === OWNER_EMAIL ||
      (result.userData?.role === "OWNER" && result.userData?.lifetime_free === true);
    if (isPlatOwner) {
      result.isOwner = true;
      result.isFounder = true;
      result.lifetimeFree = true;
      result.plan = "business";
    }
    if (ctxJson.business) {
      result.business = ctxJson.business as Business;
    }
    if (ctxJson.subscription) {
      result.subscription = ctxJson.subscription;
    }
    if (ctxJson.entitlements) {
      result.entitlements = ctxJson.entitlements as PlanEntitlements;
      if (ctxJson.entitlements.plan === "business" || ctxJson.entitlements.plan === "professional") {
        result.plan = ctxJson.entitlements.plan;
      }
      if (ctxJson.entitlements.isLifetimeFree) {
        result.lifetimeFree = true;
      }
    } else if (result.business || result.subscription) {
      const bData: any = result.business || {};
      const sData: any = result.subscription;
      const subPlan = String(sData?.plan || sData?.plan_id || "").toLowerCase();
      const busPlan = String(bData.plan || "").toLowerCase();
      const isBusinessPlan =
        isPlatOwner ||
        bData.lifetime_free === true ||
        bData.is_unlimited === true ||
        sData?.is_unlimited === true ||
        sData?.amount === 999 ||
        sData?.amount === 9990 ||
        busPlan.includes("business") ||
        busPlan.includes("999") ||
        subPlan.includes("business") ||
        subPlan.includes("999");
      result.plan = isBusinessPlan ? "business" : "professional";
    }
  }

  return result;
}
