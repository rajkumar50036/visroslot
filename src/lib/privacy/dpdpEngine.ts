import crypto from "crypto";

/**
 * VISROSLOT — India DPDP Act 2023 & DPDP Rules 2025 Core Compliance Engine
 * Server-side primitives for:
 * - PII minimization & external AI redaction
 * - Input sanitization & rate limiting
 * - HMAC-signed session / unsubscribe tokens
 * - Granular consent lifecycle & withdrawal
 * - Children (<18) verifiable parental consent safeguards
 * - Data Principal rights execution (Access, Correction, Erasure, Grievance, Tracking)
 * - Statutory retention sweep (CERT-In / DPDP Rules 1-year log preservation)
 * - Security incident / breach detection, 72h SLA tracking & notifications
 */

export type DbLike = {
  collection(name: string): any;
};

export type ConsentPurpose =
  | "ESSENTIAL_BOOKING"
  | "ESSENTIAL_ACCOUNT_BILLING"
  | "OPTIONAL_MARKETING"
  | "OPTIONAL_ANALYTICS_COOKIES"
  | "OPTIONAL_AI_PERSONALIZATION"
  | "VERIFIABLE_PARENTAL_CONSENT";

export type PrivacyRequestType =
  | "ACCESS_DATA"
  | "CORRECT_DATA"
  | "UPDATE_DATA"
  | "ERASE_DATA"
  | "WITHDRAW_CONSENT"
  | "PRIVACY_GRIEVANCE"
  | "OTHER_PRIVACY_REQUEST";

export type PrivacyRequestLifecycleStatus =
  | "SUBMITTED"
  | "VERIFICATION_REQUIRED"
  | "UNDER_REVIEW"
  | "ADDITIONAL_INFO_REQUIRED"
  | "APPROVED"
  | "REJECTED"
  | "COMPLETED"
  | "COMPLETED_STATUTORY_TAX_RETAINED"
  | "IN_REVIEW_GRIEVANCE_OFFICER";

export const STATUTORY_LOG_RETENTION_DAYS = 365;
export const ANALYTICS_RETENTION_DAYS = 90;
export const CHECKOUT_SESSION_RETENTION_DAYS = 30;
export const COMPLETED_APPT_PII_RETENTION_DAYS = 365;

const rateLimiterStore = new Map<string, { count: number; resetAt: number }>();

function getSigningSecret(): string {
  const configured =
    process.env.SESSION_SIGNING_SECRET ||
    process.env.RAZORPAY_KEY_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY;
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("CRITICAL_SECURITY_MISCONFIGURATION: Missing server signing secret.");
  }
  return "visroslot_local_dev_signing_secret_only";
}

/**
 * Strips script tags, inline event handlers, and unsafe URL schemes from strings.
 */
export function stripDangerousMarkup(value: unknown, maxLen = 1000): string {
  const s = String(value ?? "")
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/on\w+\s*=/gi, "")
    .replace(/[<>]/g, "")
    .trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

/**
 * Sliding-window in-memory rate limiter for server endpoints.
 */
export function checkServerRateLimit(
  key: string,
  limit = 20,
  windowMs = 60_000
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  // Periodic pruning if map grows
  if (rateLimiterStore.size > 5000) {
    for (const [k, v] of Array.from(rateLimiterStore.entries())) {
      if (v.resetAt < now) rateLimiterStore.delete(k);
    }
  }

  const current = rateLimiterStore.get(key);
  if (!current || current.resetAt <= now) {
    const entry = { count: 1, resetAt: now + windowMs };
    rateLimiterStore.set(key, entry);
    return { allowed: true, remaining: Math.max(0, limit - 1), resetAt: entry.resetAt };
  }

  if (current.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: current.resetAt };
  }

  current.count += 1;
  return { allowed: true, remaining: Math.max(0, limit - current.count), resetAt: current.resetAt };
}

/**
 * Masks email/phone for public display or logs without disclosing raw PII.
 */
export function maskEmail(email?: string | null): string {
  if (!email || !email.includes("@")) return "***";
  const [local, domain] = email.split("@");
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}***@${domain}`;
}

export function maskPhone(phone?: string | null): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 4) return "****";
  return `******${digits.slice(-4)}`;
}

/**
 * Scrubs emails, Indian/international phone numbers, UPI IDs, cards, and secrets
 * before transmitting any text or prompt to external AI model providers.
 */
export function redactPiiText(text: string): string {
  if (!text) return "";
  return String(text)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
    .replace(/(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, "[REDACTED_PHONE]")
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}(?:[\s-]?\d{4})?\b/g, "[REDACTED_NUMBER]")
    .replace(/\b[a-z0-9._-]{2,}@(?:okicici|okhdfcbank|okaxis|oksbi|ybl|ibl|axl|paytm|upi)\b/gi, "[REDACTED_VPA]")
    .replace(/\b(?:Bearer\s+)[A-Za-z0-9._-]{16,}/gi, "Bearer [REDACTED_TOKEN]");
}

/**
 * Cryptographically signs & verifies session cookies or tokens with HMAC-SHA256.
 */
export function signTokenPayload(subject: string, ttlSeconds = 7 * 86400): string {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + ttlSeconds;
  const body = `${subject}.${exp}.${iat}`;
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(body)
    .digest("hex")
    .slice(0, 32);
  return `${body}.${sig}`;
}

export function verifySignedTokenPayload(token?: string | null): {
  valid: boolean;
  subject?: string;
  exp?: number;
  issuedAt?: number;
} {
  if (!token || !token.includes(".")) return { valid: false };
  const parts = token.split(".");
  if (parts.length !== 3 && parts.length !== 4) return { valid: false };

  const subject = parts[0];
  const expStr = parts[1];
  const iatStr = parts.length === 4 ? parts[2] : undefined;
  const providedSig = parts.length === 4 ? parts[3] : parts[2];

  const exp = Number(expStr);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!subject || !Number.isFinite(exp) || exp < nowSec) {
    return { valid: false };
  }

  const iat = iatStr !== undefined ? Number(iatStr) : exp - 7 * 86400;
  if (!Number.isFinite(iat)) {
    return { valid: false };
  }

  const signedBody = parts.length === 4 ? `${subject}.${expStr}.${iatStr}` : `${subject}.${expStr}`;
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(signedBody)
    .digest("hex")
    .slice(0, 32);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false };
  }
  return { valid: true, subject, exp, issuedAt: iat };
}

/**
 * Generates and verifies stateless HMAC-signed email unsubscribe tokens.
 */
export function createUnsubscribeToken(params: {
  email: string;
  businessId?: string | null;
  purpose?: ConsentPurpose;
}): string {
  const payload = JSON.stringify({
    e: params.email.trim().toLowerCase(),
    b: params.businessId || null,
    p: params.purpose || "OPTIONAL_MARKETING",
  });
  const b64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(b64)
    .digest("base64url")
    .slice(0, 24);
  return `${b64}.${sig}`;
}

export function verifyUnsubscribeToken(token?: string | null): {
  valid: boolean;
  email?: string;
  businessId?: string | null;
  purpose?: ConsentPurpose;
} {
  if (!token || !token.includes(".")) return { valid: false };
  const [b64, sig] = token.split(".");
  if (!b64 || !sig) return { valid: false };
  const expected = crypto
    .createHmac("sha256", getSigningSecret())
    .update(b64)
    .digest("base64url")
    .slice(0, 24);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { valid: false };
  try {
    const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
    return {
      valid: Boolean(parsed?.e),
      email: parsed.e,
      businessId: parsed.b || null,
      purpose: parsed.p || "OPTIONAL_MARKETING",
    };
  } catch {
    return { valid: false };
  }
}

/**
 * Evaluates DPDP Act Section 9 Children (<18) & Verifiable Parental Consent Safeguards.
 */
export function evaluateChildDataSafeguard(params: {
  isMinor?: boolean;
  age?: number | null;
  parentalConsentVerified?: boolean;
  guardianEmail?: string | null;
  marketingConsent?: boolean;
  aiPersonalizationConsent?: boolean;
}): {
  allowed: boolean;
  isChild: boolean;
  reason?: string;
  effectiveMarketingConsent: boolean;
  effectiveAiPersonalizationConsent: boolean;
} {
  const isChild =
    params.isMinor === true ||
    (typeof params.age === "number" && Number.isFinite(params.age) && params.age < 18);

  if (!isChild) {
    return {
      allowed: true,
      isChild: false,
      effectiveMarketingConsent: Boolean(params.marketingConsent),
      effectiveAiPersonalizationConsent: Boolean(params.aiPersonalizationConsent),
    };
  }

  const guardianValid = Boolean(
    params.parentalConsentVerified === true &&
      params.guardianEmail &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(params.guardianEmail.trim())
  );

  if (!guardianValid) {
    return {
      allowed: false,
      isChild: true,
      reason:
        "Verifiable parent or legal guardian consent with a valid guardian email is required before processing personal data of an individual under 18 years of age.",
      effectiveMarketingConsent: false,
      effectiveAiPersonalizationConsent: false,
    };
  }

  // Strictly prohibit behavioral profiling / targeted marketing for children
  return {
    allowed: true,
    isChild: true,
    effectiveMarketingConsent: false,
    effectiveAiPersonalizationConsent: false,
  };
}

/**
 * Records granular, purpose-bound consent with timestamp and lawful basis.
 */
export async function recordConsentEvent(params: {
  db: DbLike | null;
  userId?: string | null;
  customerId?: string | null;
  email?: string | null;
  phone?: string | null;
  businessId?: string | null;
  purpose: ConsentPurpose;
  granted: boolean;
  consentText: string;
  source: string;
  policyVersion?: string;
  consentMethod?: string;
  guardianEmail?: string | null;
}): Promise<string | null> {
  const { db } = params;
  if (!db) return null;

  const nowIso = new Date().toISOString();
  const cleanEmail = params.email ? params.email.trim().toLowerCase() : null;
  const cleanPhone = params.phone ? params.phone.replace(/\D/g, "").slice(-10) : null;
  const id = `cns_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const histId = `chist_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const policyVersion = String(params.policyVersion || "v2.0-2026-12");
  const consentMethod = String(params.consentMethod || "EXPLICIT_CHECKBOX");

  const recordPayload = {
    id,
    user_id: params.userId || null,
    customer_id: params.customerId || null,
    principal_email: cleanEmail,
    principal_phone: cleanPhone,
    business_id: params.businessId || null,
    purpose: params.purpose,
    granted: Boolean(params.granted),
    status: params.granted ? "ACTIVE" : "WITHDRAWN",
    policy_version: policyVersion,
    consent_method: consentMethod,
    consent_text: stripDangerousMarkup(params.consentText, 500),
    source: params.source,
    guardian_email: params.guardianEmail ? params.guardianEmail.trim().toLowerCase() : null,
    granted_at: params.granted ? nowIso : null,
    withdrawn_at: params.granted ? null : nowIso,
    created_at: nowIso,
    updated_at: nowIso,
  };

  await db.collection("consent_records").doc(id).set(recordPayload);

  // Immutable append-only audit entry (never overwritten)
  await db
    .collection("consent_history")
    .doc(histId)
    .set({
      id: histId,
      consent_record_id: id,
      user_id: params.userId || null,
      customer_id: params.customerId || null,
      principal_email: cleanEmail,
      principal_phone: cleanPhone,
      business_id: params.businessId || null,
      purpose: params.purpose,
      action: params.granted ? "GRANTED" : "WITHDRAWN",
      policy_version: policyVersion,
      method: consentMethod,
      source: params.source,
      created_at: nowIso,
    })
    .catch(() => {});

  return id;
}

/**
 * Withdraws consent cleanly across user profiles, CRM, appointments, and AI preferences,
 * stopping non-essential downstream processing immediately.
 */
export async function withdrawConsentByPrincipal(params: {
  db: DbLike | null;
  userId?: string | null;
  email?: string | null;
  phone?: string | null;
  businessId?: string | null;
  purpose?: ConsentPurpose | "ALL_OPTIONAL";
}): Promise<{ withdrawnCount: number; clearedPreferences: number }> {
  const { db } = params;
  if (!db) return { withdrawnCount: 0, clearedPreferences: 0 };

  const nowIso = new Date().toISOString();
  const cleanEmail = params.email ? params.email.trim().toLowerCase() : null;
  const cleanPhone = params.phone ? params.phone.replace(/\D/g, "").slice(-10) : null;
  let withdrawnCount = 0;
  let clearedPreferences = 0;

  // 1. Update matching consent_records
  if (cleanEmail) {
    const snap = await db
      .collection("consent_records")
      .where("principal_email", "==", cleanEmail)
      .get();
    for (const d of snap.docs) {
      const data = d.data();
      if (
        data.granted === true &&
        (params.purpose === "ALL_OPTIONAL" ||
          !params.purpose ||
          data.purpose === params.purpose ||
          String(data.purpose).startsWith("OPTIONAL_"))
      ) {
        await d.ref.update({
          granted: false,
          status: "WITHDRAWN",
          withdrawn_at: nowIso,
          updated_at: nowIso,
        });
        withdrawnCount++;
      }
    }
  }

  // 2. Append explicit withdrawal record
  await recordConsentEvent({
    db,
    userId: params.userId,
    email: cleanEmail,
    phone: cleanPhone,
    businessId: params.businessId,
    purpose:
      params.purpose && params.purpose !== "ALL_OPTIONAL"
        ? params.purpose
        : "OPTIONAL_MARKETING",
    granted: false,
    consentText: "Consent withdrawn by Data Principal",
    source: "WITHDRAWAL_ENDPOINT",
  });

  // 3. Stop marketing flags on users
  if (params.userId) {
    await db
      .collection("users")
      .doc(params.userId)
      .set(
        {
          marketing_consent: false,
          marketing_opt_out: true,
          consent_withdrawn_at: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      )
      .catch(() => {});
  } else if (cleanEmail) {
    const uSnap = await db.collection("users").where("email", "==", cleanEmail).get();
    for (const uDoc of uSnap.docs) {
      await uDoc.ref.update({
        marketing_consent: false,
        marketing_opt_out: true,
        consent_withdrawn_at: nowIso,
        updatedAt: nowIso,
      });
    }
  }

  // 4. Disable marketing_consent on appointments for this email/phone
  if (cleanEmail) {
    const aSnap = await db
      .collection("appointments")
      .where("customer_email", "==", cleanEmail)
      .get();
    for (const aDoc of aSnap.docs) {
      if (aDoc.data()?.marketing_consent) {
        await aDoc.ref.update({ marketing_consent: false, updated_at: nowIso });
        withdrawnCount++;
      }
    }
  }

  // 5. Remove AI personalization preferences if phone present
  if (cleanPhone) {
    const prefQuery = await db
      .collection("customer_ai_preferences")
      .where("customer_phone", "==", cleanPhone)
      .get();
    for (const pDoc of prefQuery.docs) {
      await pDoc.ref.delete();
      clearedPreferences++;
    }
  }

  await logPrivacyAudit(db, {
    action: "CONSENT_WITHDRAWN",
    principalEmail: cleanEmail,
    principalUid: params.userId || null,
    details: { withdrawnCount, clearedPreferences, purpose: params.purpose || "ALL_OPTIONAL" },
  });

  return { withdrawnCount, clearedPreferences };
}

/**
 * Logs immutable privacy / data-access audit trail events (minimum 1-year statutory retention).
 */
export async function logPrivacyAudit(
  db: DbLike | null,
  entry: {
    action: string;
    principalUid?: string | null;
    principalEmail?: string | null;
    businessId?: string | null;
    details?: Record<string, any>;
  }
): Promise<void> {
  if (!db) return;
  const nowIso = new Date().toISOString();
  await db
    .collection("privacy_audit_logs")
    .add({
      action: entry.action,
      principal_uid: entry.principalUid || null,
      principal_email_masked: entry.principalEmail ? maskEmail(entry.principalEmail) : null,
      business_id: entry.businessId || null,
      details: entry.details || {},
      statutory_retention_until: new Date(
        Date.now() + STATUTORY_LOG_RETENTION_DAYS * 86400_000
      ).toISOString(),
      created_at: nowIso,
    })
    .catch(() => {});
}

/**
 * Executes Section 11 Data Access Summary & Export for a verified Data Principal.
 */
export async function executeDataAccess(params: {
  db: DbLike;
  userId?: string | null;
  email: string;
  phone?: string | null;
}): Promise<Record<string, any>> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanPhone = params.phone ? params.phone.replace(/\D/g, "").slice(-10) : null;

  let profile: any = null;
  if (params.userId) {
    const uDoc = await params.db.collection("users").doc(params.userId).get();
    if (uDoc.exists) {
      const d = uDoc.data() || {};
      profile = {
        uid: uDoc.id,
        fullName: d.fullName || d.displayName || null,
        email: d.email || null,
        phone: d.phone || d.mobile || null,
        role: d.role || "CUSTOMER",
        marketingOptOut: Boolean(d.marketing_opt_out),
        createdAt: d.createdAt || d.created_at || null,
      };
    }
  }

  const [apptsSnap, consentsSnap, requestsSnap] = await Promise.all([
    params.db.collection("appointments").where("customer_email", "==", cleanEmail).get(),
    params.db.collection("consent_records").where("principal_email", "==", cleanEmail).get(),
    params.db.collection("privacy_requests").where("email", "==", cleanEmail).get(),
  ]);

  const appointments = apptsSnap.docs.map((d: any) => {
    const a = d.data();
    return {
      id: d.id,
      bookingReference: a.booking_reference,
      businessId: a.business_id,
      serviceName: a.service_name,
      appointmentDate: a.appointment_date,
      startTime: a.start_time,
      status: a.status,
      marketingConsent: Boolean(a.marketing_consent),
      createdAt: a.created_at,
    };
  });

  const consents = consentsSnap.docs.map((d: any) => {
    const c = d.data();
    return {
      purpose: c.purpose,
      status: c.status,
      grantedAt: c.granted_at,
      withdrawnAt: c.withdrawn_at,
      source: c.source,
    };
  });

  const requests = requestsSnap.docs.map((d: any) => ({
    requestId: d.data().requestId || d.id,
    requestType: d.data().requestType,
    status: d.data().status,
    createdAt: d.data().created_at,
  }));

  await logPrivacyAudit(params.db, {
    action: "DATA_ACCESS_EXPORT",
    principalUid: params.userId || null,
    principalEmail: cleanEmail,
    details: { appointmentsCount: appointments.length, consentsCount: consents.length, cleanPhone: Boolean(cleanPhone) },
  });

  return {
    exportedAt: new Date().toISOString(),
    principal: { email: cleanEmail, phone: cleanPhone ? maskPhone(cleanPhone) : null },
    profile,
    appointments,
    consents,
    privacyRequests: requests,
    thirdPartyProcessors: [
      { name: "Firebase (Google Cloud)", purpose: "Authentication & Encrypted Database Storage", location: "Asia-South1 / Global" },
      { name: "Razorpay Software Pvt. Ltd.", purpose: "UPI AutoPay & Subscription Payments", location: "India" },
      { name: "Resend / Brevo", purpose: "Transactional Booking & Billing Notifications", location: "TLS Encrypted Dispatch" },
      { name: "Cloudflare Workers", purpose: "HTTPS Edge Routing & DDoS Protection", location: "Global Edge" },
    ],
  };
}

/**
 * Executes Section 12 Data Correction / Updating across user & CRM/appointment records.
 */
export async function executeDataCorrection(params: {
  db: DbLike;
  userId?: string | null;
  currentEmail: string;
  updatedName?: string;
  updatedPhone?: string;
}): Promise<{ updatedRecords: number }> {
  const cleanEmail = params.currentEmail.trim().toLowerCase();
  const safeName = params.updatedName ? stripDangerousMarkup(params.updatedName, 120) : undefined;
  const safePhone = params.updatedPhone ? params.updatedPhone.replace(/\D/g, "").slice(-10) : undefined;
  const nowIso = new Date().toISOString();
  let updatedRecords = 0;

  if (params.userId && (safeName || safePhone)) {
    await params.db
      .collection("users")
      .doc(params.userId)
      .set(
        {
          ...(safeName ? { fullName: safeName, displayName: safeName } : {}),
          ...(safePhone ? { phone: safePhone } : {}),
          updatedAt: nowIso,
        },
        { merge: true }
      );
    updatedRecords++;
  }

  const apptSnap = await params.db
    .collection("appointments")
    .where("customer_email", "==", cleanEmail)
    .get();

  for (const d of apptSnap.docs) {
    const patch: Record<string, any> = { updated_at: nowIso };
    if (safeName) {
      patch.customer_name = safeName;
      patch["customer.name"] = safeName;
      patch["customer.full_name"] = safeName;
    }
    if (safePhone) {
      patch.customer_phone = safePhone;
      patch["customer.phone"] = safePhone;
    }
    await d.ref.update(patch);
    updatedRecords++;
  }

  const custSnap = await params.db
    .collection("customers")
    .where("email", "==", cleanEmail)
    .get();
  for (const d of custSnap.docs) {
    const patch: Record<string, any> = { updated_at: nowIso };
    if (safeName) patch.full_name = safeName;
    if (safePhone) patch.phone = safePhone;
    await d.ref.update(patch);
    updatedRecords++;
  }

  await logPrivacyAudit(params.db, {
    action: "DATA_CORRECTION_EXECUTED",
    principalUid: params.userId || null,
    principalEmail: cleanEmail,
    details: { updatedRecords },
  });

  return { updatedRecords };
}

/**
 * Executes Section 12 Customer/Account Erasure & PII Anonymization while preserving
 * statutory tax/accounting financial ledgers.
 */
export async function executeDataErasure(params: {
  db: DbLike;
  userId?: string | null;
  email?: string | null;
  phone?: string | null;
}): Promise<{
  anonymizedAppointments: number;
  anonymizedCustomers: number;
  deletedPreferences: number;
  statutoryFinancialRecordsRetained: number;
}> {
  const { db, userId } = params;
  const nowIso = new Date().toISOString();
  const cleanEmail = params.email ? params.email.trim().toLowerCase() : null;
  const cleanPhone = params.phone ? params.phone.replace(/\D/g, "").slice(-10) : null;

  let anonymizedAppointments = 0;
  let anonymizedCustomers = 0;
  let deletedPreferences = 0;
  let statutoryFinancialRecordsRetained = 0;

  if (userId) {
    const userRef = db.collection("users").doc(userId);
    const uSnap = await userRef.get();
    if (uSnap.exists) {
      const uData = uSnap.data() || {};
      await userRef.set(
        {
          fullName: "Deleted User (DPDP Anonymized)",
          displayName: "Deleted User",
          phone: "0000000000",
          email: `deleted_${userId.slice(0, 8)}@visroslot.anonymized`,
          customerPhotoURL: "",
          photoURL: "",
          avatar_url: "",
          status: "DELETED",
          deleted: true,
          deleted_at: nowIso,
          anonymized_at: nowIso,
          marketing_consent: false,
          marketing_opt_out: true,
        },
        { merge: true }
      );

      // Pause owned business booking pages
      if (uData.role === "OWNER" || uData.business_id) {
        const bizQuery = await db
          .collection("businesses")
          .where("owner_id", "==", userId)
          .get();
        for (const bDoc of bizQuery.docs) {
          await bDoc.ref.update({
            publicBookingStatus: "PAUSED",
            publicBookingPauseReason: "OWNER_ACCOUNT_DELETED",
            status: "SUSPENDED",
            updated_at: nowIso,
          });
        }
      }
    }
  }

  // Anonymize matching appointments (preserving aggregate slot metadata & financial accounting)
  const targetEmail = cleanEmail;
  if (targetEmail) {
    const apptSnap = await db
      .collection("appointments")
      .where("customer_email", "==", targetEmail)
      .get();
    for (const aDoc of apptSnap.docs) {
      await aDoc.ref.update({
        customer_name: "Anonymized Customer",
        customer_email: `erased_${aDoc.id.slice(0, 8)}@visroslot.anonymized`,
        customer_phone: "0000000000",
        customer_notes: null,
        marketing_consent: false,
        customer: {
          name: "Anonymized Customer",
          full_name: "Anonymized Customer",
          email: `erased_${aDoc.id.slice(0, 8)}@visroslot.anonymized`,
          phone: "0000000000",
        },
        pii_erased: true,
        pii_erased_at: nowIso,
        updated_at: nowIso,
      });
      anonymizedAppointments++;
    }

    const custSnap = await db.collection("customers").where("email", "==", targetEmail).get();
    for (const cDoc of custSnap.docs) {
      await cDoc.ref.update({
        full_name: "Anonymized Customer",
        email: `erased_${cDoc.id.slice(0, 8)}@visroslot.anonymized`,
        phone: "0000000000",
        notes: null,
        pii_erased: true,
        pii_erased_at: nowIso,
        updated_at: nowIso,
      });
      anonymizedCustomers++;
    }
  }

  if (cleanPhone) {
    const prefSnap = await db
      .collection("customer_ai_preferences")
      .where("customer_phone", "==", cleanPhone)
      .get();
    for (const pDoc of prefSnap.docs) {
      await pDoc.ref.delete();
      deletedPreferences++;
    }
  }

  if (userId) {
    const paySnap = await db.collection("payments").where("user_id", "==", userId).get();
    for (const pDoc of paySnap.docs) {
      statutoryFinancialRecordsRetained++;
      await pDoc.ref.update({
        customer_email: `tax_retained_${userId.slice(0, 8)}@visroslot.anonymized`,
        statutory_retention_only: true,
        retention_reason: "INDIA_TAX_AND_ACCOUNTING_STATUTE",
        updated_at: nowIso,
      });
    }
  }

  await logPrivacyAudit(db, {
    action: "DATA_ERASURE_EXECUTED",
    principalUid: userId || null,
    principalEmail: cleanEmail,
    details: {
      anonymizedAppointments,
      anonymizedCustomers,
      deletedPreferences,
      statutoryFinancialRecordsRetained,
    },
  });

  return {
    anonymizedAppointments,
    anonymizedCustomers,
    deletedPreferences,
    statutoryFinancialRecordsRetained,
  };
}

/**
 * Automated Purpose-Based Retention Sweep.
 * Purges expired OTPs, stale checkout drafts, aged analytics (>90d), and anonymizes old appointment PII (>365d),
 * while strictly preserving statutory security/audit logs >= 365 days.
 */
export async function runRetentionSweep(db: DbLike, now = new Date()): Promise<{
  expiredOtpDeleted: number;
  staleCheckoutsDeleted: number;
  agedAnalyticsPurged: number;
  oldAppointmentsAnonymized: number;
  statutoryLogsPreserved: number;
}> {
  const nowIso = now.toISOString();
  const otpCutoff = new Date(now.getTime() - 15 * 60_000).toISOString();
  const checkoutCutoff = new Date(
    now.getTime() - CHECKOUT_SESSION_RETENTION_DAYS * 86400_000
  ).toISOString();
  const analyticsCutoff = new Date(
    now.getTime() - ANALYTICS_RETENTION_DAYS * 86400_000
  ).toISOString();
  const apptCutoff = new Date(
    now.getTime() - COMPLETED_APPT_PII_RETENTION_DAYS * 86400_000
  ).toISOString();

  let expiredOtpDeleted = 0;
  let staleCheckoutsDeleted = 0;
  let agedAnalyticsPurged = 0;
  let oldAppointmentsAnonymized = 0;
  let statutoryLogsPreserved = 0;

  const [otpSnap, pOtpSnap, chkSnap, anaSnap, apptSnap, auditSnap] = await Promise.all([
    db.collection("customer_verification_codes").get(),
    db.collection("privacy_verification_codes").get(),
    db.collection("checkout_sessions").get(),
    db.collection("analytics_events").get(),
    db.collection("appointments").get(),
    db.collection("privacy_audit_logs").get(),
  ]);

  for (const d of [...otpSnap.docs, ...pOtpSnap.docs]) {
    const exp = d.data()?.expires_at || d.data()?.created_at;
    if (exp && exp < otpCutoff) {
      await d.ref.delete();
      expiredOtpDeleted++;
    }
  }

  for (const d of chkSnap.docs) {
    const ts = d.data()?.updated_at || d.data()?.created_at;
    if (ts && ts < checkoutCutoff) {
      await d.ref.delete();
      staleCheckoutsDeleted++;
    }
  }

  for (const d of anaSnap.docs) {
    const ts = d.data()?.created_at;
    if (ts && ts < analyticsCutoff) {
      await d.ref.delete();
      agedAnalyticsPurged++;
    }
  }

  for (const d of apptSnap.docs) {
    const a = d.data();
    const ts = a?.created_at || a?.appointment_date;
    if (!a?.pii_erased && ts && ts < apptCutoff) {
      await d.ref.update({
        customer_name: "Retention Anonymized",
        customer_email: `retention_${d.id.slice(0, 8)}@visroslot.anonymized`,
        customer_phone: "0000000000",
        customer_notes: null,
        pii_erased: true,
        pii_erased_at: nowIso,
      });
      oldAppointmentsAnonymized++;
    }
  }

  statutoryLogsPreserved = auditSnap.docs.length;

  await logPrivacyAudit(db, {
    action: "RETENTION_SWEEP_EXECUTED",
    details: {
      expiredOtpDeleted,
      staleCheckoutsDeleted,
      agedAnalyticsPurged,
      oldAppointmentsAnonymized,
      statutoryLogsPreserved,
    },
  });

  return {
    expiredOtpDeleted,
    staleCheckoutsDeleted,
    agedAnalyticsPurged,
    oldAppointmentsAnonymized,
    statutoryLogsPreserved,
  };
}

/**
 * Security Incident & Data Breach Management (DPDP Section 8(6) & CERT-In 72h notification tracking).
 */
export async function recordSecurityIncident(params: {
  db: DbLike | null;
  incidentType: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  summary: string;
  affectedPrincipalEmails?: string[];
  evidence?: Record<string, any>;
}): Promise<{ incidentId: string; reportingDeadline72h: string } | null> {
  const { db } = params;
  if (!db) return null;

  const now = new Date();
  const nowIso = now.toISOString();
  const reportingDeadline72h = new Date(now.getTime() + 72 * 3600_000).toISOString();
  const incidentId = `INC-${nowIso.slice(0, 10).replace(/-/g, "")}-${crypto
    .randomBytes(3)
    .toString("hex")
    .toUpperCase()}`;

  await db
    .collection("security_incidents")
    .doc(incidentId)
    .set({
      incident_id: incidentId,
      incident_type: params.incidentType,
      severity: params.severity,
      status: "OPEN_INVESTIGATING",
      summary: stripDangerousMarkup(params.summary, 600),
      affected_principals_count: params.affectedPrincipalEmails?.length || 0,
      affected_principal_emails_masked: (params.affectedPrincipalEmails || []).map(maskEmail),
      evidence: params.evidence || {},
      statutory_72h_deadline: reportingDeadline72h,
      regulator_notified: false,
      principals_notified: false,
      remediation_notes: null,
      detected_at: nowIso,
      updated_at: nowIso,
    });

  await db.collection("admin_audit_logs").add({
    action: "SECURITY_INCIDENT_DETECTED",
    target_type: "system",
    target_id: incidentId,
    target_record: incidentId,
    outcome: "ALERT",
    details: {
      incidentType: params.incidentType,
      severity: params.severity,
      reportingDeadline72h,
    },
    created_at: nowIso,
  });

  return { incidentId, reportingDeadline72h };
}
