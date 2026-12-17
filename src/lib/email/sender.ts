import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { logNotificationDeliveryStatus } from "@/lib/notifications/deliveryLogger";
import { getPlatformBaseUrl, getPlatformDisplayHost } from "@/lib/config/domain";

export interface PaymentEmailParams {
  customerEmail: string;
  customerName?: string;
  businessName?: string;
  planName: string;
  billingCycle: string;
  amount: string | number;
  razorpayPaymentId: string;
  razorpaySubscriptionId?: string;
  paymentDate?: string;
  subscriptionStatus?: string;
  nextBillingDate?: string;
  customerUid?: string;
  isRenewal?: boolean;
}

/**
 * Builds the branded VISROSLOT responsive HTML email template.
 * Colors: Deep Navy (#101A2B), Royal Gold (#C49A46), Warm Gold (#D9B66E), White (#FFFFFF).
 */
export function buildPaymentEmailHtml(params: PaymentEmailParams): string {
  const isRenewal = Boolean(params.isRenewal);
  const subjectTitle = isRenewal
    ? "Subscription Renewed Successfully"
    : "Payment Successful – Welcome to VISROSLOT!";
  const greetingName = params.customerName || "Business Owner";
  const formattedAmount =
    typeof params.amount === "number"
      ? `₹${params.amount.toLocaleString("en-IN")}`
      : params.amount.startsWith("₹")
      ? params.amount
      : `₹${params.amount}`;
  const formattedDate =
    params.paymentDate ||
    new Date().toLocaleDateString("en-IN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  const baseUrl = getPlatformBaseUrl();
  const displayHost = getPlatformDisplayHost();
  const ctaUrl = `${baseUrl}/onboarding`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${subjectTitle}</title>
  <style>
    body { margin: 0; padding: 0; background-color: #F7F5F0; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #252525; }
    table { border-spacing: 0; }
    td { padding: 0; }
    img { border: 0; }
    .wrapper { width: 100%; table-layout: fixed; background-color: #F7F5F0; padding: 40px 0; }
    .main { background-color: #FFFFFF; margin: 0 auto; width: 100%; max-width: 600px; border-radius: 20px; overflow: hidden; border: 1px solid #E8E5DD; box-shadow: 0 4px 20px rgba(16, 26, 43, 0.05); }
    .header { background-color: #101A2B; padding: 36px 40px; text-align: center; }
    .logo-text { font-family: 'Manrope', sans-serif; font-size: 26px; font-weight: 900; letter-spacing: 2px; color: #FFFFFF; margin: 0; }
    .logo-gold { color: #C49A46; }
    .tagline { color: #D9B66E; font-size: 11px; font-weight: 700; letter-spacing: 3px; text-transform: uppercase; margin-top: 6px; }
    .content { padding: 40px; }
    .badge { display: inline-block; background-color: #ECFDF5; border: 1px solid #A7F3D0; color: #065F46; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; padding: 6px 14px; border-radius: 9999px; margin-bottom: 20px; }
    .h1 { font-family: 'Manrope', sans-serif; font-size: 24px; font-weight: 800; color: #101A2B; margin: 0 0 14px 0; line-height: 1.3; }
    .intro { font-size: 15px; line-height: 1.6; color: #4B5563; margin: 0 0 28px 0; }
    .receipt-box { background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 14px; padding: 24px; margin-bottom: 28px; }
    .receipt-title { font-family: 'Manrope', sans-serif; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; color: #C49A46; margin: 0 0 16px 0; }
    .receipt-table { width: 100%; font-size: 13px; }
    .receipt-row td { padding: 8px 0; border-bottom: 1px solid #EDF2F7; }
    .receipt-row:last-child td { border-bottom: none; }
    .label { color: #64748B; font-weight: 500; width: 45%; }
    .value { color: #0F172A; font-weight: 700; text-align: right; }
    .value-amount { color: #101A2B; font-size: 18px; font-weight: 900; }
    .next-box { background-color: #FFFDF9; border: 1px solid #F6EBD9; border-radius: 14px; padding: 22px; margin-bottom: 32px; }
    .next-title { font-size: 14px; font-weight: 800; color: #101A2B; margin: 0 0 8px 0; }
    .next-text { font-size: 13px; line-height: 1.5; color: #64748B; margin: 0; }
    .btn-container { text-align: center; margin: 32px 0; }
    .btn { display: inline-block; background-color: #C49A46; color: #FFFFFF !important; font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; text-decoration: none; padding: 16px 36px; border-radius: 12px; box-shadow: 0 4px 12px rgba(196, 154, 70, 0.3); }
    .footer { background-color: #101A2B; padding: 28px 40px; text-align: center; font-size: 12px; color: #94A3B8; }
    .footer-link { color: #C49A46; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <div class="wrapper">
    <table class="main" align="center">
      <!-- HEADER -->
      <tr>
        <td class="header" style="text-align: center; padding: 28px 24px;">
          <img src="${baseUrl}/assets/visroslot-circle-logo.png" alt="VISROSLOT" width="64" height="64" style="border-radius: 50%; display: block; margin: 0 auto 12px; border: 2px solid #C49A46;" />
          <h1 class="logo-text" style="margin: 0; font-family: 'Manrope', sans-serif; font-size: 26px; font-weight: 800; letter-spacing: 2px; color: #FFFFFF;">VISRO<span class="logo-gold" style="color: #C6A15B;">SLOT</span></h1>
          <div class="tagline" style="font-family: 'Inter', sans-serif; font-size: 10px; color: #C6A15B; letter-spacing: 2px; text-transform: uppercase; margin-top: 4px;">EVERY SLOT. SIMPLIFIED.</div>
        </td>
      </tr>

      <!-- BODY CONTENT -->
      <tr>
        <td class="content">
          <div class="badge">Payment Verified</div>
          <h2 class="h1">
            ${isRenewal ? "Your Subscription Has Renewed!" : "Welcome to VISROSLOT!"}
          </h2>
          <p class="intro">
            Dear ${greetingName},<br />
            Thank you for choosing VISROSLOT! Your subscription payment has been successfully verified and confirmed.
          </p>

          <!-- PAYMENT DETAILS BOX -->
          <div class="receipt-box">
            <div class="receipt-title">Payment Receipt & Details</div>
            <table class="receipt-table">
              <tr class="receipt-row">
                <td class="label">Customer Name</td>
                <td class="value">${greetingName}</td>
              </tr>
              ${
                params.businessName
                  ? `<tr class="receipt-row"><td class="label">Business Name</td><td class="value">${params.businessName}</td></tr>`
                  : ""
              }
              <tr class="receipt-row">
                <td class="label">Subscription Plan</td>
                <td class="value">${params.planName}</td>
              </tr>
              <tr class="receipt-row">
                <td class="label">Billing Cycle</td>
                <td class="value" style="text-transform: capitalize;">${params.billingCycle}</td>
              </tr>
              <tr class="receipt-row">
                <td class="label">Amount Paid</td>
                <td class="value value-amount">${formattedAmount}</td>
              </tr>
              <tr class="receipt-row">
                <td class="label">Payment ID</td>
                <td class="value" style="font-family: 'Inter', sans-serif; font-size: 12px;">${params.razorpayPaymentId}</td>
              </tr>
              ${
                params.razorpaySubscriptionId
                  ? `<tr class="receipt-row"><td class="label">Subscription ID</td><td class="value" style="font-family: 'Inter', sans-serif; font-size: 12px;">${params.razorpaySubscriptionId}</td></tr>`
                  : ""
              }
              <tr class="receipt-row">
                <td class="label">Payment Date</td>
                <td class="value">${formattedDate}</td>
              </tr>
              <tr class="receipt-row">
                <td class="label">Subscription Status</td>
                <td class="value" style="color: #059669; font-weight: 800;">${params.subscriptionStatus || "ACTIVE"}</td>
              </tr>
              ${
                params.nextBillingDate
                  ? `<tr class="receipt-row"><td class="label">Next Billing Date</td><td class="value">${params.nextBillingDate}</td></tr>`
                  : ""
              }
            </table>
          </div>

          <!-- WHAT'S NEXT -->
          <div class="next-box">
            <div class="next-title">What's Next?</div>
            <p class="next-text">
              Your payment is confirmed! You can now continue setting up your business profile, add services and staff, and start accepting online customer appointments.
            </p>
          </div>

          <!-- PRIMARY ACTION BUTTON -->
          <div class="btn-container">
            <a href="${ctaUrl}" target="_blank" class="btn">
              Continue to VISROSLOT &rarr;
            </a>
          </div>
        </td>
      </tr>

      <!-- FOOTER -->
      <tr>
        <td class="footer">
          <p style="margin: 0 0 8px 0;">
            Thank you for being part of VISROSLOT.<br />
            <strong>EVERY SLOT. SIMPLIFIED.</strong>
          </p>
          <p style="margin: 0; font-size: 11px; opacity: 0.8;">
            VISROSLOT SaaS Platform &bull;
            <a href="${baseUrl}" class="footer-link">${displayHost}</a>
          </p>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
}

/**
 * Sends a transactional payment confirmation email with server-side idempotency.
 * Safe failure: email delivery failure never impacts subscription activation.
 */
export async function sendPaymentConfirmationEmail(
  params: PaymentEmailParams
): Promise<{ success: boolean; messageId?: string; error?: string; alreadySent?: boolean }> {
  const { db } = getFirebaseAdmin();
  const paymentId = params.razorpayPaymentId;
  const emailType = params.isRenewal ? "RENEWAL_CONFIRMATION" : "INITIAL_PAYMENT";
  const idempotencyKey = `email_${paymentId}_${emailType}`;

  // 1. Idempotency Check in Firestore
  if (db && paymentId) {
    try {
      const existingLog = await db.collection("email_notifications").doc(idempotencyKey).get();
      if (existingLog.exists && existingLog.data()?.deliveryStatus === "SENT") {
        console.log(`[Email Idempotency] Email already sent for payment ${paymentId}. Skipping.`);
        return { success: true, alreadySent: true, messageId: existingLog.data()?.providerMessageId };
      }
    } catch (checkErr: any) {
      console.warn("[Email Idempotency Check Warning]:", checkErr.message);
    }
  }

  const subject = params.isRenewal
    ? "Subscription Renewed Successfully – VISROSLOT"
    : "Payment Successful – Welcome to VISROSLOT!";
  const html = buildPaymentEmailHtml(params);

  const resendApiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.EMAIL_FROM || "VISROSLOT <onboarding@resend.dev>";

  // 2. Fallback if Resend API key is not yet set in production
  if (!resendApiKey || resendApiKey.includes("placeholder")) {
    console.log(
      `[Transactional Email System] RESEND_API_KEY not configured. Transaction verified for ${params.customerEmail} (${paymentId}).`
    );

    if (db) {
      try {
        await db.collection("email_notifications").doc(idempotencyKey).set({
          paymentId,
          customerUid: params.customerUid || null,
          customerEmail: params.customerEmail,
          emailType,
          deliveryStatus: "PENDING_CONFIG",
          reason: "RESEND_API_KEY environment variable required for live SMTP dispatch",
          createdAt: new Date().toISOString(),
        });
      } catch (logErr) {}
    }

    return {
      success: true,
      error: "RESEND_API_KEY not configured. Notification recorded in database.",
    };
  }

  // 3. Dispatch via Resend REST API
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.customerEmail],
        subject,
        html,
      }),
    });

    const resData = await response.json();

    if (!response.ok) {
      console.error("[Email Dispatch Error from Resend]:", resData);
      if (db) {
        await db.collection("email_notifications").doc(idempotencyKey).set({
          paymentId,
          customerUid: params.customerUid || null,
          customerEmail: params.customerEmail,
          emailType,
          deliveryStatus: "FAILED",
          error: resData?.message || "Provider error",
          createdAt: new Date().toISOString(),
        });
      }
      const errCat =
        response.status === 401 || response.status === 403
          ? "AUTH_ERROR"
          : response.status === 429
          ? "RATE_LIMITED"
          : response.status >= 400 && response.status < 500
          ? "PROVIDER_REJECTED"
          : "PROVIDER_ERROR";
      await logNotificationDeliveryStatus({
        notificationId: idempotencyKey,
        businessId: (params as any).businessId || "platform",
        channel: "email",
        eventType: emailType,
        status: "FAILED",
        errorCategory: errCat,
      });
      return { success: false, error: resData?.message || "Email dispatch failed" };
    }

    const providerMessageId = resData.id;
    await logNotificationDeliveryStatus({
      notificationId: idempotencyKey,
      businessId: (params as any).businessId || "platform",
      channel: "email",
      eventType: emailType,
      status: "SENT",
      providerRefId: providerMessageId || null,
    });

    if (db) {
      await db.collection("email_notifications").doc(idempotencyKey).set({
        paymentId,
        customerUid: params.customerUid || null,
        customerEmail: params.customerEmail,
        emailType,
        deliveryStatus: "SENT",
        providerMessageId,
        sentAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      });
    }

    console.log(`[Email Dispatched] Confirmation sent to ${params.customerEmail} (ID: ${providerMessageId})`);
    return { success: true, messageId: providerMessageId };
  } catch (err: any) {
    console.error("[Email Exception]:", err);
    if (db) {
      try {
        await db.collection("email_notifications").doc(idempotencyKey).set({
          paymentId,
          customerUid: params.customerUid || null,
          customerEmail: params.customerEmail,
          emailType,
          deliveryStatus: "FAILED",
          error: err.message,
          createdAt: new Date().toISOString(),
        });
      } catch (e) {}
    }
    return { success: false, error: err.message };
  }
}

export type LifecycleEventType =
  | "VERIFICATION_PAYMENT_SUCCESSFUL"
  | "TRIAL_ACTIVATED"
  | "TRIAL_REMINDER_3DAY"
  | "TRIAL_REMINDER_5DAY"
  | "TRIAL_REMINDER_FINAL"
  | "AUTOPAY_AUTHORIZED"
  | "FIRST_MONTHLY_PAYMENT_SUCCESS"
  | "MONTHLY_RENEWAL_SUCCESS"
  | "REFUND_INITIATED"
  | "REFUND_PROCESSING"
  | "REFUND_PROCESSED"
  | "REFUND_COMPLETED"
  | "REFUND_FAILED"
  | "RECURRING_PAYMENT_FAILED"
  | "PLAN_UPGRADED"
  | "PLAN_DOWNGRADED"
  | "AUTOPAY_CANCELLED"
  | "SUBSCRIPTION_CANCELLED";

export interface LifecycleNotificationParams {
  eventType: LifecycleEventType;
  customerEmail: string;
  customerName?: string;
  businessName?: string;
  planName?: string;
  billingCycle?: string;
  amountRupees?: number;
  nextBillingDate?: string;
  paymentId?: string;
  refundId?: string;
  subscriptionId?: string;
  customerUid?: string;
  reason?: string;
  dedupKey?: string;
}

/**
 * Dispatches deduplicated transactional billing & AutoPay lifecycle notifications
 * using configured email provider (Resend or Brevo) with Firestore idempotency.
 */
export async function sendLifecycleNotificationEmail(
  params: LifecycleNotificationParams
): Promise<{ success: boolean; alreadySent?: boolean; messageId?: string; error?: string }> {
  const { db } = getFirebaseAdmin();
  const keyBase = params.dedupKey || params.paymentId || params.refundId || params.subscriptionId || params.customerEmail;
  const idempotencyKey = `lifecycle_${params.eventType}_${String(keyBase).replace(/[^a-zA-Z0-9_-]/g, "_")}`;

  if (db) {
    try {
      const existing = await db.collection("email_notifications").doc(idempotencyKey).get();
      if (existing.exists && existing.data()?.deliveryStatus === "SENT") {
        return {
          success: true,
          alreadySent: true,
          messageId: existing.data()?.providerMessageId,
        };
      }
    } catch {}
  }

  const baseUrl = getPlatformBaseUrl();
  const displayHost = getPlatformDisplayHost();
  const name = params.customerName || "Business Owner";
  const nextDateFormatted = params.nextBillingDate
    ? new Date(params.nextBillingDate).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Day 8";

  const copyMap: Record<LifecycleEventType, { subject: string; badge: string; heading: string; body: string }> = {
    TRIAL_ACTIVATED: {
      subject: "7-Day Trial Active & AutoPay Authorized – VISROSLOT",
      badge: "7-Day Trial Active",
      heading: "Your 7-day trial is ready",
      body: `AutoPay is authorized for <strong>${params.planName || "VISROSLOT"}</strong>. Your ₹2 verification payment (${params.paymentId || "verified"}) is automatically queued for refund to your original payment source. Your first scheduled charge of ₹${params.amountRupees || 499}/${params.billingCycle || "monthly"} is on <strong>${nextDateFormatted}</strong> unless cancelled.`,
    },
    REFUND_INITIATED: {
      subject: "₹2 Verification Refund Initiated – VISROSLOT",
      badge: "Refund Initiated",
      heading: "Your ₹2 verification refund is on the way",
      body: `We have initiated a full ₹2 refund (${params.refundId || "processing"}) back to your original UPI/bank account for payment ${params.paymentId || ""}.`,
    },
    REFUND_COMPLETED: {
      subject: "₹2 Verification Refund Completed – VISROSLOT",
      badge: "Refund Completed",
      heading: "Your ₹2 verification refund is completed",
      body: `Your ₹2 verification refund (${params.refundId || "completed"}) has been settled to your original payment source. Your 7-day trial continues without interruption.`,
    },
    REFUND_FAILED: {
      subject: "Action Notice: ₹2 Verification Refund Retry Scheduled – VISROSLOT",
      badge: "Refund Unsuccessful",
      heading: "We are retrying your ₹2 refund",
      body: `Our automated refund attempt for ₹2 (payment ${params.paymentId || ""}) could not be completed automatically${params.reason ? ` (${params.reason})` : ""}. Our support team has been alerted to resolve it immediately.`,
    },
    RECURRING_PAYMENT_FAILED: {
      subject: "Subscription Payment Unsuccessful – VISROSLOT",
      badge: "Payment Failed",
      heading: "Automatic subscription payment failed",
      body: `Your scheduled subscription renewal${params.amountRupees ? ` of ₹${params.amountRupees}` : ""} was unsuccessful${params.reason ? `: ${params.reason}` : ""}. Please visit your Subscription Settings to retry or update your UPI AutoPay mandate.`,
    },
    SUBSCRIPTION_CANCELLED: {
      subject: "AutoPay Subscription Cancelled – VISROSLOT",
      badge: "Cancelled",
      heading: "Your recurring AutoPay has been cancelled",
      body: `Your VISROSLOT AutoPay subscription has been cancelled. Your workspace data remains safely preserved and you can reactivate anytime from your billing dashboard.`,
    },
    VERIFICATION_PAYMENT_SUCCESSFUL: {
      subject: "₹2 Verification Payment Successful – VISROSLOT",
      badge: "Verified ₹2",
      heading: "Verification payment received",
      body: `Your ₹2 verification payment has been verified successfully. Your automatic full ₹2 refund is being initiated immediately.`,
    },
    REFUND_PROCESSING: {
      subject: "₹2 Verification Refund Processing – VISROSLOT",
      badge: "Refund Processing",
      heading: "Your ₹2 refund is processing",
      body: `Your automatic ₹2 verification refund is currently being processed by Razorpay and your bank. Bank credit timing depends on your payment method.`,
    },
    REFUND_PROCESSED: {
      subject: "₹2 Verification Refund Processed – VISROSLOT",
      badge: "Refund Processed",
      heading: "Your ₹2 refund has been processed",
      body: `Your automatic ₹2 verification refund has been processed by Razorpay. Please check your bank/UPI statement for credit.`,
    },
    TRIAL_REMINDER_3DAY: {
      subject: "Day 3 Trial Reminder – VISROSLOT 7-Day Free Trial",
      badge: "Trial Reminder",
      heading: "You are on Day 3 of your free trial",
      body: `Enjoy your VISROSLOT 7-day free trial at ₹0. Your first monthly subscription charge of ${params.amountRupees ? `₹${params.amountRupees}` : "your plan price"} is scheduled only after Day 7 (${params.nextBillingDate || "after trial expiry"}), and you can cancel anytime before then.`,
    },
    TRIAL_REMINDER_5DAY: {
      subject: "Day 5 Trial Reminder – VISROSLOT 7-Day Free Trial",
      badge: "Trial Reminder",
      heading: "Two days left in your free trial",
      body: `Your VISROSLOT 7-day free trial ends soon. No subscription charge applies during the trial. Unless cancelled, your authorized monthly AutoPay will process ${params.amountRupees ? `₹${params.amountRupees}` : "your plan price"} on ${params.nextBillingDate || "your first billing date"}.`,
    },
    TRIAL_REMINDER_FINAL: {
      subject: "Final Trial Reminder – Billing Starts Tomorrow – VISROSLOT",
      badge: "Final Trial Day",
      heading: "Tomorrow is your first monthly billing date",
      body: `Today is the final day (Day 7) of your free trial. Tomorrow (${params.nextBillingDate || "Day 8"}), your first monthly subscription payment of ${params.amountRupees ? `₹${params.amountRupees}` : "your plan price"} will be collected via AutoPay unless cancelled today.`,
    },
    AUTOPAY_AUTHORIZED: {
      subject: "Monthly AutoPay Authorized – VISROSLOT",
      badge: "AutoPay Active",
      heading: "Recurring AutoPay authorization confirmed",
      body: `Your Razorpay monthly AutoPay mandate is active for ${params.planName || "your selected plan"} (${params.amountRupees ? `₹${params.amountRupees}/month` : "monthly billing"}). First billing date: ${params.nextBillingDate || "scheduled per plan"}.`,
    },
    FIRST_MONTHLY_PAYMENT_SUCCESS: {
      subject: "First Monthly Subscription Payment Successful – VISROSLOT",
      badge: "Subscription Paid",
      heading: "Your monthly subscription is now active",
      body: `Your first monthly subscription payment${params.amountRupees ? ` of ₹${params.amountRupees}` : ""} succeeded. Next monthly renewal: ${params.nextBillingDate || "next month"}.`,
    },
    MONTHLY_RENEWAL_SUCCESS: {
      subject: "Monthly AutoPay Renewal Successful – VISROSLOT",
      badge: "Renewal Paid",
      heading: "Monthly subscription renewed automatically",
      body: `Your monthly VISROSLOT AutoPay renewal${params.amountRupees ? ` of ₹${params.amountRupees}` : ""} has been collected. Next billing date: ${params.nextBillingDate || "next month"}.`,
    },
    PLAN_UPGRADED: {
      subject: "Subscription Plan Upgraded – VISROSLOT",
      badge: "Plan Upgraded",
      heading: "Your VISROSLOT plan has been upgraded",
      body: `Your subscription has been upgraded to ${params.planName || "the new plan"}${params.amountRupees ? ` (₹${params.amountRupees}/month)` : ""}. No new trial applies to existing customers.`,
    },
    PLAN_DOWNGRADED: {
      subject: "Subscription Plan Downgrade Scheduled – VISROSLOT",
      badge: "Plan Updated",
      heading: "Your VISROSLOT plan downgrade is updated",
      body: `Your subscription has been updated to ${params.planName || "the selected plan"}${params.amountRupees ? ` (₹${params.amountRupees}/month)` : ""}. No new trial applies to existing customers.`,
    },
    AUTOPAY_CANCELLED: {
      subject: "AutoPay Mandate Cancelled – VISROSLOT",
      badge: "AutoPay Cancelled",
      heading: "Recurring AutoPay has been stopped",
      body: `Your VISROSLOT AutoPay mandate has been cancelled/revoked. No future recurring payments will be collected. You continue to keep access until your current paid/trial period ends (${params.nextBillingDate || "cycle end"}), and all business and appointment data remains preserved.`,
    },
  };

  const copy = copyMap[params.eventType];
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><title>${copy.subject}</title></head>
<body style="margin:0;padding:32px;background:#FAF9F6;font-family:'Inter',-apple-system,BlinkMacSystemFont,sans-serif;color:#161B18;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E6EBE5;border-radius:12px;overflow:hidden;">
    <div style="background:#123C30;padding:24px 32px;color:#FFFFFF;">
      <div style="font-weight:700;font-size:18px;letter-spacing:1px;">VISROSLOT</div>
      <div style="font-size:11px;color:#C6A15B;margin-top:4px;">${copy.badge}</div>
    </div>
    <div style="padding:28px 32px;">
      <h2 style="margin:0 0 12px 0;font-size:20px;color:#161B18;">${copy.heading}</h2>
      <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#374151;">Hi ${name},</p>
      <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#374151;">${copy.body}</p>
      <a href="${baseUrl}/app/subscription" style="display:inline-block;background:#123C30;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:8px;">Manage Subscription</a>
    </div>
    <div style="padding:16px 32px;border-top:1px solid #E6EBE5;font-size:12px;color:#6B7280;">
      VISROSLOT • <a href="${baseUrl}" style="color:#123C30;text-decoration:none;">${displayHost}</a>
    </div>
  </div>
</body></html>`;

  const resendApiKey = process.env.RESEND_API_KEY;
  const brevoApiKey = process.env.BREVO_API_KEY;
  const fromEmail = process.env.EMAIL_FROM || "VISROSLOT <onboarding@resend.dev>";

  try {
    let providerMessageId: string | undefined;
    if (resendApiKey && !resendApiKey.includes("placeholder")) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.customerEmail],
          subject: copy.subject,
          html,
        }),
      });
      const resData = await response.json();
      if (!response.ok) throw new Error(resData?.message || "Resend error");
      providerMessageId = resData.id;
    } else if (brevoApiKey && !brevoApiKey.includes("placeholder")) {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoApiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: "VISROSLOT", email: process.env.BREVO_FROM_EMAIL || "noreply@visroslot.com" },
          to: [{ email: params.customerEmail, name }],
          subject: copy.subject,
          htmlContent: html,
        }),
      });
      const resData = await response.json();
      if (!response.ok) throw new Error(resData?.message || "Brevo error");
      providerMessageId = resData.messageId;
    } else {
      if (db) {
        await db.collection("email_notifications").doc(idempotencyKey).set({
          eventType: params.eventType,
          customerUid: params.customerUid || null,
          customerEmail: params.customerEmail,
          deliveryStatus: "PENDING_CONFIG",
          createdAt: new Date().toISOString(),
        });
      }
      return { success: true, error: "No email provider API key configured; notification logged." };
    }

    if (db) {
      await db.collection("email_notifications").doc(idempotencyKey).set({
        eventType: params.eventType,
        customerUid: params.customerUid || null,
        customerEmail: params.customerEmail,
        deliveryStatus: "SENT",
        providerMessageId: providerMessageId || null,
        sentAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      });
    }

    return { success: true, messageId: providerMessageId };
  } catch (err: any) {
    if (db) {
      await db
        .collection("email_notifications")
        .doc(idempotencyKey)
        .set(
          {
            eventType: params.eventType,
            customerEmail: params.customerEmail,
            deliveryStatus: "FAILED",
            error: err.message,
            createdAt: new Date().toISOString(),
          },
          { merge: true }
        )
        .catch(() => {});
    }
    return { success: false, error: err.message };
  }
}

export async function sendVerificationOtpEmail(params: {
  toEmail: string;
  code: string;
  subject: string;
  purposeLabel?: string;
}): Promise<{ delivered: boolean; provider: "resend" | "brevo" | "none"; error?: string }> {
  const cleanEmail = String(params.toEmail || "").trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) {
    return { delivered: false, provider: "none", error: "INVALID_RECIPIENT" };
  }

  const html = `
    <div style="font-family:Inter,-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #E6EBE5;border-radius:16px;background:#FFFFFF;color:#161B18;">
      <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#046A38;">VISRO SLOT Verification</p>
      <h2 style="margin:0 0 12px 0;font-size:20px;">Your Verification Code</h2>
      <p style="margin:0 0 16px 0;font-size:14px;line-height:1.5;color:#4B5751;">Use this 6-digit code to verify your ${
        params.purposeLabel || "request"
      } on VISRO SLOT. It expires in 10 minutes.</p>
      <div style="margin:16px 0;padding:16px;border-radius:12px;background:#FAF9F3;border:1px solid #D8DED8;text-align:center;font-family:monospace;font-size:28px;font-weight:800;letter-spacing:0.25em;color:#123C30;">${
        params.code
      }</div>
      <p style="margin:12px 0 0 0;font-size:12px;color:#66736A;">If you did not request this code, you can ignore this email.</p>
    </div>
  `;

  const resendApiKey = process.env.RESEND_API_KEY;
  const brevoApiKey = process.env.BREVO_API_KEY;
  const fromEmail = process.env.EMAIL_FROM || "VISROSLOT <onboarding@resend.dev>";

  if (resendApiKey && !resendApiKey.includes("placeholder")) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [cleanEmail],
          subject: params.subject,
          html,
        }),
      });
      const resData = await response.json().catch(() => ({}));
      if (response.ok) {
        return { delivered: true, provider: "resend" };
      }
      console.error("[OTP Email Resend Error]:", response.status, resData?.message || resData);
      return {
        delivered: false,
        provider: "resend",
        error: String(resData?.message || `Resend rejected request (${response.status})`),
      };
    } catch (err: any) {
      return { delivered: false, provider: "resend", error: err?.message || "Resend network error" };
    }
  }

  if (brevoApiKey && !brevoApiKey.includes("placeholder")) {
    try {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoApiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: "VISROSLOT", email: process.env.BREVO_FROM_EMAIL || "noreply@visroslot.com" },
          to: [{ email: cleanEmail }],
          subject: params.subject,
          htmlContent: html,
        }),
      });
      const resData = await response.json().catch(() => ({}));
      if (response.ok) {
        return { delivered: true, provider: "brevo" };
      }
      console.error("[OTP Email Brevo Error]:", response.status, resData?.message || resData);
      return {
        delivered: false,
        provider: "brevo",
        error: String(resData?.message || `Brevo rejected request (${response.status})`),
      };
    } catch (err: any) {
      return { delivered: false, provider: "brevo", error: err?.message || "Brevo network error" };
    }
  }

  console.warn(`[OTP Email] No email provider key configured (RESEND_API_KEY / BREVO_API_KEY missing) for ${cleanEmail}.`);
  return { delivered: false, provider: "none", error: "EMAIL_PROVIDER_NOT_CONFIGURED" };
}
