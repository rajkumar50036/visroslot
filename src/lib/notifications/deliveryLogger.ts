import { getFirebaseAdmin } from "@/lib/firebase/admin";

export type NotificationDeliveryStatus = "QUEUED" | "SENT" | "DELIVERED" | "FAILED" | "UNKNOWN";

export interface NotificationDeliveryLogInput {
  notificationId: string;
  businessId: string;
  appointmentId?: string | null;
  channel: "email" | "push" | "sms" | "in_app";
  eventType: string;
  status: NotificationDeliveryStatus;
  providerRefId?: string | null;
  errorCategory?: string | null;
}

/**
 * Records a lightweight, idempotent notification delivery status entry
 * without storing secrets, tokens, or full message contents.
 * Never throws so booking creation is never disrupted.
 */
export async function logNotificationDeliveryStatus(
  input: NotificationDeliveryLogInput
): Promise<void> {
  try {
    const { db } = getFirebaseAdmin();
    if (!db || !input.notificationId || !input.businessId) return;

    const nowIso = new Date().toISOString();
    const docRef = db.collection("notification_delivery_logs").doc(input.notificationId);
    const existing = await docRef.get().catch(() => null);

    if (existing?.exists) {
      await docRef.update({
        status: input.status,
        provider_ref_id: input.providerRefId ?? null,
        error_category: input.errorCategory ? String(input.errorCategory).slice(0, 120) : null,
        updated_at: nowIso,
      });
      return;
    }

    await docRef.set({
      notification_id: input.notificationId,
      business_id: input.businessId,
      appointment_id: input.appointmentId ?? null,
      channel: input.channel,
      event_type: input.eventType,
      status: input.status,
      provider_ref_id: input.providerRefId ?? null,
      error_category: input.errorCategory ? String(input.errorCategory).slice(0, 120) : null,
      created_at: nowIso,
      updated_at: nowIso,
    });
  } catch (err) {
    console.warn("[NotificationDeliveryLog] Non-fatal logging error:", (err as any)?.message || err);
  }
}
