import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusiness } from "@/lib/auth/serverAuth";
import { checkBusinessBookingQuota } from "@/lib/subscription/quota";
import { sendAppointmentNotification } from "@/lib/notifications/appointmentNotifications";
import { upsertAndSyncCustomerForBooking } from "@/lib/crm/customerSync";
import {
  buildSlotLockSummary,
  countOverlappingActiveAppointments,
  pickLeastBusyStaff,
  resolveMaxCustomersPerSlot,
  timeToMinutes,
} from "@/lib/booking/slotCapacity";

export const dynamic = "force-dynamic";

const ManualBookingSchema = z.object({
  businessId: z.string().min(1, "Business ID is required"),
  serviceId: z.string().min(1, "Service ID is required"),
  staffId: z.string().optional().nullable(),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Invalid start time format"),
  endTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Invalid end time format"),
  customerName: z.string().min(2, "Customer name must be at least 2 characters"),
  customerPhone: z.string().min(7, "Valid phone number is required"),
  customerEmail: z.string().email("Invalid email").optional().or(z.literal("")),
  customerNotes: z.string().optional(),
  status: z.enum(["PENDING", "CONFIRMED", "COMPLETED"]).optional().default("CONFIRMED"),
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

async function verifyOwnerAccess(req: NextRequest, businessId: string, db: any) {
  const authCheck = await resolveAuthorizedBusiness(req, db, { businessId });
  if (!authCheck.authorized) {
    return authCheck;
  }
  return {
    authorized: true as const,
    bData: authCheck.business,
    userId: authCheck.user.uid,
    userEmail: authCheck.user.email,
  };
}

// GET: Fetch appointments with search and filters
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const businessId = searchParams.get("businessId");

    if (!businessId) {
      return NextResponse.json({ error: "businessId parameter required" }, { status: 400 });
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const authCheck = await verifyOwnerAccess(req, businessId, db);
    if (!authCheck.authorized) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    const statusParam = searchParams.get("status") || "ALL";
    const dateParam = searchParams.get("date");
    const staffIdParam = searchParams.get("staffId");
    const serviceIdParam = searchParams.get("serviceId");
    const searchParam = (searchParams.get("search") || "").toLowerCase().trim();

    let queryRef: any = db.collection("appointments").where("business_id", "==", businessId);

    if (statusParam && statusParam !== "ALL") {
      queryRef = queryRef.where("status", "==", statusParam.toUpperCase());
    }

    if (dateParam) {
      queryRef = queryRef.where("appointment_date", "==", dateParam);
    }

    if (staffIdParam && staffIdParam !== "ALL") {
      queryRef = queryRef.where("staff_id", "==", staffIdParam);
    }

    if (serviceIdParam && serviceIdParam !== "ALL") {
      queryRef = queryRef.where("service_id", "==", serviceIdParam);
    }

    const snap = await queryRef.get();
    let appointments = snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));

    // Apply text search filtering in-memory
    if (searchParam) {
      appointments = appointments.filter((a: any) => {
        return (
          (a.customer_name || "").toLowerCase().includes(searchParam) ||
          (a.customer_phone || "").includes(searchParam) ||
          (a.customer_email || "").toLowerCase().includes(searchParam) ||
          (a.service_name || "").toLowerCase().includes(searchParam) ||
          (a.booking_reference || "").toLowerCase().includes(searchParam)
        );
      });
    }

    // Sort by date desc, time desc
    appointments.sort((a: any, b: any) => {
      const dDiff = (b.appointment_date || "").localeCompare(a.appointment_date || "");
      if (dDiff !== 0) return dDiff;
      return (b.start_time || "").localeCompare(a.start_time || "");
    });

    return NextResponse.json({ success: true, appointments });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load appointments" }, { status: 500 });
  }
}

// POST: Create manual appointment (walk-in or phone call)
export async function POST(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const preAuthBody = await req.json().catch(() => null);
    if (!preAuthBody || typeof preAuthBody.businessId !== "string" || !preAuthBody.businessId) {
      // Check authentication before returning validation details
      const authPre = await verifyOwnerAccess(req, "__missing__", db);
      if (!authPre.authorized && authPre.status === 401) {
        return NextResponse.json({ error: authPre.error }, { status: 401 });
      }
      return NextResponse.json({ error: "Business ID is required" }, { status: 400 });
    }

    const authCheck = await verifyOwnerAccess(req, preAuthBody.businessId, db);
    if (!authCheck.authorized) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    const validated = ManualBookingSchema.parse(preAuthBody);

    const { bData } = authCheck;

    const quotaResult = await checkBusinessBookingQuota(db, validated.businessId);
    if (!quotaResult.canAcceptBooking) {
      return NextResponse.json(
        {
          error: "QUOTA_EXCEEDED",
          message:
            "You have reached all 300 monthly bookings on your Starter plan. Upgrade to the ₹999/month Unlimited Plan to continue accepting appointments.",
          quota: quotaResult.quota,
          currentUsage: quotaResult.currentUsage,
          plan: quotaResult.plan,
          upgradePrice: 999,
          upgradeUrl: "/app/subscription?plan=business",
          upgradeRequired: true,
        },
        { status: 422 }
      );
    }

    const startTimeClean = validated.startTime.length === 5 ? `${validated.startTime}:00` : validated.startTime;
    const endTimeClean = validated.endTime.length === 5 ? `${validated.endTime}:00` : validated.endTime;
    const cleanPhone = validated.customerPhone.trim();
    const cleanEmail = (validated.customerEmail || "").toLowerCase().trim();
    const customerFullName = validated.customerName.trim();

    // 1. Fetch Service metadata
    let serviceName = "Custom Service";
    let servicePrice = 0;
    try {
      const srvDoc = await db.collection("services").doc(validated.serviceId).get();
      if (srvDoc.exists) {
        const sData = srvDoc.data();
        serviceName = sData?.name || serviceName;
        servicePrice = Number(sData?.price) || 0;
      }
    } catch {}

    // 2. Fetch Active Staff Members
    let staffId = validated.staffId || null;
    let staffName = "Unassigned Staff";
    let activeStaffList: Array<{ id: string; name: string }> = [];
    try {
      const staffSnap = await db
        .collection("staff")
        .where("business_id", "==", validated.businessId)
        .where("is_active", "!=", false)
        .get();
      if (!staffSnap.empty) {
        activeStaffList = staffSnap.docs.map((d: any) => ({
          id: d.id,
          name: d.data()?.name || "Specialist",
        }));
      }
    } catch {}

    // 3. Atomically check slot capacity (max_customers_per_slot) and save
    const bookingReference = generateBookingReference();
    const managementToken = crypto.randomBytes(24).toString("hex");
    let newApptId = "";
    let customerId = "";
    const reqStartMin = timeToMinutes(startTimeClean);
    const reqEndMin = timeToMinutes(endTimeClean);
    const maxCustomersPerSlot = resolveMaxCustomersPerSlot(bData);

    await db.runTransaction(async (transaction: any) => {
      const nowIso = new Date().toISOString();
      const lockRef = db
        .collection("slot_locks")
        .doc(`${validated.businessId}_${validated.appointmentDate}`);
      const lockSnap = await transaction.get(lockRef);

      const conflictQuery = await transaction.get(
        db
          .collection("appointments")
          .where("business_id", "==", validated.businessId)
          .where("appointment_date", "==", validated.appointmentDate)
          .where("status", "in", ["CONFIRMED", "PENDING"])
      );

      const isSpecificStaff = Boolean(staffId && staffId !== "any" && staffId !== "all");
      const scopedDocs = isSpecificStaff
        ? conflictQuery.docs.filter((doc: any) => !doc.data()?.staff_id || doc.data()?.staff_id === staffId)
        : conflictQuery.docs;

      const { bookedCount, overlappingItems } = countOverlappingActiveAppointments(
        scopedDocs,
        reqStartMin,
        reqEndMin,
        0
      );

      if (bookedCount >= maxCustomersPerSlot) {
        throw new Error("DOUBLE_BOOKING_CONFLICT");
      }

      const picked = pickLeastBusyStaff(activeStaffList, overlappingItems, staffId);
      staffId = picked.id;
      staffName = picked.name;

      customerId = db.collection("customers").doc().id;

      const activeAfterInsert = [
        ...conflictQuery.docs.map((d: any) => d.data()),
        { status: validated.status || "CONFIRMED", start_time: startTimeClean, end_time: endTimeClean },
      ];
      const { slotCounts, lockedSlots } = buildSlotLockSummary(activeAfterInsert, maxCustomersPerSlot);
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

      // Create appointment document
      const apptRef = db.collection("appointments").doc();
      newApptId = apptRef.id;

      const apptData = {
        id: apptRef.id,
        business_id: validated.businessId,
        service_id: validated.serviceId,
        service_name: serviceName,
        service_price: servicePrice,
        price: servicePrice,
        staff_id: staffId,
        staff_name: staffName,
        customer_id: customerId,
        customer_name: customerFullName,
        customer_email: cleanEmail,
        customer_phone: cleanPhone,
        booking_reference: bookingReference,
        management_token: managementToken,
        appointment_date: validated.appointmentDate,
        start_time: startTimeClean,
        end_time: endTimeClean,
        status: validated.status || "CONFIRMED",
        customer_notes: validated.customerNotes || null,
        created_by: "OWNER_MANUAL",
        created_at: nowIso,
        updated_at: nowIso,
      };
      if (typeof transaction.create === "function") {
        transaction.create(apptRef, apptData);
      } else {
        transaction.set(apptRef, apptData);
      }
    });

    // Sync unified Customer CRM profile & recalculated stats after atomic commit
    try {
      const crmSync = await upsertAndSyncCustomerForBooking(db, {
        businessId: validated.businessId,
        appointmentId: newApptId,
        customerName: customerFullName,
        customerPhone: cleanPhone,
        customerEmail: cleanEmail,
        appointmentDate: validated.appointmentDate,
        startTime: startTimeClean,
        customerNotes: validated.customerNotes || null,
        provisionalCustomerId: customerId,
      });
      customerId = crmSync.customerId;
    } catch (crmErr) {
      console.warn("Manual booking CRM sync warning:", crmErr);
    }

    // 4. Dispatch Email Confirmation if email provided
    if (cleanEmail) {
      sendAppointmentNotification("CONFIRMED", {
        appointmentId: newApptId,
        bookingReference,
        businessId: validated.businessId,
        businessName: bData.name || "VISROSLOT Business",
        customerName: customerFullName,
        customerEmail: cleanEmail,
        customerPhone: cleanPhone,
        serviceName,
        servicePrice,
        appointmentDate: validated.appointmentDate,
        startTime: startTimeClean,
        endTime: endTimeClean,
        staffName,
        managementToken,
      }).catch((e) => console.warn("Manual booking email dispatch warning:", e.message));
    }

    return NextResponse.json({
      success: true,
      appointmentId: newApptId,
      bookingReference,
      managementToken,
      status: validated.status || "CONFIRMED",
      message: "Appointment created successfully.",
    });
  } catch (err: any) {
    if (err.message === "DOUBLE_BOOKING_CONFLICT") {
      return NextResponse.json(
        {
          error: "SLOT_UNAVAILABLE",
          message: "This staff member already has an appointment booked during this time interval.",
        },
        { status: 409 }
      );
    }
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "VALIDATION_FAILED", details: err.errors }, { status: 400 });
    }
    return NextResponse.json({ error: err.message || "Failed to create appointment" }, { status: 500 });
  }
}
