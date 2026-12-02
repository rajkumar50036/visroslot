import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getRazorpayServerConfig, refundRazorpayPayment } from "@/lib/subscription/razorpayServer";

/**
 * Razorpay Subscription Direct Callback Route
 * Handles browser redirects from Razorpay payment gateway after AutoPay mandate authorization.
 * Verifies signature, updates user & subscription status, and redirects immediately to Step 3 (Business Profile).
 */
export async function POST(req: NextRequest) {
  return handleCallback(req);
}

export async function GET(req: NextRequest) {
  return handleCallback(req);
}

async function handleCallback(req: NextRequest) {
  const rawForwardedHost = req.headers.get("x-forwarded-host") || "";
  const isInternalWorker = rawForwardedHost.includes("workers.dev");
  const baseUrl = (!isInternalWorker && rawForwardedHost)
    ? `${req.headers.get("x-forwarded-proto") || "https"}://${rawForwardedHost}`
    : "https://visroslot.pages.dev";

  try {
    const url = new URL(req.url);
    let paymentId: string | null = url.searchParams.get("razorpay_payment_id");
    let subscriptionId: string | null = url.searchParams.get("razorpay_subscription_id");
    let orderId: string | null = url.searchParams.get("razorpay_order_id");
    let signature: string | null = url.searchParams.get("razorpay_signature");
    let userId: string | null = url.searchParams.get("userId");
    let plan: string | null = url.searchParams.get("plan") || "professional";
    let cycle: string | null = url.searchParams.get("cycle") || "monthly";

    // If request has formData body (standard Razorpay POST redirect)
    if (req.method === "POST") {
      try {
        const contentType = req.headers.get("content-type") || "";
        if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
          const formData = await req.formData();
          paymentId = (formData.get("razorpay_payment_id") as string) || paymentId;
          subscriptionId = (formData.get("razorpay_subscription_id") as string) || subscriptionId;
          orderId = (formData.get("razorpay_order_id") as string) || orderId;
          signature = (formData.get("razorpay_signature") as string) || signature;
        } else if (contentType.includes("application/json")) {
          const jsonBody = await req.json();
          paymentId = jsonBody.razorpay_payment_id || paymentId;
          subscriptionId = jsonBody.razorpay_subscription_id || subscriptionId;
          orderId = jsonBody.razorpay_order_id || orderId;
          signature = jsonBody.razorpay_signature || signature;
        }
      } catch (parseErr) {
        console.warn("Could not parse POST body in callback, falling back to query params:", parseErr);
      }
    }

    const authCookieUid =
      req.cookies.get("visroslot_session")?.value ||
      req.cookies.get("slotora_session")?.value;

    userId = userId || authCookieUid || null;

    const config = getRazorpayServerConfig();
    const razorpayKeySecret = config.keySecret;

    // Validate Signature if available
    let isSignatureValid = true;
    if (razorpayKeySecret && !razorpayKeySecret.includes("placeholder") && signature) {
      if (paymentId && subscriptionId) {
        const payload = `${paymentId}|${subscriptionId}`;
        const expected = crypto.createHmac("sha256", razorpayKeySecret).update(payload).digest("hex");
        isSignatureValid = expected === signature;
      } else if (paymentId && orderId) {
        const payload = `${orderId}|${paymentId}`;
        const expected = crypto.createHmac("sha256", razorpayKeySecret).update(payload).digest("hex");
        isSignatureValid = expected === signature;
      }
    }

    if (!isSignatureValid) {
      console.error("[Callback Security Warning]: Invalid signature received in Razorpay callback.");
      return NextResponse.redirect(new URL("/checkout?error=invalid_signature", baseUrl), 303);
    }

    // Persist verified trial status in Firestore
    const { db } = getFirebaseAdmin();
    const nowIso = new Date().toISOString();
    const trialEndIso = new Date(Date.now() + 7 * 86400000).toISOString();

    if (db && userId) {
      try {
        await db.collection("users").doc(userId).set(
          {
            plan: plan || "professional",
            billing_cycle: cycle || "monthly",
            subscription_status: "trialing",
            subscriptionStatus: "TRIALING",
            payment_verified: true,
            paymentVerified: true,
            is_trial: true,
            trial_used: true,
            trial_started_at: nowIso,
            trial_expires_at: trialEndIso,
            subscription_expires_at: trialEndIso,
            onboarding_step: 3,
            updatedAt: nowIso,
          },
          { merge: true }
        );

        if (subscriptionId || orderId) {
          const subRecord = {
            user_id: userId,
            plan: plan || "professional",
            billing_cycle: cycle || "monthly",
            razorpay_subscription_id: subscriptionId || orderId,
            order_id: orderId || null,
            payment_id: paymentId || `pay_${Date.now()}`,
            status: "TRIALING",
            subscriptionStatus: "TRIALING",
            mandateStatus: "AUTHORIZED",
            is_trial: true,
            trialStart: nowIso,
            trialEnd: trialEndIso,
            paidThrough: trialEndIso,
            auto_debit_enabled: true,
            created_at: nowIso,
            updated_at: nowIso,
          };

          await db.collection("subscriptions").doc(subscriptionId || orderId || `sub_${userId}`).set(subRecord, { merge: true });
        }
      } catch (dbErr) {
        console.error("Firestore update error in subscription callback:", dbErr);
      }
    }

    // Process immediate ₹2 refund if payment was captured
    if (paymentId && paymentId.startsWith("pay_")) {
      try {
        await refundRazorpayPayment(paymentId, 200, {
          reason: "AutoPay Verification Token Immediate Reversal",
          notes: { userId: userId || "", subscriptionId: subscriptionId || "" },
        });
      } catch (rfErr: any) {
        console.warn("Auto refund notice in callback:", rfErr.message);
      }
    }

    // DIRECT REDIRECT TO NEXT STEP: VERIFICATION COMPLETED -> CREATE BUSINESS ACCOUNT & BOOKING LINK
    const redirectUrl = new URL(
      `/create-business-profile?verified=true${userId ? `&uid=${encodeURIComponent(userId)}` : ""}`,
      baseUrl
    );
    const response = NextResponse.redirect(redirectUrl, 303);

    // Ensure session cookie is refreshed
    if (userId) {
      response.cookies.set("visroslot_session", userId, {
        path: "/",
        maxAge: 604800,
        sameSite: "lax",
      });
      response.cookies.set("slotora_session", userId, {
        path: "/",
        maxAge: 604800,
        sameSite: "lax",
      });
    }

    return response;
  } catch (err: any) {
    console.error("Error in subscription callback:", err);
    return NextResponse.redirect(new URL("/create-business-profile", baseUrl), 303);
  }
}
