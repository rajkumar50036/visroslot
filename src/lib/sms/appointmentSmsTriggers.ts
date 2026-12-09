import {
  buildBookingConfirmationSms,
  DEFAULT_SMS_SETTINGS,
  BusinessSmsSettings,
  sendSmsWithIdempotency,
} from "@/lib/sms/smsService";

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "https://visroslot.com";

export function mergeSmsSettings(raw: any): BusinessSmsSettings {
  return {
    ...DEFAULT_SMS_SETTINGS,
    ...(raw && typeof raw === "object" ? raw : {}),
  };
}

export async function triggerBookingConfirmationSms(params: {
  businessId: string;
  businessName: string;
  ownerPhone?: string | null;
  smsSettings?: any;
  appointmentId: string;
  bookingReference: string;
  managementToken: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  appointmentDate: string;
  appointmentTime: string;
}) {
  const settings = mergeSmsSettings(params.smsSettings);
  if (!settings.enabled) return;

  const appointmentLink = `${BASE_URL}/book/manage/${params.managementToken}`;
  const qrCodeLink = `${BASE_URL}/verify-booking/${params.managementToken}`;

  if (settings.bookingConfirmation && params.customerPhone) {
    const msg = buildBookingConfirmationSms({
      customerName: params.customerName,
      businessName: params.businessName,
      serviceName: params.serviceName,
      appointmentDate: params.appointmentDate,
      appointmentTime: params.appointmentTime,
      bookingId: params.bookingReference,
      appointmentLink,
      qrCodeLink,
    });

    await sendSmsWithIdempotency({
      businessId: params.businessId,
      appointmentId: params.appointmentId,
      recipientPhone: params.customerPhone,
      recipientRole: "customer",
      eventType: "BOOKING_CONFIRMATION",
      message: msg,
      idempotencyKey: `booking_confirm_${params.appointmentId}`,
      dltTemplateId: process.env.DLT_TEMPLATE_BOOKING_CONFIRM,
    });
  }

  if (settings.ownerAlerts && params.ownerPhone) {
    const ownerMsg = `New VISROSLOT Booking (${params.bookingReference}): ${params.customerName} booked ${params.serviceName} on ${params.appointmentDate} at ${params.appointmentTime}.`;
    await sendSmsWithIdempotency({
      businessId: params.businessId,
      appointmentId: params.appointmentId,
      recipientPhone: params.ownerPhone,
      recipientRole: "owner",
      eventType: "OWNER_NEW_BOOKING",
      message: ownerMsg,
      idempotencyKey: `owner_new_booking_${params.appointmentId}`,
    });
  }
}

export async function triggerAppointmentStatusSms(params: {
  businessId: string;
  businessName: string;
  ownerPhone?: string | null;
  smsSettings?: any;
  appointmentId: string;
  bookingReference: string;
  managementToken: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  appointmentDate: string;
  appointmentTime: string;
  newStatus: "CONFIRMED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED";
}) {
  const settings = mergeSmsSettings(params.smsSettings);
  if (!settings.enabled) return;

  const appointmentLink = `${BASE_URL}/book/manage/${params.managementToken}`;

  if (params.newStatus === "CANCELLED" && settings.cancellation && params.customerPhone) {
    await sendSmsWithIdempotency({
      businessId: params.businessId,
      appointmentId: params.appointmentId,
      recipientPhone: params.customerPhone,
      recipientRole: "customer",
      eventType: "STATUS_CANCELLED",
      message: `Hello ${params.customerName}, your appointment (${params.bookingReference}) at ${params.businessName} on ${params.appointmentDate} at ${params.appointmentTime} has been cancelled.`,
      idempotencyKey: `status_cancelled_${params.appointmentId}`,
    });
    if (settings.ownerAlerts && params.ownerPhone) {
      await sendSmsWithIdempotency({
        businessId: params.businessId,
        appointmentId: params.appointmentId,
        recipientPhone: params.ownerPhone,
        recipientRole: "owner",
        eventType: "OWNER_CANCELLATION",
        message: `VISROSLOT Alert: ${params.customerName} cancelled booking ${params.bookingReference} (${params.appointmentDate} ${params.appointmentTime}).`,
        idempotencyKey: `owner_cancelled_${params.appointmentId}`,
      });
    }
  } else if (params.newStatus === "RESCHEDULED" && settings.rescheduling && params.customerPhone) {
    await sendSmsWithIdempotency({
      businessId: params.businessId,
      appointmentId: params.appointmentId,
      recipientPhone: params.customerPhone,
      recipientRole: "customer",
      eventType: "STATUS_RESCHEDULED",
      message: `Hello ${params.customerName}, your appointment (${params.bookingReference}) at ${params.businessName} has been rescheduled to ${params.appointmentDate} at ${params.appointmentTime}. View: ${appointmentLink}`,
      idempotencyKey: `status_rescheduled_${params.appointmentId}_${params.appointmentDate}_${params.appointmentTime}`,
    });
  } else if (params.newStatus === "COMPLETED" && settings.completion && params.customerPhone) {
    await sendSmsWithIdempotency({
      businessId: params.businessId,
      appointmentId: params.appointmentId,
      recipientPhone: params.customerPhone,
      recipientRole: "customer",
      eventType: "STATUS_COMPLETED",
      message: `Thank you ${params.customerName} for visiting ${params.businessName}! Your ${params.serviceName} appointment (${params.bookingReference}) is completed.`,
      idempotencyKey: `status_completed_${params.appointmentId}`,
    });
  }
}
