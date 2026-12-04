import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusiness } from "@/lib/auth/serverAuth";
import { cancelRazorpaySubscription } from "@/lib/subscription/razorpayServer";

/**
 * VISROSLOT — Server-Side Subscription Cancellation
 * Cancels auto-renewal at cycle end via Razorpay API and marks Firestore.
 * Preserves paid access until paid_through_date.
 */
export async function POST(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database service unavailable." }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    if (!body || !body.businessId) {
      const preAuth = await resolveAuthorizedBusiness(req, db, { businessId: "__missing__" });
      if (!preAuth.authorized && preAuth.status === 401) {
        return NextResponse.json({ error: preAuth.error }, { status: 401 });
      }
      return NextResponse.json({ error: "Missing businessId parameter." }, { status: 400 });
    }
    const { businessId, cancelImmediately = false, reason = "Customer requested cancellation" } = body;

    const authCheck = await resolveAuthorizedBusiness(req, db, { businessId });
    if (!authCheck.authorized) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    // Locate active subscription
    const subSnap = await db
      .collection("subscriptions")
      .where("business_id", "==", businessId)
      .limit(1)
      .get();

    if (subSnap.empty) {
      return NextResponse.json({ error: "No active subscription found for this business." }, { status: 404 });
    }

    const subDoc = subSnap.docs[0];
    const subData = subDoc.data();
    const razorpaySubId = subData.razorpay_subscription_id || subData.subscription_id;

    let razorpayCancelled = false;
    if (razorpaySubId && razorpaySubId.startsWith("sub_")) {
      try {
        await cancelRazorpaySubscription(razorpaySubId, !cancelImmediately);
        razorpayCancelled = true;
      } catch (rzpErr: any) {
        console.warn("[Cancel Subscription] Razorpay API notice:", rzpErr.message);
      }
    }

    const nowIso = new Date().toISOString();
    const paidThrough = subData.paid_through_date || subData.expires_at || "cycle end";

    await subDoc.ref.update({
      status: cancelImmediately ? "cancelled" : "active",
      subscriptionStatus: cancelImmediately ? "CANCELLED" : "ACTIVE",
      cancellation_status: "CANCELLED",
      cancel_at_cycle_end: !cancelImmediately,
      cancellation_reason: reason,
      cancelled_at: nowIso,
      updated_at: nowIso,
    });

    if (cancelImmediately) {
      await db.collection("businesses").doc(businessId).update({
        subscription_status: "cancelled",
        subscriptionStatus: "CANCELLED",
        publicBookingStatus: "PAUSED",
        publicBookingPauseReason: "SUBSCRIPTION_CANCELLED",
        updated_at: nowIso,
      });
    }

    return NextResponse.json({
      success: true,
      message: cancelImmediately
        ? "Subscription cancelled immediately."
        : `Auto-renewal cancelled successfully. Your paid access remains active until ${paidThrough}.`,
      razorpayCancelled,
      paidThroughDate: paidThrough,
      instructions: {
        note: "You can also manage or verify this recurring mandate directly inside your UPI App (PhonePe / Google Pay / Paytm).",
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to process cancellation." }, { status: 500 });
  }
}
