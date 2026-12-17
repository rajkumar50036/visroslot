import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { triggerBookingConfirmationSms } from "@/lib/sms/appointmentSmsTriggers";
import { checkBusinessBookingQuota } from "@/lib/subscription/quota";
import { verifyPostTrialDeductionAndEnforcePause } from "@/lib/subscription/autopayLifecycle";
import { sendBookingPushNotification } from "@/lib/push/webPushServer";
import { sendAppointmentNotification } from "@/lib/notifications/appointmentNotifications";
import { setDocumentRest } from "@/lib/firebase/firestoreRest";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import {
  buildSlotLockSummary,
  countOverlappingActiveAppointments,
  isSlotExpired,
  pickLeastBusyStaff,
  resolveBusinessTimezone,
  resolveMaxCustomersPerSlot,
  timeToMinutes,
} from "@/lib/booking/slotCapacity";
import {
  evaluateChildDataSafeguard,
  recordConsentEvent,
  stripDangerousMarkup,
} from "@/lib/privacy/dpdpEngine";
import { upsertAndSyncCustomerForBooking } from "@/lib/crm/customerSync";

const BookingSchema = z.object({
  businessId: z.string().min(1, "Business identifier is required"),
  serviceId: z.string().min(1, "Service identifier is required"),
  staffId: z.string().optional().nullable(),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Invalid start time format"),
  endTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Invalid end time format"),
  customerName: z.string().min(2, "Customer name must be at least 2 characters"),
  customerEmail: z.string().email("Invalid customer email address").optional().or(z.literal("")),
  customerPhone: z
    .string()
    .refine((val) => {
      const digits = (val || "").replace(/\D/g, "");
      if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits);
      if (digits.length === 12 && digits.startsWith("91")) return /^[6-9]\d{9}$/.test(digits.slice(2));
      return digits.length >= 10 && digits.length <= 15;
    }, "Please enter a valid 10-digit Indian mobile number (starts with 6-9) or international phone number"),
  customerNotes: z.string().optional(),
  dpdpConsent: z.boolean().optional(),
  marketingConsent: z.boolean().optional(),
  consentTimestamp: z.string().optional(),
  isMinor: z.boolean().optional(),
  customerAge: z.number().int().min(1).max(120).optional().nullable(),
  parentalConsentVerified: z.boolean().optional(),
  guardianEmail: z.string().email().optional().nullable(),
});

function generateBookingReference(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let randomCode = "";
  for (let i = 0; i < 4; i++) {
    randomCode += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  const timestampPart = Date.now().toString().slice(-4);
  return `VISRO-${timestampPart}-${randomCode}`;
}

export async function POST(request: Request) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "book_appt",
      req: request,
      limit: 20,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many booking attempts. Please wait a moment." },
        { status: 429 }
      );
    }

    const rawBody = await request.json();
    const validated = BookingSchema.parse(rawBody);

    if (validated.dpdpConsent === false) {
      return NextResponse.json(
        { error: "CONSENT_REQUIRED", message: "Consent for booking processing is required to confirm your appointment." },
        { status: 400 }
      );
    }

    const childGuard = evaluateChildDataSafeguard({
      isMinor: validated.isMinor,
      age: validated.customerAge,
      parentalConsentVerified: validated.parentalConsentVerified,
      guardianEmail: validated.guardianEmail,
      marketingConsent: validated.marketingConsent,
    });
    if (!childGuard.allowed) {
      return NextResponse.json(
        { error: "PARENTAL_CONSENT_REQUIRED", message: childGuard.reason },
        { status: 400 }
      );
    }

    const bookingReference = generateBookingReference();
    const managementToken = crypto.randomBytes(24).toString("hex");
    const startTimeClean = validated.startTime.length === 5 ? `${validated.startTime}:00` : validated.startTime;
    const endTimeClean = validated.endTime.length === 5 ? `${validated.endTime}:00` : validated.endTime;
    const cleanPhone = validated.customerPhone.replace(/\D/g, "").slice(-10) || validated.customerPhone.trim();
    const cleanEmail = (validated.customerEmail || "").toLowerCase().trim();
    const customerFullName = stripDangerousMarkup(validated.customerName, 120);
    const safeNotes = validated.customerNotes ? stripDangerousMarkup(validated.customerNotes, 500) : "";

    const reqStartMin = timeToMinutes(startTimeClean);
    const reqEndMin = timeToMinutes(endTimeClean);

    const { db, isConfigured } = getFirebaseAdmin();

    if (!db || !isConfigured) {
      const offlineExpiry = isSlotExpired({
        appointmentDate: validated.appointmentDate,
        slotStartMin: reqStartMin,
        timeZone: "Asia/Kolkata",
        minAdvanceHours: 0,
      });
      if (offlineExpiry.isExpired) {
        return NextResponse.json(
          {
            error: "SLOT_EXPIRED",
            message: "This time slot has already passed. Please select a future opening.",
          },
          { status: 400 }
        );
      }

      const apptId = `appt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const apptData = {
        id: apptId,
        business_id: validated.businessId,
        service_id: validated.serviceId,
        staff_id: validated.staffId || null,
        appointment_date: validated.appointmentDate,
        start_time: startTimeClean,
        end_time: endTimeClean,
        customer_name: customerFullName,
        customer_email: cleanEmail,
        customer_phone: cleanPhone,
        customer_notes: validated.customerNotes || "",
        booking_reference: bookingReference,
        management_token: managementToken,
        status: "CONFIRMED",
        dpdp_consent: true,
        marketing_consent: Boolean(validated.marketingConsent),
        consent_timestamp: validated.consentTimestamp || new Date().toISOString(),
        created_at: new Date().toISOString(),
      };

      try {
        await setDocumentRest("appointments", apptId, apptData);
      } catch (restErr) {
        console.warn("REST appointment save warning:", restErr);
      }

      return NextResponse.json({
        success: true,
        bookingReference,
        managementToken,
        appointmentId: apptId,
        status: "CONFIRMED",
        appointmentDate: validated.appointmentDate,
        startTime: startTimeClean,
        endTime: endTimeClean,
        customer: {
          id: `cust_${Date.now()}`,
          name: customerFullName,
          full_name: customerFullName,
          email: cleanEmail,
          phone: cleanPhone,
        },
      });
    }

    // 0. Enforce Post-Trial Deduction Check & Plan Booking Limit (fail closed)
    const enforcement = await verifyPostTrialDeductionAndEnforcePause({
      db,
      businessId: validated.businessId,
      syncWithRazorpay: true,
    });
    if (enforcement.paused) {
      return NextResponse.json(
        {
          error: "BOOKINGS_PAUSED",
          message:
            "This business's booking link is currently paused pending plan renewal.",
          isPaused: true,
          reason: enforcement.pauseReason || "RENEWAL_PENDING",
        },
        { status: 403 }
      );
    }

    const quotaResult = await checkBusinessBookingQuota(db, validated.businessId);
    if (!quotaResult.canAcceptBooking) {
      return NextResponse.json(
        {
          error: "QUOTA_EXCEEDED",
          message:
            quotaResult.upgradeMessage ||
            "This business has reached its booking limit. New appointments cannot be accepted at this time.",
          quota: quotaResult.quota,
          currentUsage: quotaResult.currentUsage,
          plan: quotaResult.plan,
          upgradeRequired: true,
        },
        { status: 422 }
      );
    }

    // 1. Fetch Service metadata for snapshotting
    let serviceName = "Standard Appointment";
    let servicePrice = 0;
    try {
      const srvDoc = await db.collection("services").doc(validated.serviceId).get();
      if (srvDoc.exists) {
        const srvData = srvDoc.data();
        serviceName = srvData?.name || serviceName;
        servicePrice = Number(srvData?.price) || 0;
      }
    } catch (e) {
      console.warn("Could not fetch service details for snapshot:", e);
    }

    // 2. Fetch Active Staff Members for Automated Assignment
    let availableStaffList: { id: string; name: string }[] = [];
    try {
      const staffQuery = await db
        .collection("staff")
        .where("business_id", "==", validated.businessId)
        .where("is_active", "!=", false)
        .get();

      if (!staffQuery.empty) {
        availableStaffList = staffQuery.docs.map((d: any) => ({
          id: d.id,
          name: d.data().name || "Specialist",
        }));
      }
    } catch (e) {
      console.warn("Could not query staff collection:", e);
    }

    // 3. Reserve Customer ID up front (persisted to CRM only AFTER atomic slot commit succeeds)
    const provisionalCustomerRef = db.collection("customers").doc();
    let customerId = provisionalCustomerRef.id;

    // 4. Atomic Cloud Firestore Transaction: Serialized Slot-Lock Guard, Staff Assignment & Quota
    let newAppointmentId = "";
    let assignedStaffId: string | null = null;
    let assignedStaffName = "Assigned Team Member";
    let businessName = "VISROSLOT Business";

    try {
      await db.runTransaction(async (transaction: any) => {
        const nowIso = new Date().toISOString();

        // A. Acquire serialized slot-lock version for (businessId, appointmentDate)
        const lockRef = db
          .collection("slot_locks")
          .doc(`${validated.businessId}_${validated.appointmentDate}`);
        const lockSnap = await transaction.get(lockRef);

        // B. Verify business config, slot expiration, and subscription quota inside transaction
        const busRef = db.collection("businesses").doc(validated.businessId);
        const busSnap = await transaction.get(busRef);
        const busData = busSnap.data() || {};
        businessName = busData.name || businessName;

        const timeZone = resolveBusinessTimezone(busData);
        const maxCustomersPerSlot = resolveMaxCustomersPerSlot(busData);
        const minAdvanceHours =
          Number(busData?.min_advance_hours ?? 0) ||
          (Number(busData?.min_advance_minutes ?? 0) || 0) / 60;
        const maxAdvanceDays = Math.max(1, Number(busData?.max_advance_days ?? 90) || 90);
        const todayTz = new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
        const diffDays = Math.round(
          (new Date(`${validated.appointmentDate}T00:00:00Z`).getTime() -
            new Date(`${todayTz}T00:00:00Z`).getTime()) /
            86400000
        );
        if (diffDays > maxAdvanceDays) {
          throw new Error(`BOOKING_WINDOW_EXCEEDED:Bookings are only open up to ${maxAdvanceDays} days in advance.`);
        }
        const bufferMinutes = Math.max(0, Number(busData?.buffer_minutes ?? 0) || 0);
        const expiryCheck = isSlotExpired({
          appointmentDate: validated.appointmentDate,
          slotStartMin: reqStartMin,
          timeZone,
          minAdvanceHours,
        });
        if (expiryCheck.isExpired) {
          throw new Error("SLOT_EXPIRED");
        }

        const subQuery = await db
          .collection("subscriptions")
          .where("business_id", "==", validated.businessId)
          .limit(5)
          .get();

        const subDoc =
          subQuery.docs.find((d: any) =>
            ["ACTIVE", "TRIALING", "TRIAL"].includes(
              String(d.data()?.subscriptionStatus || d.data()?.status || "").toUpperCase()
            )
          ) || (!subQuery.empty ? subQuery.docs[0] : null);
        const subData = subDoc ? subDoc.data() : null;

        const rawStatus = (
          subData?.subscriptionStatus ||
          subData?.status ||
          busData?.subscription_status ||
          ""
        ).toUpperCase();
        const isTrial = rawStatus === "TRIALING" || rawStatus === "TRIAL";

        if (isTrial) {
          const trialEndIso = subData?.trialEndAt || subData?.trial_end_at || busData.trial_ends_at;
          if (trialEndIso && new Date(trialEndIso).getTime() < Date.now()) {
            throw new Error("TRIAL_EXPIRED");
          }
          const used = Number(
            subData?.trialAppointmentsUsed ??
              subData?.trial_appointments_used ??
              busData.trial_appointments_used ??
              0
          );
          if (used >= 10) {
            throw new Error("TRIAL_LIMIT_REACHED");
          }

          if (subDoc) {
            transaction.update(subDoc.ref, {
              trialAppointmentsUsed: used + 1,
              trial_appointments_used: used + 1,
              updated_at: nowIso,
            });
          }
          transaction.update(busRef, {
            trial_appointments_used: used + 1,
            updated_at: nowIso,
          });
        }

        // C. Enforce exact per-slot customer capacity limit (default 2) inside transaction
        const conflictQuery = await transaction.get(
          db
            .collection("appointments")
            .where("business_id", "==", validated.businessId)
            .where("appointment_date", "==", validated.appointmentDate)
            .where("status", "in", ["CONFIRMED", "PENDING"])
        );

        const isSpecificStaff = Boolean(
          validated.staffId && validated.staffId !== "any" && validated.staffId !== "all"
        );
        if (isSpecificStaff && validated.staffId) {
          const staffDocSnap = await transaction.get(db.collection("staff").doc(validated.staffId));
          if (staffDocSnap.exists) {
            const staffData = staffDocSnap.data() || {};
            if (
              Array.isArray(staffData.service_ids) &&
              staffData.service_ids.length > 0 &&
              !staffData.service_ids.includes(validated.serviceId)
            ) {
              throw new Error("STAFF_UNAVAILABLE:Selected specialist does not perform this service.");
            }
            if (Array.isArray(staffData.leave_dates) && staffData.leave_dates.includes(validated.appointmentDate)) {
              throw new Error("STAFF_UNAVAILABLE:Selected specialist is on leave on this date.");
            }
            const dayOfWeek = new Date(`${validated.appointmentDate}T00:00:00Z`).getUTCDay();
            const staffDay = staffData.weekly_hours?.[String(dayOfWeek)];
            if (staffDay) {
              if (staffDay.is_open === false) {
                throw new Error("STAFF_UNAVAILABLE:Selected specialist is off on this day.");
              }
              if (staffDay.open_time && reqStartMin < timeToMinutes(staffDay.open_time)) {
                throw new Error("STAFF_UNAVAILABLE:Selected time is before specialist working hours.");
              }
              if (staffDay.close_time && reqEndMin > timeToMinutes(staffDay.close_time)) {
                throw new Error("STAFF_UNAVAILABLE:Selected time is after specialist working hours.");
              }
            }
            if (Array.isArray(staffData.breaks)) {
              for (const sb of staffData.breaks) {
                if (sb?.start_time && sb?.end_time) {
                  const bStart = timeToMinutes(sb.start_time);
                  const bEnd = timeToMinutes(sb.end_time);
                  if (reqStartMin < bEnd && reqEndMin > bStart) {
                    throw new Error("STAFF_UNAVAILABLE:Selected time overlaps specialist break.");
                  }
                }
              }
            }
            const partialBlocks = [
              ...(Array.isArray(staffData.partial_leaves) ? staffData.partial_leaves : []),
              ...(Array.isArray(staffData.unavailable_periods) ? staffData.unavailable_periods : []),
            ];
            for (const pb of partialBlocks) {
              if (
                pb?.is_active !== false &&
                pb?.date === validated.appointmentDate &&
                pb?.start_time &&
                pb?.end_time
              ) {
                const uStart = timeToMinutes(pb.start_time);
                const uEnd = timeToMinutes(pb.end_time);
                if (reqStartMin < uEnd && reqEndMin > uStart) {
                  throw new Error("STAFF_UNAVAILABLE:Selected time overlaps specialist leave or unavailable period.");
                }
              }
            }
          }
        }
        const scopedDocs = isSpecificStaff
          ? conflictQuery.docs.filter((doc: any) => {
              const sId = doc.data()?.staff_id;
              return !sId || sId === validated.staffId;
            })
          : conflictQuery.docs;

        const { bookedCount, overlappingItems } = countOverlappingActiveAppointments(
          scopedDocs,
          reqStartMin,
          reqEndMin,
          bufferMinutes
        );

        if (bookedCount >= maxCustomersPerSlot) {
          throw new Error("DOUBLE_BOOKING_CONFLICT");
        }

        const chosenStaff = pickLeastBusyStaff(
          availableStaffList,
          overlappingItems,
          validated.staffId
        );
        assignedStaffId = chosenStaff.id;
        assignedStaffName = chosenStaff.name;

        // D. Bump slot lock guard + record locked slots + create appointment atomically
        const activeDocsAfterInsert = [
          ...conflictQuery.docs.map((d: any) => d.data()),
          { status: "CONFIRMED", start_time: startTimeClean, end_time: endTimeClean },
        ];
        const { slotCounts, lockedSlots } = buildSlotLockSummary(
          activeDocsAfterInsert,
          maxCustomersPerSlot
        );
        const prevSeq = lockSnap.exists ? Number(lockSnap.data()?.seq || 0) : 0;
        transaction.set(lockRef, {
          business_id: validated.businessId,
          appointment_date: validated.appointmentDate,
          seq: prevSeq + 1,
          max_customers_per_slot: maxCustomersPerSlot,
          slot_counts: slotCounts,
          locked_slots: lockedSlots,
          updated_at: nowIso,
        });

        const apptRef = db.collection("appointments").doc();
        newAppointmentId = apptRef.id;

        const apptPayload = {
          id: apptRef.id,
          business_id: validated.businessId,
          service_id: validated.serviceId,
          service_name: serviceName,
          service_price: servicePrice,
          price: servicePrice,
          staff_id: assignedStaffId,
          staff_name: assignedStaffName,
          customer_id: customerId,
          customer_name: customerFullName,
          customer_email: cleanEmail,
          customer_phone: cleanPhone,
          booking_reference: bookingReference,
          management_token: managementToken,
          appointment_date: validated.appointmentDate,
          start_time: startTimeClean,
          end_time: endTimeClean,
          status: "CONFIRMED",
          customer_notes: safeNotes || null,
          is_minor: childGuard.isChild,
          parental_consent_verified: childGuard.isChild ? true : false,
          customer: {
            id: customerId,
            name: customerFullName,
            full_name: customerFullName,
            email: cleanEmail,
            phone: cleanPhone,
          },
          service: {
            id: validated.serviceId,
            name: serviceName,
            price: servicePrice,
          },
          dpdp_consent: true,
          marketing_consent: childGuard.effectiveMarketingConsent,
          consent_timestamp: validated.consentTimestamp || nowIso,
          created_at: nowIso,
          updated_at: nowIso,
        };
        if (typeof transaction.create === "function") {
          transaction.create(apptRef, apptPayload);
        } else {
          transaction.set(apptRef, apptPayload);
        }
      });

      // Fire-and-forget automatic SMS confirmation + owner alert (never blocks booking response)
      void triggerBookingConfirmationSms({
        businessId: validated.businessId,
        businessName: "VISROSLOT",
        ownerPhone: null,
        smsSettings: undefined,
        appointmentId: `${validated.businessId}_${bookingReference}`,
        bookingReference,
        managementToken,
        customerName: customerFullName,
        customerPhone: cleanPhone,
        serviceName,
        appointmentDate: validated.appointmentDate,
        appointmentTime: startTimeClean,
      }).catch((smsErr) => console.warn("[Booking SMS Trigger Error]:", smsErr));
    } catch (txErr: any) {
      if (txErr.message === "TRIAL_LIMIT_REACHED") {
        return NextResponse.json(
          {
            error: "QUOTA_EXCEEDED",
            message:
              "This business has reached its 7-day free trial limit of 10 appointments. New appointments cannot be accepted at this time.",
            trialLimitReached: true,
          },
          { status: 422 }
        );
      }
      if (txErr.message === "TRIAL_EXPIRED") {
        return NextResponse.json(
          {
            error: "BOOKINGS_PAUSED",
            message:
              "This business's 7-day free trial has expired. Public booking is temporarily paused.",
            trialExpired: true,
          },
          { status: 403 }
        );
      }
      if (txErr.message === "SLOT_EXPIRED") {
        return NextResponse.json(
          {
            error: "SLOT_EXPIRED",
            message: "This time slot has already passed. Please select a future time slot.",
          },
          { status: 400 }
        );
      }
      if (txErr.message === "DOUBLE_BOOKING_CONFLICT") {
        return NextResponse.json(
          {
            error: "SLOT_CAPACITY_REACHED",
            message: "This time slot is now full (maximum capacity reached). Please select another opening.",
          },
          { status: 409 }
        );
      }
      throw txErr;
    }

    // 4a. Upsert CRM Customer profile & recalculate history stats strictly AFTER atomic commit
    let isReturningCustomer = false;
    let customerCode = "";
    try {
      const crmSync = await upsertAndSyncCustomerForBooking(db, {
        businessId: validated.businessId,
        appointmentId: newAppointmentId,
        customerName: customerFullName,
        customerPhone: cleanPhone,
        customerEmail: cleanEmail,
        appointmentDate: validated.appointmentDate,
        startTime: startTimeClean,
        dpdpConsent: true,
        marketingConsent: childGuard.effectiveMarketingConsent,
        consentTimestamp: validated.consentTimestamp || null,
        customerNotes: safeNotes || null,
        provisionalCustomerId: customerId,
      });
      customerId = crmSync.customerId;
      customerCode = crmSync.customerCode;
      isReturningCustomer = crmSync.isReturningCustomer;
    } catch (crmErr) {
      console.error("CRM Customer sync non-fatal error:", crmErr);
    }

    // 4b. Persist separate granular DPDP consent records
    await Promise.all([
      recordConsentEvent({
        db,
        email: cleanEmail,
        phone: cleanPhone,
        businessId: validated.businessId,
        purpose: childGuard.isChild ? "VERIFIABLE_PARENTAL_CONSENT" : "ESSENTIAL_BOOKING",
        granted: true,
        consentText: "Essential appointment booking & notification processing",
        source: "PUBLIC_BOOKING_FORM",
        guardianEmail: childGuard.isChild ? validated.guardianEmail || null : null,
      }),
      ...(childGuard.effectiveMarketingConsent
        ? [
            recordConsentEvent({
              db,
              email: cleanEmail,
              phone: cleanPhone,
              businessId: validated.businessId,
              purpose: "OPTIONAL_MARKETING",
              granted: true,
              consentText: "Optional promotional offers & appointment follow-ups",
              source: "PUBLIC_BOOKING_FORM",
            }),
          ]
        : []),
    ]).catch(() => {});

    // 5. Send Web Push Notification to business owner's devices
    sendBookingPushNotification(validated.businessId, {
      title: isReturningCustomer
        ? `🔔 Returning Customer: ${customerFullName}`
        : `🔔 New Booking: ${customerFullName}`,
      body: `${serviceName} • ${validated.appointmentDate} at ${startTimeClean}`,
      appointmentId: newAppointmentId,
      customerName: customerFullName,
      serviceName: serviceName,
      url: "/app/appointments",
    }).catch((pushErr) => {
      console.warn("[Push Notification Non-blocking warning]:", pushErr.message);
    });

    // 6. Send Email Confirmation to customer with management link
    if (cleanEmail) {
      sendAppointmentNotification("CONFIRMED", {
        appointmentId: newAppointmentId,
        bookingReference,
        businessId: validated.businessId,
        businessName,
        customerName: customerFullName,
        customerEmail: cleanEmail,
        customerPhone: cleanPhone,
        serviceName,
        servicePrice,
        appointmentDate: validated.appointmentDate,
        startTime: startTimeClean,
        endTime: endTimeClean,
        staffName: assignedStaffName,
        managementToken,
      }).catch((emailErr) => {
        console.warn("[Customer Booking Email warning]:", emailErr.message);
      });
    }

    return NextResponse.json({
      success: true,
      bookingReference,
      managementToken,
      appointmentId: newAppointmentId,
      status: "CONFIRMED",
      appointmentDate: validated.appointmentDate,
      startTime: startTimeClean,
      endTime: endTimeClean,
      customerId,
      customerCode,
      customerName: customerFullName,
      isReturningCustomer,
      serviceName,
      servicePrice,
      assignedStaffName,
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        {
          error: "VALIDATION_FAILED",
          message: err.errors?.[0]?.message || "Please check your booking details and try again.",
          details: err.errors,
        },
        { status: 400 }
      );
    }

    if (String(err?.message || "").includes("FIRESTORE_TX_CONFLICT")) {
      return NextResponse.json(
        {
          error: "SLOT_CAPACITY_REACHED",
          message: "This time slot is no longer available. Please select another time.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { error: "BOOKING_FAILED", message: err.message || "Failed to confirm appointment" },
      { status: 500 }
    );
  }
}
