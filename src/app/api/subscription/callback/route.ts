import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import {
  callRazorpayApi,
  fetchRazorpaySubscription,
  getRazorpayServerConfig,
  refundRazorpayPayment,
} from "@/lib/subscription/razorpayServer";
import { resolveTrustedPlanPricing } from "@/lib/subscription/autopayLifecycle";

const CANONICAL_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL || "https://visroslot.pages.dev";

/**
 * Razorpay Subscription Direct Callback Route
 * - Fail-closed cryptographic HMAC-SHA256 verification.
 * - Never trusts ?userId=, unsigned cookies, or query ?plan=/?cycle= to escalate privileges or mint sessions.
 * - Derives target owner identity & plan from verified session + Razorpay payment/subscription metadata.
 */
export async function POST(req: NextRequest) {
  return handleCallback(req);
}

export async function GET(req: NextRequest) {
  return handleCallback(req);
}

async function handleCallback(req: NextRequest) {
  const baseUrl = CANONICAL_BASE_URL.replace(/\/+$/, "");

  try {
    const url = new URL(req.url);
    let paymentId: string | null = url.searchParams.get("razorpay_payment_id");
    let subscriptionId: string | null = url.searchParams.get("razorpay_subscription_id");
    let orderId: string | null = url.searchParams.get("razorpay_order_id");
    let signature: string | null = url.searchParams.get("razorpay_signature");

    if (req.method === "POST") {
      try {
        const contentType = req.headers.get("content-type") || "";
        if (
          contentType.includes("application/x-www-form-urlencoded") ||
          contentType.includes("multipart/form-data")
        ) {
          const formData = await req.formData();
          paymentId = (formData.get("razorpay_payment_id") as string) || paymentId;
          subscriptionId =
            (formData.get("razorpay_subscription_id") as string) || subscriptionId;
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
        console.warn("Could not parse POST body in callback:", parseErr);
      }
    }

    const config = getRazorpayServerConfig();
    const razorpayKeySecret = config.keySecret;

    let isSignatureValid = false;
    if (
      razorpayKeySecret &&
      !razorpayKeySecret.includes("placeholder") &&
      signature &&
      paymentId
    ) {
      let payload = "";
      if (subscriptionId) {
        payload = `${paymentId}|${subscriptionId}`;
      } else if (orderId) {
        payload = `${orderId}|${paymentId}`;
      }
      if (payload) {
        const expected = crypto
          .createHmac("sha256", razorpayKeySecret)
          .update(payload)
          .digest("hex");
        const expBuf = Buffer.from(expected, "utf8");
        const sigBuf = Buffer.from(signature, "utf8");
        isSignatureValid =
          expBuf.length === sigBuf.length && crypto.timingSafeEqual(expBuf, sigBuf);
      }
    }

    if (!isSignatureValid) {
      console.error("[Callback Security Warning]: Invalid signature received in Razorpay callback.");
      return NextResponse.redirect(new URL("/pricing?error=invalid_signature", baseUrl), 303);
    }

    const { db } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);

    // Fetch authoritative details from Razorpay so plan/userId cannot be forged via query parameters
    let pDetails: any = null;
    if (paymentId && paymentId.startsWith("pay_")) {
      pDetails = await callRazorpayApi(`/payments/${paymentId}`).catch(() => null);
    }
    let subDetails: any = null;
    if (subscriptionId && subscriptionId.startsWith("sub_")) {
      subDetails = await fetchRazorpaySubscription(subscriptionId).catch(() => null);
    }

    const rzpOwnerUid =
      String(subDetails?.notes?.userId || pDetails?.notes?.userId || "").trim() || null;

    // Strict ownership enforcement: reject mismatch between authenticated session and Razorpay notes.userId
    if (authUser && rzpOwnerUid && rzpOwnerUid !== authUser.uid && !authUser.isPlatformOwner) {
      console.error("[Callback Security Warning]: Payment userId mismatch blocked.");
      return NextResponse.redirect(new URL("/pricing?error=unauthorized_payment", baseUrl), 303);
    }

    const verifiedUserId = authUser?.uid || rzpOwnerUid;
    if (!verifiedUserId) {
      return NextResponse.redirect(new URL("/login?next=/pricing", baseUrl), 303);
    }

    const trustedNotes = subDetails?.notes || pDetails?.notes || {};
    const pricing = resolveTrustedPlanPricing(
      trustedNotes.plan || "professional",
      trustedNotes.cycle || "monthly"
    );

    const nowIso = new Date().toISOString();
    const trialEndIso = new Date(Date.now() + 7 * 86400000).toISOString();

    if (db) {
      try {
        await db.collection("users").doc(verifiedUserId).set(
          {
            plan: pricing.planId,
            billing_cycle: pricing.cycle,
            subscription_status: "trialing",
            subscriptionStatus: "TRIALING",
            payment_verified: true,
            paymentVerified: true,
            is_unlimited: pricing.planId === "business",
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
            user_id: verifiedUserId,
            plan: pricing.planId,
            billing_cycle: pricing.cycle,
            razorpay_subscription_id: subscriptionId || orderId,
            order_id: orderId || null,
            payment_id: paymentId,
            status: "TRIALING",
            subscriptionStatus: "TRIALING",
            mandateStatus: "AUTHORIZED",
            is_trial: true,
            is_unlimited: pricing.planId === "business",
            trialStart: nowIso,
            trialEnd: trialEndIso,
            paidThrough: trialEndIso,
            auto_debit_enabled: true,
            created_at: nowIso,
            updated_at: nowIso,
          };

          await db
            .collection("subscriptions")
            .doc(subscriptionId || orderId || `sub_${verifiedUserId}`)
            .set(subRecord, { merge: true });
        }
      } catch (dbErr) {
        console.error("Firestore update error in subscription callback:", dbErr);
      }
    }

    // Process instant ₹2 refund ONLY if verified as an exact ₹2 AutoPay mandate verification
    if (paymentId && paymentId.startsWith("pay_") && pDetails) {
      try {
        const isAutoPayToken =
          Number(pDetails.amount) === 200 &&
          pDetails.notes?.record_type !== "SUBSCRIPTION_PAYMENT" &&
          pDetails.notes?.isTrial !== "false" &&
          (Boolean(subscriptionId) ||
            Boolean(pDetails.subscription_id) ||
            Boolean(pDetails.invoice_id) ||
            pDetails.notes?.isTrial === "true");

        if (isAutoPayToken) {
          await refundRazorpayPayment({
            paymentId,
            amountInPaise: 200,
            autopayVerificationOnly: true,
            verifiedSubscriptionId: subscriptionId || pDetails.subscription_id || undefined,
            notes: {
              reason: "AutoPay Verification Token Instant Reversal",
              userId: verifiedUserId,
              subscriptionId: subscriptionId || "",
            },
          });
        }
      } catch (rfErr: any) {
        console.warn("Auto refund notice in callback:", rfErr.message);
      }
    }

    // Never mint a fresh session cookie inside callback unless caller was already authenticated
    const redirectUrl = new URL("/create-business-profile?verified=true", baseUrl);
    return NextResponse.redirect(redirectUrl, 303);
  } catch (err: any) {
    console.error("Error in subscription callback:", err);
    return NextResponse.redirect(new URL("/create-business-profile", baseUrl), 303);
  }
}
