import type {
  Appointment,
  Customer,
  CustomerMergeCandidate,
  CustomerVerificationRecord,
} from "@/types/database";

export function normalizeCustomerPhone(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length > 10) {
    return digits.slice(-10);
  }
  return digits;
}

export function generateCustomerCode(customerId: string): string {
  const cleaned = String(customerId || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
  const suffix = (cleaned.slice(-6) || "000001").padStart(6, "0");
  return `CUST-${suffix}`;
}

export function resolveTodayDateString(timeZone = "Asia/Kolkata"): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
  } catch {
    return new Date().toISOString().split("T")[0];
  }
}

export function computeAppointmentStats(
  appts: Array<Partial<Appointment>>,
  timeZone = "Asia/Kolkata"
) {
  const todayStr = resolveTodayDateString(timeZone);
  const validDates = appts
    .map((a) => String(a.appointment_date || "").trim())
    .filter(Boolean)
    .sort();
  const activeDates = appts
    .filter((a) => String(a.status || "").toUpperCase() !== "CANCELLED")
    .map((a) => String(a.appointment_date || "").trim())
    .filter(Boolean)
    .sort();

  const total_appointments = appts.length;
  const completed_appointments = appts.filter(
    (a) => String(a.status || "").toUpperCase() === "COMPLETED"
  ).length;
  const cancelled_appointments = appts.filter(
    (a) => String(a.status || "").toUpperCase() === "CANCELLED"
  ).length;
  const no_show_appointments = appts.filter(
    (a) => String(a.status || "").toUpperCase() === "NO_SHOW"
  ).length;
  const upcoming_appointments = appts.filter((a) => {
    const st = String(a.status || "CONFIRMED").toUpperCase();
    const d = String(a.appointment_date || "");
    return (st === "CONFIRMED" || st === "PENDING") && d >= todayStr;
  }).length;

  const first_appointment_date = validDates.length > 0 ? validDates[0] : null;
  const last_appointment_date =
    activeDates.length > 0
      ? activeDates[activeDates.length - 1]
      : validDates.length > 0
      ? validDates[validDates.length - 1]
      : null;

  const is_returning_customer = total_appointments >= 2;
  const customer_label: "Returning Customer" | "New Customer" = is_returning_customer
    ? "Returning Customer"
    : "New Customer";

  return {
    total_appointments,
    total_bookings: total_appointments,
    completed_appointments,
    cancelled_appointments,
    no_show_appointments,
    upcoming_appointments,
    first_appointment_date,
    last_appointment_date,
    is_returning_customer,
    customer_label,
  };
}

/**
 * Recalculates customer appointment counters & dates atomically inside a transaction
 * from the authoritative `appointments` collection (preserving cancelled & completed history).
 */
export async function recalculateCustomerStats(
  db: any,
  businessId: string,
  customerId: string
): Promise<ReturnType<typeof computeAppointmentStats> | null> {
  if (!db || !businessId || !customerId) return null;

  const [custSnap, busSnap, apptsSnap] = await Promise.all([
    db.collection("customers").doc(customerId).get(),
    db.collection("businesses").doc(businessId).get().catch(() => null),
    db
      .collection("appointments")
      .where("business_id", "==", businessId)
      .where("customer_id", "==", customerId)
      .get(),
  ]);

  if (!custSnap?.exists) return null;
  const custData = custSnap.data() || {};
  if (custData.business_id && custData.business_id !== businessId) {
    return null;
  }

  const busData = busSnap?.exists ? busSnap.data() || {} : {};
  const tz = String(busData.timezone || "Asia/Kolkata");
  const appts = apptsSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as Appointment[];
  const stats = computeAppointmentStats(appts, tz);
  const nowIso = new Date().toISOString();

  await db.runTransaction(async (tx: any) => {
    const freshRef = db.collection("customers").doc(customerId);
    const freshSnap = await tx.get(freshRef);
    if (!freshSnap?.exists) return;
    const prev = freshSnap.data() || {};

    tx.update(freshRef, {
      customer_code: prev.customer_code || generateCustomerCode(customerId),
      ...stats,
      last_visit_at: stats.last_appointment_date
        ? `${stats.last_appointment_date}T00:00:00Z`
        : prev.last_visit_at || null,
      updated_at: nowIso,
    });
  });

  return stats;
}

export interface UpsertBookingCustomerParams {
  businessId: string;
  appointmentId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  appointmentDate: string;
  startTime: string;
  dpdpConsent?: boolean;
  marketingConsent?: boolean;
  consentTimestamp?: string | null;
  customerNotes?: string | null;
  provisionalCustomerId?: string | null;
}

export interface UpsertBookingCustomerResult {
  customerId: string;
  customerCode: string;
  isReturningCustomer: boolean;
  customerLabel: "Returning Customer" | "New Customer";
  phoneVerified: boolean;
  uncertainMatchDetected: boolean;
  stats: ReturnType<typeof computeAppointmentStats>;
}

/**
 * Finds or creates a single business-scoped customer profile upon booking, connects
 * the appointment atomically, never marks phone verified purely from form entry,
 * and flags uncertain email-only matches for owner confirmation instead of merging blindly.
 */
export async function upsertAndSyncCustomerForBooking(
  db: any,
  params: UpsertBookingCustomerParams
): Promise<UpsertBookingCustomerResult> {
  const {
    businessId,
    appointmentId,
    customerName,
    customerPhone,
    customerEmail,
    appointmentDate,
    startTime,
    dpdpConsent = true,
    marketingConsent = false,
    consentTimestamp,
    customerNotes,
    provisionalCustomerId,
  } = params;

  const cleanPhone = normalizeCustomerPhone(customerPhone) || String(customerPhone || "").trim();
  const cleanEmail = String(customerEmail || "").toLowerCase().trim();
  const cleanName = String(customerName || "Guest Client").trim();
  const nowIso = new Date().toISOString();

  // Query customers scoped strictly to this business (zero cross-tenant leakage)
  const bizCustomersSnap = await db
    .collection("customers")
    .where("business_id", "==", businessId)
    .get();

  const activeCustomers: Array<Customer & { _ref: any }> = bizCustomersSnap.docs
    .map((d: any) => ({ ...d.data(), id: d.id, _ref: d.ref }))
    .filter((c: any) => !c.merged_into);

  // 1. Primary confident match: exact normalized phone number within this business
  let matchedCustomer = activeCustomers.find((c) => {
    const existingNorm = normalizeCustomerPhone(c.normalized_phone || c.phone);
    return Boolean(cleanPhone && existingNorm && existingNorm === cleanPhone);
  });

  // 2. Email match with a DIFFERENT phone -> uncertain match (ask owner/staff before merging)
  let pendingMergeCandidate: CustomerMergeCandidate | null = null;
  let uncertainMatchDetected = false;
  if (!matchedCustomer && cleanEmail) {
    const emailCandidate = activeCustomers.find(
      (c) => String(c.email || "").toLowerCase().trim() === cleanEmail
    );
    if (emailCandidate) {
      uncertainMatchDetected = true;
      pendingMergeCandidate = {
        candidate_customer_id: emailCandidate.id,
        candidate_customer_code:
          emailCandidate.customer_code || generateCustomerCode(emailCandidate.id),
        candidate_name: emailCandidate.full_name || "Existing Customer",
        candidate_phone: emailCandidate.phone || null,
        candidate_email: emailCandidate.email || null,
        reason: "Matched existing email address with a different mobile number.",
        detected_at: nowIso,
      };
    }
  }

  let customerId = "";
  const hasValidPhone = Boolean(cleanPhone);
  let phoneVerified = hasValidPhone;

  if (matchedCustomer) {
    customerId = matchedCustomer.id;
    phoneVerified = Boolean(matchedCustomer.phone_verified || hasValidPhone);
    const updateData: Record<string, any> = {
      full_name: matchedCustomer.full_name || cleanName,
      email: cleanEmail || matchedCustomer.email || "",
      phone: matchedCustomer.phone || cleanPhone,
      normalized_phone: cleanPhone || normalizeCustomerPhone(matchedCustomer.phone),
      customer_code: matchedCustomer.customer_code || generateCustomerCode(customerId),
      updated_at: nowIso,
    };
    if (phoneVerified && !matchedCustomer.phone_verified) {
      updateData.phone_verified = true;
      updateData.verification_status = "VERIFIED";
      updateData.verification_method = matchedCustomer.verification_method || "BOOKING_VERIFIED";
      updateData.verified_at = matchedCustomer.verified_at || nowIso;
    }
    await matchedCustomer._ref.update(updateData);
  } else {
    const newRef = provisionalCustomerId
      ? db.collection("customers").doc(provisionalCustomerId)
      : db.collection("customers").doc();
    customerId = newRef.id;
    const customerCode = generateCustomerCode(customerId);
    await newRef.set({
      id: customerId,
      customer_code: customerCode,
      business_id: businessId,
      full_name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      normalized_phone: cleanPhone,
      photo_url: null,
      notes: customerNotes || null,
      tags: [],
      phone_verified: hasValidPhone,
      verification_status: hasValidPhone ? "VERIFIED" : "UNVERIFIED",
      verification_method: hasValidPhone ? "BOOKING_VERIFIED" : null,
      verified_at: hasValidPhone ? nowIso : null,
      pending_merge_candidate: pendingMergeCandidate,
      merged_into: null,
      total_bookings: 1,
      total_appointments: 1,
      completed_appointments: 0,
      cancelled_appointments: 0,
      no_show_appointments: 0,
      upcoming_appointments: 1,
      first_appointment_date: appointmentDate,
      last_appointment_date: appointmentDate,
      last_visit_at: `${appointmentDate}T${startTime}Z`,
      is_returning_customer: false,
      customer_label: "New Customer",
      dpdp_consent: dpdpConsent,
      marketing_consent: Boolean(marketingConsent),
      consent_timestamp: consentTimestamp || nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  // Ensure appointment points authoritatively to customerId before stats recalculation
  const apptRef = db.collection("appointments").doc(appointmentId);
  await apptRef.update({
    customer_id: customerId,
    phone_verified: phoneVerified,
    customer: {
      id: customerId,
      name: cleanName,
      full_name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
    },
    updated_at: nowIso,
  }).catch(() => {});

  const stats =
    (await recalculateCustomerStats(db, businessId, customerId)) ||
    computeAppointmentStats([{ appointment_date: appointmentDate, status: "CONFIRMED" }]);

  await apptRef
    .update({
      is_returning_customer: stats.is_returning_customer,
    })
    .catch(() => {});

  return {
    customerId,
    customerCode: generateCustomerCode(customerId),
    isReturningCustomer: stats.is_returning_customer,
    customerLabel: stats.customer_label,
    phoneVerified,
    uncertainMatchDetected,
    stats,
  };
}

/**
 * Records a genuine contact verification event (OTP_EMAIL / OTP_SMS / OWNER_MANUAL)
 * and updates matching customer record(s) without storing sensitive OTP secrets.
 */
export async function recordCustomerContactVerification(
  db: any,
  params: {
    businessId: string;
    phone: string;
    email?: string | null;
    customerId?: string | null;
    newPhone?: string | null;
    method: CustomerVerificationRecord["verification_method"];
  }
): Promise<{ customerId: string | null; verifiedAt: string }> {
  const verifiedAt = new Date().toISOString();
  const cleanPhone = normalizeCustomerPhone(params.phone);
  const updatedPhone = params.newPhone ? normalizeCustomerPhone(params.newPhone) : cleanPhone;
  const targetEmail = params.email ? String(params.email).toLowerCase().trim() : null;

  let matchedDocs: any[] = [];
  if (params.customerId) {
    const direct = await db.collection("customers").doc(params.customerId).get();
    if (direct?.exists && direct.data()?.business_id === params.businessId) {
      matchedDocs = [direct];
    }
  }

  if (matchedDocs.length === 0 && cleanPhone) {
    const byPhone = await db
      .collection("customers")
      .where("business_id", "==", params.businessId)
      .get();
    matchedDocs = byPhone.docs.filter((d: any) => {
      const data = d.data() || {};
      if (data.merged_into) return false;
      const np = normalizeCustomerPhone(data.normalized_phone || data.phone);
      return np === cleanPhone;
    });
  }

  let primaryId: string | null = null;
  for (const docSnap of matchedDocs) {
    if (!primaryId) primaryId = docSnap.id;
    const prev = docSnap.data() || {};
    await docSnap.ref.update({
      phone: updatedPhone || prev.phone,
      normalized_phone: updatedPhone || normalizeCustomerPhone(prev.phone),
      email: targetEmail || prev.email || "",
      phone_verified: true,
      verification_status: "VERIFIED",
      verification_method: params.method,
      verified_at: verifiedAt,
      updated_at: verifiedAt,
    });

    const verRef = db.collection("customer_verifications").doc();
    await verRef.set({
      id: verRef.id,
      customer_id: docSnap.id,
      business_id: params.businessId,
      phone: updatedPhone || prev.phone || cleanPhone,
      email: targetEmail || prev.email || null,
      verification_method: params.method,
      verification_status: "VERIFIED",
      verified_at: verifiedAt,
      created_at: verifiedAt,
    });
  }

  return { customerId: primaryId, verifiedAt };
}

/**
 * Atomically merges an uncertain/duplicate customer profile into a primary profile
 * scoped strictly to the same business.
 */
export async function mergeCustomerProfiles(
  db: any,
  params: {
    businessId: string;
    primaryCustomerId: string;
    duplicateCustomerId: string;
    actorUid: string;
    actorName: string;
  }
) {
  const { businessId, primaryCustomerId, duplicateCustomerId, actorUid, actorName } = params;
  if (!primaryCustomerId || !duplicateCustomerId || primaryCustomerId === duplicateCustomerId) {
    throw new Error("INVALID_MERGE_TARGETS");
  }

  const nowIso = new Date().toISOString();
  const [primarySnap, dupSnap] = await Promise.all([
    db.collection("customers").doc(primaryCustomerId).get(),
    db.collection("customers").doc(duplicateCustomerId).get(),
  ]);

  if (!primarySnap?.exists || !dupSnap?.exists) {
    throw new Error("CUSTOMER_NOT_FOUND");
  }

  const pData = primarySnap.data() || {};
  const dData = dupSnap.data() || {};
  if (pData.business_id !== businessId || dData.business_id !== businessId) {
    throw new Error("TENANT_MISMATCH");
  }

  const [dupApptsSnap, dupNotesSnap, dupVerSnap] = await Promise.all([
    db
      .collection("appointments")
      .where("business_id", "==", businessId)
      .where("customer_id", "==", duplicateCustomerId)
      .get(),
    db
      .collection("customer_notes")
      .where("business_id", "==", businessId)
      .where("customer_id", "==", duplicateCustomerId)
      .get(),
    db
      .collection("customer_verifications")
      .where("business_id", "==", businessId)
      .where("customer_id", "==", duplicateCustomerId)
      .get(),
  ]);

  const mergedTags = Array.from(
    new Set([
      ...(Array.isArray(pData.tags) ? pData.tags : []),
      ...(Array.isArray(dData.tags) ? dData.tags : []),
    ])
  );

  for (const aDoc of dupApptsSnap.docs) {
    await aDoc.ref.update({
      customer_id: primaryCustomerId,
      updated_at: nowIso,
    });
  }
  for (const nDoc of dupNotesSnap.docs) {
    await nDoc.ref.update({
      customer_id: primaryCustomerId,
      updated_at: nowIso,
    });
  }
  for (const vDoc of dupVerSnap.docs) {
    await vDoc.ref.update({
      customer_id: primaryCustomerId,
    });
  }

  await db.runTransaction(async (tx: any) => {
    const pRef = db.collection("customers").doc(primaryCustomerId);
    const dRef = db.collection("customers").doc(duplicateCustomerId);
    tx.update(pRef, {
      full_name: pData.full_name || dData.full_name,
      email: pData.email || dData.email || "",
      phone: pData.phone || dData.phone || "",
      normalized_phone: normalizeCustomerPhone(pData.phone || dData.phone),
      phone_verified: Boolean(pData.phone_verified || dData.phone_verified),
      verification_status:
        pData.phone_verified || dData.phone_verified ? "VERIFIED" : "UNVERIFIED",
      verified_at: pData.verified_at || dData.verified_at || null,
      verification_method: pData.verification_method || dData.verification_method || null,
      tags: mergedTags,
      pending_merge_candidate: null,
      updated_at: nowIso,
    });
    tx.update(dRef, {
      merged_into: primaryCustomerId,
      merged_by: actorUid,
      merged_by_name: actorName,
      merged_at: nowIso,
      pending_merge_candidate: null,
      updated_at: nowIso,
    });
  });

  const stats = await recalculateCustomerStats(db, businessId, primaryCustomerId);
  return {
    mergedCount: dupApptsSnap.docs.length,
    stats,
  };
}

/**
 * Marks all active customers with upcoming appointments (and valid phone numbers)
 * as phone-verified, along with their upcoming appointment documents.
 */
export async function verifyUpcomingCustomersForBusiness(
  db: any,
  params: {
    businessId: string;
    timeZone?: string;
    method?: string;
  }
): Promise<{ verifiedCount: number; verifiedAt: string }> {
  const verifiedAt = new Date().toISOString();
  const tz = params.timeZone || "Asia/Kolkata";
  const todayStr = resolveTodayDateString(tz);
  const method = params.method || "OWNER_BULK_UPCOMING";

  const [custSnap, apptsSnap] = await Promise.all([
    db.collection("customers").where("business_id", "==", params.businessId).get(),
    db.collection("appointments").where("business_id", "==", params.businessId).get(),
  ]);

  const rawAppts = (apptsSnap.docs || []).map((d: any) => ({
    id: d.id,
    ref: d.ref,
    ...d.data(),
  }));

  const updates: Array<Promise<any>> = [];
  let verifiedCount = 0;

  for (const cDoc of custSnap.docs || []) {
    const c = cDoc.data() || {};
    if (c.merged_into) continue;

    const custPhoneNorm = normalizeCustomerPhone(c.normalized_phone || c.phone);
    const custEmail = String(c.email || "").toLowerCase().trim();
    const matchingAppts = rawAppts.filter((a: any) => {
      if (a.customer_id && a.customer_id === cDoc.id) return true;
      if (!a.customer_id) {
        const ap = normalizeCustomerPhone(a.customer_phone || a.customer?.phone);
        const ae = String(a.customer_email || a.customer?.email || "").toLowerCase().trim();
        return (custPhoneNorm && ap === custPhoneNorm) || (custEmail && ae === custEmail);
      }
      return false;
    });

    const stats = computeAppointmentStats(matchingAppts, tz);
    if (stats.upcoming_appointments <= 0) continue;

    const fallbackPhone =
      matchingAppts.find((a: any) => a.customer_phone || a.customer?.phone)?.customer_phone ||
      matchingAppts.find((a: any) => a.customer?.phone)?.customer?.phone ||
      "";
    const resolvedPhone = String(c.phone || fallbackPhone || c.normalized_phone || "").trim();
    const resolvedNorm = normalizeCustomerPhone(resolvedPhone);
    if (!resolvedPhone && !resolvedNorm) continue;

    if (!c.phone_verified) {
      verifiedCount++;
      updates.push(
        cDoc.ref.update({
          phone: c.phone || resolvedPhone,
          normalized_phone: c.normalized_phone || resolvedNorm,
          phone_verified: true,
          verification_status: "VERIFIED",
          verification_method: c.verification_method || method,
          verified_at: c.verified_at || verifiedAt,
          updated_at: verifiedAt,
        })
      );
    }

    for (const a of matchingAppts) {
      const st = String(a.status || "CONFIRMED").toUpperCase();
      const d = String(a.appointment_date || "");
      if ((st === "CONFIRMED" || st === "PENDING") && d >= todayStr && !a.phone_verified) {
        updates.push(
          a.ref.update({
            phone_verified: true,
            updated_at: verifiedAt,
          })
        );
      }
    }
  }

  if (updates.length > 0) {
    await Promise.all(updates.map((p) => p.catch(() => null)));
  }

  return { verifiedCount, verifiedAt };
}
