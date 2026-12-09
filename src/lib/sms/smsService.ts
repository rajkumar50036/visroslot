import { getFirebaseAdmin } from "@/lib/firebase/admin";

export type SmsProviderType = "sandbox" | "fast2sms" | "msg91";

export type SmsEventType =
  | "BOOKING_CONFIRMATION"
  | "REMINDER_24H"
  | "REMINDER_1H"
  | "STATUS_CONFIRMED"
  | "STATUS_RESCHEDULED"
  | "STATUS_CANCELLED"
  | "STATUS_COMPLETED"
  | "OWNER_NEW_BOOKING"
  | "OWNER_CANCELLATION"
  | "OWNER_RESCHEDULE"
  | "OWNER_UPCOMING";

export interface BusinessSmsSettings {
  enabled: boolean;
  bookingConfirmation: boolean;
  reminders: boolean;
  cancellation: boolean;
  rescheduling: boolean;
  completion: boolean;
  ownerAlerts: boolean;
  reminder24h: boolean;
  reminder1h: boolean;
}

export const DEFAULT_SMS_SETTINGS: BusinessSmsSettings = {
  enabled: true,
  bookingConfirmation: true,
  reminders: true,
  cancellation: true,
  rescheduling: true,
  completion: false,
  ownerAlerts: true,
  reminder24h: true,
  reminder1h: true,
};

export function normalizeIndianPhone(raw: string): string | null {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91") && /^91[6-9]\d{9}$/.test(digits)) {
    return `+${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

export function resolveSmsProvider(): SmsProviderType {
  const configured = String(process.env.SMS_PROVIDER || "").toLowerCase().trim();
  if (configured === "fast2sms" && process.env.FAST2SMS_API_KEY) return "fast2sms";
  if (configured === "msg91" && process.env.MSG91_AUTH_KEY) return "msg91";
  return "sandbox";
}

export function buildBookingConfirmationSms(params: {
  customerName: string;
  businessName: string;
  serviceName: string;
  appointmentDate: string;
  appointmentTime: string;
  bookingId: string;
  appointmentLink: string;
  qrCodeLink: string;
}): string {
  return [
    `Hello ${params.customerName},`,
    ``,
    `Your appointment at ${params.businessName} has been successfully booked!`,
    ``,
    `Service: ${params.serviceName}`,
    `Date: ${params.appointmentDate}`,
    `Time: ${params.appointmentTime}`,
    `Booking ID: ${params.bookingId}`,
    ``,
    `View your appointment:`,
    `${params.appointmentLink}`,
    ``,
    `Your appointment QR code:`,
    `${params.qrCodeLink}`,
    ``,
    `Thank you for choosing VISROSLOT!`,
  ].join("\n");
}

export async function sendSmsWithIdempotency(params: {
  businessId: string;
  appointmentId?: string;
  recipientPhone: string;
  recipientRole: "customer" | "owner";
  eventType: SmsEventType;
  message: string;
  idempotencyKey: string;
  dltTemplateId?: string;
}): Promise<{ ok: boolean; status: string; provider: SmsProviderType; skipped?: boolean; error?: string }> {
  const normalizedPhone = normalizeIndianPhone(params.recipientPhone);
  if (!normalizedPhone) {
    return { ok: false, status: "INVALID_PHONE", provider: resolveSmsProvider(), error: "Invalid mobile number" };
  }

  const { db } = getFirebaseAdmin();
  const provider = resolveSmsProvider();
  const nowIso = new Date().toISOString();

  // Idempotency check in Firestore
  if (db && params.idempotencyKey) {
    try {
      const existing = await db.collection("sms_logs").doc(params.idempotencyKey).get();
      if (existing.exists) {
        return { ok: true, status: "DUPLICATE_SKIPPED", provider, skipped: true };
      }
    } catch {
      // Continue safely
    }
  }

  let deliveryStatus: "DELIVERED" | "PENDING" | "FAILED" | "SANDBOX_LOGGED" = "SANDBOX_LOGGED";
  let providerMessageId = "";
  let errorMsg = "";
  const estimatedCostInr = provider === "sandbox" ? 0 : 0.2;

  try {
    if (provider === "fast2sms") {
      const apiKey = process.env.FAST2SMS_API_KEY || "";
      const senderId = process.env.FAST2SMS_SENDER_ID || "VISRSL";
      const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
        method: "POST",
        headers: {
          authorization: apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          route: params.dltTemplateId ? "dlt" : "q",
          sender_id: senderId,
          message: params.message,
          language: "english",
          flash: 0,
          numbers: normalizedPhone.replace(/^\+91/, ""),
          ...(params.dltTemplateId ? { template_id: params.dltTemplateId } : {}),
        }),
      });
      const json: any = await res.json().catch(() => ({}));
      if (res.ok && json?.return === true) {
        deliveryStatus = "DELIVERED";
        providerMessageId = String(json?.request_id || "");
      } else {
        deliveryStatus = "FAILED";
        errorMsg = String(json?.message || `Fast2SMS HTTP ${res.status}`);
      }
    } else if (provider === "msg91") {
      const authKey = process.env.MSG91_AUTH_KEY || "";
      const senderId = process.env.MSG91_SENDER_ID || "VISRSL";
      const res = await fetch("https://control.msg91.com/api/v5/flow/", {
        method: "POST",
        headers: {
          authkey: authKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          template_id: params.dltTemplateId || process.env.MSG91_DEFAULT_TEMPLATE_ID || "",
          sender: senderId,
          short_url: "1",
          mobiles: normalizedPhone.replace(/^\+/, ""),
          message: params.message,
        }),
      });
      const json: any = await res.json().catch(() => ({}));
      if (res.ok && json?.type === "success") {
        deliveryStatus = "DELIVERED";
        providerMessageId = String(json?.request_id || "");
      } else {
        deliveryStatus = "FAILED";
        errorMsg = String(json?.message || `MSG91 HTTP ${res.status}`);
      }
    } else {
      deliveryStatus = "SANDBOX_LOGGED";
    }
  } catch (err: any) {
    deliveryStatus = "FAILED";
    errorMsg = err?.message || "SMS gateway request failed";
  }

  if (db) {
    try {
      const docId = params.idempotencyKey || `sms_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await db.collection("sms_logs").doc(docId).set({
        id: docId,
        idempotency_key: params.idempotencyKey,
        business_id: params.businessId,
        appointment_id: params.appointmentId || null,
        recipient_phone: normalizedPhone,
        recipient_role: params.recipientRole,
        event_type: params.eventType,
        message: params.message,
        provider,
        provider_message_id: providerMessageId || null,
        status: deliveryStatus,
        error: errorMsg || null,
        estimated_cost_inr: estimatedCostInr,
        retry_count: 0,
        created_at: nowIso,
      });
    } catch (logErr) {
      console.error("[SMS Log Write Error]:", logErr);
    }
  }

  return {
    ok: deliveryStatus !== "FAILED",
    status: deliveryStatus,
    provider,
    error: errorMsg || undefined,
  };
}
