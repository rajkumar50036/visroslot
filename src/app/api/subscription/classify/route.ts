import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import {
  classifyCustomerForSubscription,
  mapToCanonicalFiveRefundLabel,
  VERIFICATION_TOKEN_RUPEES,
} from "@/lib/subscription/autopayLifecycle";

async function handleClassify(req: NextRequest, input: Record<string, any> = {}) {
  try {
    const { db } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req).catch(() => null);

    const userId = authUser?.uid || (typeof input.userId === "string" ? input.userId.trim() : null) || null;
    const email = authUser?.email || (typeof input.email === "string" ? input.email.trim().toLowerCase() : null) || null;
    const phone = (typeof input.phone === "string" ? input.phone.trim() : null) || null;
    const businessId =
      (typeof input.businessId === "string" ? input.businessId.trim() : null) ||
      null;
    const requestedPlan = (typeof input.plan === "string" ? input.plan.trim() : null) || "professional";
    const requestedCycle = (typeof input.cycle === "string" ? input.cycle.trim() : null) || "monthly";

    // Look up user's primary business if authenticated and no explicit businessId passed
    let resolvedBusinessId = businessId;
    if (!resolvedBusinessId && db && userId) {
      const userDoc = await db.collection("users").doc(userId).get().catch(() => null);
      if (userDoc?.exists) {
        resolvedBusinessId = userDoc.data()?.business_id || userDoc.data()?.businessId || null;
      }
      if (!resolvedBusinessId) {
        const bizSnap = await db
          .collection("businesses")
          .where("owner_id", "==", userId)
          .limit(1)
          .get()
          .catch(() => null);
        if (bizSnap && !bizSnap.empty) {
          resolvedBusinessId = bizSnap.docs[0].id;
        }
      }
    }

    const classification = await classifyCustomerForSubscription({
      db,
      userId,
      businessId: resolvedBusinessId,
      email,
      phone,
      requestedPlan,
      requestedCycle,
    });

    // If authenticated user, also attach verification/refund & payment history summary for Subscriber Dashboard
    let verificationSummary: any = null;
    let paymentHistory: any[] = [];
    let planChanges: any[] = [];
    let lastSuccessfulPayment: any = null;
    if (db && (userId || resolvedBusinessId)) {
      const [vpSnap, refSnap, paySnap, bizDoc, pcSnap] = await Promise.all([
        userId
          ? db.collection("verification_payments").where("user_id", "==", userId).get().catch(() => null)
          : resolvedBusinessId
          ? db.collection("verification_payments").where("business_id", "==", resolvedBusinessId).get().catch(() => null)
          : Promise.resolve(null),
        userId
          ? db.collection("refunds").where("user_id", "==", userId).get().catch(() => null)
          : resolvedBusinessId
          ? db.collection("refunds").where("business_id", "==", resolvedBusinessId).get().catch(() => null)
          : Promise.resolve(null),
        resolvedBusinessId
          ? db.collection("payments").where("business_id", "==", resolvedBusinessId).get().catch(() => null)
          : userId
          ? db.collection("payments").where("user_id", "==", userId).get().catch(() => null)
          : Promise.resolve(null),
        resolvedBusinessId
          ? db.collection("businesses").doc(resolvedBusinessId).get().catch(() => null)
          : Promise.resolve(null),
        resolvedBusinessId
          ? db.collection("plan_changes").where("business_id", "==", resolvedBusinessId).get().catch(() => null)
          : Promise.resolve(null),
      ]);

      const vpDocs = (vpSnap?.docs || [])
        .map((d: any) => ({ id: d.id, ...d.data() }))
        .sort((a: any, b: any) => String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || "")));
      const refDocs = (refSnap?.docs || [])
        .map((d: any) => ({ id: d.id, ...d.data() }))
        .sort((a: any, b: any) => String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || "")));

      if (vpDocs.length > 0 || refDocs.length > 0) {
        const latestVp = vpDocs[0] || {};
        const matchingRef =
          refDocs.find((r: any) => r.original_payment_id === latestVp.payment_id || r.refund_id === latestVp.refund_id) ||
          refDocs[0] ||
          {};
        const norm = mapToCanonicalFiveRefundLabel(
          matchingRef.refund_status_code ||
            matchingRef.razorpay_refund_status ||
            latestVp.status_code ||
            (latestVp.payment_status === "VERIFIED" ? "verification_payment_successful" : "refund_initiated")
        );
        verificationSummary = {
          verificationAmount: VERIFICATION_TOKEN_RUPEES,
          paymentId: latestVp.payment_id || matchingRef.original_payment_id || null,
          paymentStatus: latestVp.payment_status || "VERIFIED",
          refundAmount: VERIFICATION_TOKEN_RUPEES,
          refundStatusCode: norm.code,
          refundStatusLabel: norm.label,
          refundReferenceId: matchingRef.refund_id || latestVp.refund_id || null,
          errorMessage: matchingRef.error_message || null,
          updatedAt: matchingRef.updated_at || latestVp.updated_at || null,
        };
      }

      paymentHistory = (paySnap?.docs || [])
        .map((d: any) => ({ id: d.id, ...d.data() }))
        .sort((a: any, b: any) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
        .slice(0, 50)
        .map((p: any) => ({
          id: p.id,
          transactionId: p.razorpay_payment_id || p.payment_id || p.id,
          orderId: p.razorpay_order_id || p.order_id || null,
          subscriptionId: p.razorpay_subscription_id || p.subscription_id || null,
          date: p.paid_at || p.created_at || null,
          amount: Number(p.amount) || 0,
          currency: p.currency || "INR",
          status: p.status || "PAID",
          billingPeriod: p.billing_period || p.billing_cycle || "monthly",
          paymentMethod:
            p.payment_method ||
            p.method ||
            (p.verification_method === "SUPER_ADMIN_MANUAL" ? "admin_verified" : null) ||
            classification.activeSubscription?.paymentMethod ||
            null,
          recordType: p.record_type || null,
          isTrialAuthorization: Boolean(p.is_trial_authorization),
          type: p.type || "subscription_payment",
          plan: p.plan || null,
          invoiceUrl: `/api/subscription/invoice?paymentId=${encodeURIComponent(p.razorpay_payment_id || p.payment_id || p.id)}`,
        }));

      lastSuccessfulPayment =
        paymentHistory.find((p: any) => {
          const st = String(p.status || "").toUpperCase();
          return (st === "CAPTURED" || st === "PAID" || st === "SUCCESS") && Number(p.amount) > 2;
        }) || null;

      if (bizDoc?.exists) {
        const b = bizDoc.data() || {};
        if (classification.activeSubscription) {
          classification.activeSubscription.trialStartDate = b.trial_start_at || b.trialStartAt || b.trial_started_at || null;
          classification.activeSubscription.trialExpiryDate = b.trial_end_at || b.trialEndAt || b.trial_ends_at || null;
          classification.activeSubscription.cancellationStatus = b.cancellationStatus || (b.cancel_at_cycle_end ? "CANCELLED" : "ACTIVE");
          if (!classification.activeSubscription.paymentMethod) {
            classification.activeSubscription.paymentMethod =
              lastSuccessfulPayment?.paymentMethod || b.payment_method || null;
          }
          if (!classification.activeSubscription.tokenId && b.token_id) {
            classification.activeSubscription.tokenId = b.token_id;
          }
        }
      }

      planChanges = (pcSnap?.docs || [])
        .map((d: any) => ({ id: d.id, ...d.data() }))
        .sort((a: any, b: any) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
        .slice(0, 20);
    }

    return NextResponse.json({
      success: true,
      businessId: resolvedBusinessId,
      ...classification,
      verificationSummary,
      paymentHistory,
      planChanges,
      lastSuccessfulPayment,
    });
  } catch (err: any) {
    console.error("[Classify API Error]:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to classify customer eligibility" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  return handleClassify(req, {
    plan: searchParams.get("plan"),
    cycle: searchParams.get("cycle"),
    businessId: searchParams.get("businessId"),
    email: searchParams.get("email"),
    phone: searchParams.get("phone"),
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  return handleClassify(req, body);
}
