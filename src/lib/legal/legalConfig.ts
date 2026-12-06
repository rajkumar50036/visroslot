export type LegalDocumentKey =
  | "terms"
  | "privacy-policy"
  | "cookie-policy"
  | "data-deletion"
  | "grievance-redressal";

export interface LegalSectionItem {
  heading: string;
  body: string[];
  bullets?: string[];
}

export interface LegalDocumentData {
  key: LegalDocumentKey;
  title: string;
  subtitle: string;
  version: string;
  effectiveDate: string;
  lastUpdatedDate: string;
  status: "PUBLISHED" | "DRAFT";
  requiresReacceptance: boolean;
  sections: LegalSectionItem[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface LegalSettingsData {
  brandName: string;
  isRegisteredEntity?: boolean;
  registrationType?: string;
  registrationNumber?: string;
  entityName: string;
  registeredAddress: string;
  supportEmail: string;
  privacyEmail: string;
  officialGrievanceChannel?: string;
  grievanceOfficerName: string;
  grievanceOfficerEmail: string;
  grievanceOfficerPersonalPhone?: string;
  grievanceOfficerPersonalEmail?: string;
  contactPhone: string;
  websiteUrl: string;
  effectiveDate: string;
  lastUpdatedDate: string;
  policyVersion: string;
  privacyRequestSlaDays: number | null;
  breachNotificationWindowHours: number | null;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_LEGAL_SETTINGS: LegalSettingsData = {
  brandName: "VISRO SLOT",
  isRegisteredEntity: false,
  registrationType: "Unregistered SaaS Business",
  registrationNumber: "",
  entityName: "",
  registeredAddress: "",
  supportEmail: "privacy@visroslot.com",
  privacyEmail: "privacy@visroslot.com",
  officialGrievanceChannel: "VISRO SLOT Privacy & Grievance Desk",
  grievanceOfficerName: "",
  grievanceOfficerEmail: "privacy@visroslot.com",
  grievanceOfficerPersonalPhone: "",
  grievanceOfficerPersonalEmail: "",
  contactPhone: "",
  websiteUrl: "https://visroslot.pages.dev",
  effectiveDate: "2026-12-06",
  lastUpdatedDate: "2026-12-06",
  policyVersion: "v2.0",
  privacyRequestSlaDays: null,
  breachNotificationWindowHours: null,
};

const PLACEHOLDER_REGEX =
  /(\[INSERT|\bTODO\b|\bTBD\b|\bPLACEHOLDER\b|\bLOREM IPSUM\b|<INSERT|XXX{2,}|SAMPLE_ADDRESS)/i;

export function containsUnfinishedPlaceholder(value?: string | null): boolean {
  if (!value || typeof value !== "string") return false;
  return PLACEHOLDER_REGEX.test(value);
}

export function isEntityRegistered(settings: Partial<LegalSettingsData>): boolean {
  if (settings.isRegisteredEntity === true) return true;
  if (settings.isRegisteredEntity === false) return false;
  return Boolean(String(settings.entityName ?? "").trim() && String(settings.registeredAddress ?? "").trim());
}

export function validateLegalDetailsForPublish(settings: Partial<LegalSettingsData>): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const registered = isEntityRegistered(settings);

  const requiredFields: Array<{ key: keyof LegalSettingsData; label: string }> = [
    { key: "supportEmail", label: "Support Email" },
    { key: "privacyEmail", label: "Privacy Contact Email" },
    { key: "grievanceOfficerEmail", label: "Official Grievance Channel Email" },
    { key: "websiteUrl", label: "Website Address" },
    { key: "effectiveDate", label: "Effective Date" },
    { key: "lastUpdatedDate", label: "Last Updated Date" },
  ];

  if (registered) {
    requiredFields.unshift(
      { key: "entityName", label: "Registered Legal Entity Name" },
      { key: "registeredAddress", label: "Registered Office Address" }
    );
  }

  for (const field of requiredFields) {
    const val = String(settings[field.key] ?? "").trim();
    if (!val) {
      errors.push(`${field.label} is required before publishing.`);
    } else if (containsUnfinishedPlaceholder(val)) {
      errors.push(`${field.label} contains an unfinished placeholder.`);
    }
  }

  for (const optionalKey of [
    "entityName",
    "registeredAddress",
    "registrationNumber",
    "grievanceOfficerName",
  ] as const) {
    const optionalVal = String(settings[optionalKey] ?? "").trim();
    if (optionalVal && containsUnfinishedPlaceholder(optionalVal)) {
      errors.push(`${optionalKey} contains an unfinished placeholder.`);
    }
  }

  for (const emailKey of ["supportEmail", "privacyEmail", "grievanceOfficerEmail"] as const) {
    const emailVal = String(settings[emailKey] ?? "").trim();
    if (emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      errors.push(`${emailKey} must be a valid email address.`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function redactPrivateLegalSettings(settings: LegalSettingsData): LegalSettingsData {
  return {
    ...settings,
    grievanceOfficerName: "",
    grievanceOfficerPersonalPhone: "",
    grievanceOfficerPersonalEmail: "",
    contactPhone: "",
  };
}

export function formatLegalDisplayDetails(settings: LegalSettingsData) {
  const registered = isEntityRegistered(settings);
  const officialDesk =
    (settings.officialGrievanceChannel || "").trim() || "VISRO SLOT Privacy & Grievance Desk";
  const regNum = (settings.registrationNumber || "").trim();

  return {
    ...settings,
    isRegistered: registered,
    displayEntity:
      registered && settings.entityName.trim()
        ? regNum
          ? `${settings.entityName.trim()} (${regNum})`
          : settings.entityName.trim()
        : `${settings.brandName || "VISRO SLOT"} (Unregistered SaaS Business)`,
    operatorStatusNote:
      registered && settings.entityName.trim()
        ? `VISRO SLOT is operated by ${settings.entityName.trim()}${
            regNum ? ` (Registration: ${regNum})` : ""
          }.`
        : "VISRO SLOT is currently an unregistered SaaS business operating under the VISRO SLOT brand name and is not a registered Private Limited company, LLP, or other incorporated corporate entity.",
    displayAddress:
      registered && settings.registeredAddress.trim() ? settings.registeredAddress.trim() : "",
    displayGrievanceOfficer: officialDesk,
    isEntityComplete: true,
  };
}

export function getDefaultLegalDocuments(
  rawSettings: LegalSettingsData = DEFAULT_LEGAL_SETTINGS
): Record<LegalDocumentKey, LegalDocumentData> {
  const s = formatLegalDisplayDetails(redactPrivateLegalSettings(rawSettings));
  const ver = s.policyVersion || "v2.0";
  const eff = s.effectiveDate || "2026-12-06";
  const upd = s.lastUpdatedDate || "2026-12-06";

  const terms: LegalDocumentData = {
    key: "terms",
    title: "Terms & Conditions",
    subtitle: "Platform rules, subscription & AutoPay terms, customer & business responsibilities",
    version: ver,
    effectiveDate: eff,
    lastUpdatedDate: upd,
    status: "PUBLISHED",
    requiresReacceptance: true,
    sections: [
      {
        heading: "1. Introduction and Service Operator Identification",
        body: [
          `These Terms & Conditions govern access to and use of ${s.brandName} (${s.websiteUrl}), operated by ${s.displayEntity}. ${s.operatorStatusNote}`,
          "By creating an account, booking an appointment, or activating a business workspace, you agree to these Terms under applicable Indian law (including the Information Technology Act, 2000 and the Digital Personal Data Protection Act, 2023). Note: Legal documents should undergo periodic review with qualified Indian legal counsel.",
        ],
      },
      {
        heading: "2. VISRO SLOT Platform Description",
        body: [
          "VISRO SLOT provides online appointment scheduling, multi-staff slot management, QR booking pages, customer profile & visit history management, and SaaS subscription billing tools for service businesses.",
        ],
      },
      {
        heading: "3. Customer Responsibilities",
        body: [
          "Customers booking appointments must provide accurate name, mobile number, and email details, attend confirmed appointments on time, and avoid submitting abusive, fraudulent, or duplicate spam bookings.",
        ],
      },
      {
        heading: "4. Business-Owner Responsibilities",
        body: [
          "Business owners are responsible for accurate service descriptions, transparent pricing, operating hours, team availability, lawful handling of customer data collected via their booking link, and timely response to customer privacy requests.",
        ],
      },
      {
        heading: "5. Staff-Account Responsibilities",
        body: [
          "Authorized staff members must keep login credentials confidential, access only the customer records and private notes permitted by the business owner, never export customer data without authorization, and restrict internal notes strictly to legitimate service notes.",
        ],
      },
      {
        heading: "6. Appointment Booking & Cancellation Rules",
        body: [
          "Confirmed bookings generate a booking reference and private management link. Customers may cancel or reschedule within the advance notice window configured by the business (typically 2 hours unless specified otherwise by the business).",
        ],
      },
      {
        heading: "7. Slot Availability & Booking Limitations",
        body: [
          "Slot availability depends on business hours, holidays, staff schedules, and configured per-slot customer capacity limits enforced atomically on the server.",
        ],
      },
      {
        heading: "8. Customer Profiles & Appointment History",
        body: [
          "When a customer books with a business, VISRO SLOT creates or updates a business-scoped customer profile linking upcoming, completed, cancelled, and no-show history so returning clients are recognized cleanly.",
        ],
      },
      {
        heading: "9. Subscription Plans & Features",
        body: [
          "VISRO SLOT offers Professional (Rs. 499/month or Rs. 4,990/year) and Business (Rs. 999/month or Rs. 9,990/year) plans with clear staff, slot, and booking limits displayed prior to checkout.",
        ],
      },
      {
        heading: "10. Seven-Day Free Trial Eligibility & Conditions",
        body: [
          "Eligible new business customers receive a 7-day free trial (with up to 10 trial appointments). Existing or prior-trial customers are detected server-side and proceed directly to regular paid billing without duplicate trial periods.",
        ],
      },
      {
        heading: "11. One-Time Verification Payment (Rs. 2 Verification & Refund)",
        body: [
          "Where configured for new-customer eligibility verification, a one-time Rs. 2 verification charge is collected via Razorpay and automatically refunded in full. The Rs. 2 verification transaction is NOT subscription revenue and does NOT authorize recurring payments.",
        ],
      },
      {
        heading: "12. Separate UPI AutoPay Mandate Authorization",
        body: [
          "Recurring billing requires a separate, explicit Razorpay Subscription / UPI AutoPay mandate authorization clearly disclosing the monthly/yearly recurring amount and first billing date.",
        ],
      },
      {
        heading: "13. Recurring Subscription Payments",
        body: [
          "After trial completion (or immediately for existing customers), recurring payments are billed on the authorized billing date and verified strictly via server-side Razorpay webhook/API verification.",
        ],
      },
      {
        heading: "14. Payment Failures & Renewal",
        body: [
          "If a recurring payment fails or remains unpaid past the grace/billing window, subscription access and public booking intake may pause until the overdue invoice or renewal payment succeeds cleanly without creating duplicate subscriptions.",
        ],
      },
      {
        heading: "15. Clear Distinction: Cancellations, AutoPay Revocation & Deletion",
        body: [
          "Users must understand four completely distinct actions on VISRO SLOT:",
        ],
        bullets: [
          "Cancelling a Subscription: Stops upcoming plan renewals at the end of the current paid period; paid access continues until the paid period ends.",
          "Revoking an AutoPay Mandate: Performed in your UPI app (Google Pay, PhonePe, Paytm, BHIM) or Razorpay mandate view; stops future recurring debits immediately without erasing paid period remaining or deleting business data.",
          "Cancelling an Appointment: Cancels an individual customer time slot while keeping the cancelled booking in appointment history.",
          "Requesting Account Deletion: Initiates identity verification and erasure/anonymization of eligible personal data via /privacy-requests (subject to statutory tax/accounting retention).",
        ],
      },
      {
        heading: "16. Public Booking-Link Suspension After Subscription Expiry",
        body: [
          "When a subscription expires or a required payment mandate is revoked/unpaid past validity, the public booking URL pauses new booking intake. Renewing the subscription restores public booking access cleanly.",
        ],
      },
      {
        heading: "17. Data Preservation After Subscription Expiry",
        body: [
          "Subscription expiry, cancellation, or failed renewal NEVER triggers automatic deletion of business records, customer profiles, private staff notes, or appointment history.",
        ],
      },
      {
        heading: "18. Prohibited Activities & Misuse",
        body: [
          "Users must not bypass slot capacity checks, scrape another tenant's customer data, abuse OTP systems, impersonate staff/owners, or upload unlawful or harmful content.",
        ],
      },
      {
        heading: "19. Payment Disclosures & Third-Party Infrastructure",
        body: [
          `SaaS subscription payments, Rs. 2 verification charges/refunds, and recurring UPI AutoPay mandates on ${s.brandName} are processed through Razorpay Software Pvt. Ltd. on behalf of ${s.displayEntity} in accordance with applicable Indian payment and RBI recurring mandate guidelines.`,
          "Authentication and database services run on Google Cloud / Firebase; transactional emails dispatch via Resend/Brevo; HTTPS edge delivery runs on Cloudflare.",
        ],
      },
      {
        heading: "20. Intellectual Property",
        body: [
          `The ${s.brandName} brand, software, UI design, and booking engine remain the property of ${s.displayEntity}. Businesses retain ownership of their own business content and customer lists.`,
        ],
      },
      {
        heading: "21. Service Availability & Limitations",
        body: [
          "We strive for continuous availability, though scheduled maintenance, telecom outages, or upstream bank/UPI gateway interruptions may temporarily affect notifications or checkouts.",
        ],
      },
      {
        heading: "22. Liability Limitations",
        body: [
          "To the extent permitted by applicable Indian law, VISRO SLOT is not liable for service quality disputes between customers and independent businesses or for indirect/consequential damages.",
        ],
      },
      {
        heading: "23. Account Suspension & Termination",
        body: [
          "VISRO SLOT may suspend accounts engaged in fraud, security abuse, unauthorized cross-tenant access, or lawful court/regulator directives.",
        ],
      },
      {
        heading: "24. Dispute Resolution & Governing Law",
        body: [
          "These Terms are governed by the laws of India, with courts of competent jurisdiction in India presiding over formal disputes.",
        ],
      },
      {
        heading: "25. Contact & Official Grievance Information",
        body: [
          `Service Operator: ${s.displayEntity}`,
          `Official Support & Privacy Desk: ${s.supportEmail} | Official Grievance Channel (${s.displayGrievanceOfficer}): ${s.grievanceOfficerEmail} | Online Portal: /privacy-requests`,
          ...(s.displayAddress ? [`Registered Office Address: ${s.displayAddress}`] : []),
        ],
      },
    ],
  };

  const privacyPolicy: LegalDocumentData = {
    key: "privacy-policy",
    title: "Privacy Policy (DPDP Act 2023)",
    subtitle: "How VISRO SLOT collects, processes, protects, retains, and shares digital personal data",
    version: ver,
    effectiveDate: eff,
    lastUpdatedDate: upd,
    status: "PUBLISHED",
    requiresReacceptance: true,
    sections: [
      {
        heading: "A. Personal Data We Actually Collect",
        body: [
          "VISRO SLOT collects only the personal data strictly used by its live website, booking engine, CRM, authentication, and billing flows:",
        ],
        bullets: [
          "Account & Profile Details: Full name, email address, phone number, and authentication identifiers (Firebase UID / session tokens).",
          "Business & Staff Information: Business name, category, location/address/city, operating hours, services, and staff roster names/emails/phones/roles.",
          "Appointment & Customer CRM Information: Service selected, appointment date/time, assigned staff, booking reference, optional booking notes, customer profile ID, visit counts, contact verification status, and internal staff notes.",
          "Payment & Subscription References: Razorpay payment IDs, subscription IDs, mandate references, refund IDs, plan names, and billing status (never raw card numbers or UPI PINs).",
          "Technical & Device Information: Security rate-limit IP hashes, browser/device category (mobile/tablet/desktop), Web Push endpoints where enabled, and optional first-party page telemetry ONLY if cookie analytics consent is granted.",
        ],
      },
      {
        heading: "B. Purposes of Processing",
        body: ["Personal data is processed strictly for specified, lawful purposes:"],
        bullets: [
          "Creating and managing business owner, staff, and customer accounts.",
          "Providing online appointment booking, rescheduling, and cancellation workflows.",
          "Managing business-scoped customer profiles and appointment history.",
          "Sending transactional appointment confirmations, reminders, and receipts.",
          "Processing Razorpay Rs. 2 verification refunds, AutoPay mandates, and subscriptions.",
          "Preventing fraud, double-booking abuse, and unauthorized cross-tenant access.",
          "Providing customer support, grievance redressal, and platform security.",
        ],
      },
      {
        heading: "C. Data Sharing with Authorized Parties & Actual Providers",
        body: ["VISRO SLOT shares personal data only where necessary for requested services:"],
        bullets: [
          "Relevant Business Owner & Authorized Staff: Receive appointment and customer profile data belonging strictly to their business.",
          "Google Cloud / Firebase: Authentication and Cloud Firestore database storage.",
          "Razorpay Software Pvt. Ltd.: Verification payments, refunds, and UPI AutoPay subscription billing.",
          "Resend / Brevo: Transactional booking OTPs, confirmations, reminders, and invoice emails.",
          "Cloudflare, Inc.: HTTPS edge routing, Workers compute, KV rate limiting, and Pages delivery.",
          "Legal Authorities: Only when required by applicable law, lawful government order, or court directive.",
        ],
      },
      {
        heading: "D. Data Retention & Non-Deletion on Subscription Expiry",
        body: [
          "Business profiles, customer CRM profiles, internal notes, and appointment histories remain preserved when a subscription expires, AutoPay is revoked, or a booking link is paused.",
          "Upon verified Data Erasure request via /privacy-requests, personal identifiers are deleted or irreversibly anonymized while statutory financial/payment/tax records and security audit logs are retained solely as required under Indian tax, CERT-In, and DPDP rules.",
        ],
      },
      {
        heading: "E. Your DPDP Data Protection Rights",
        body: [
          "Data Principals can submit verified requests at /privacy-requests for: Access to personal data, Correction/Completion/Updating, Erasure (where eligible), Withdrawal of optional consent, and Grievance Redressal.",
          `Official Privacy & Grievance Channel: ${s.displayGrievanceOfficer} (${s.grievanceOfficerEmail}) | Online Portal: /privacy-requests.`,
        ],
      },
    ],
  };

  const cookiePolicy: LegalDocumentData = {
    key: "cookie-policy",
    title: "Cookie & Local Storage Policy",
    subtitle: "Clear explanation of strictly essential session cookies and optional first-party analytics",
    version: ver,
    effectiveDate: eff,
    lastUpdatedDate: upd,
    status: "PUBLISHED",
    requiresReacceptance: false,
    sections: [
      {
        heading: "1. What Technologies VISRO SLOT Uses",
        body: [
          "VISRO SLOT does NOT load third-party ad networks, social tracking pixels, or marketing retargeting cookies. Only two categories actually exist on the platform:",
        ],
      },
      {
        heading: "2. Category A — Essential Cookies & Local Storage (Always Active)",
        body: [
          "Strictly required for login sessions, cryptographic CSRF/session verification, theme choice, and saving your cookie consent decision:",
        ],
        bullets: [
          "visroslot_user_sig & visroslot_admin_sig (HttpOnly HMAC-signed session cookies)",
          "visroslot_session (session navigation presence)",
          "visroslot_theme (light/dark UI preference)",
          "visroslot_cookie_consent_v1 (stores your Accept / Reject / Customize choice)",
        ],
      },
      {
        heading: "3. Category B — First-Party Analytics (Optional — Disabled Until Consented)",
        body: [
          "Used solely for anonymous first-party page counts and feature usage insights on public marketing and booking pages (visroslot_vid sent to /api/analytics/collect). Optional analytics remains completely disabled until you explicitly choose Accept All or enable First-Party Analytics in Customize Preferences.",
        ],
      },
      {
        heading: "4. Changing Your Preferences Anytime",
        body: [
          "You can withdraw or update your analytics preference at any time by clicking 'Cookie Settings' in the footer or on this page.",
        ],
      },
    ],
  };

  const dataDeletion: LegalDocumentData = {
    key: "data-deletion",
    title: "Data Deletion & Retention Information",
    subtitle: "How account deletion works, what gets anonymized, and statutory records retained",
    version: ver,
    effectiveDate: eff,
    lastUpdatedDate: upd,
    status: "PUBLISHED",
    requiresReacceptance: false,
    sections: [
      {
        heading: "1. Identity Verification Before Deletion",
        body: [
          "Before executing data deletion, VISRO SLOT verifies your identity via an active signed-in session or 6-digit email OTP dispatched to your registered email address.",
        ],
      },
      {
        heading: "2. Consequences of Account Deletion",
        body: [
          "For business owners: activating account deletion pauses your public booking link, disables workspace access, and anonymizes your account credentials. For customers: contact names, emails, phones, notes, and optional AI preferences are anonymized.",
        ],
      },
      {
        heading: "3. Information Retained Under Statutory Legal Obligations",
        body: [
          "Financial payment ledgers, invoices, refunds, and GST/Income Tax accounting records cannot be deleted prematurely and are preserved in anonymized/restricted form as required under Indian tax and accounting laws and DPDP Act Section 8(7). Security/privacy audit logs are retained as required by law.",
        ],
      },
      {
        heading: "4. Subscription Expiry Does NOT Delete Your Data",
        body: [
          "Cancelled or expired subscriptions pause public booking access according to plan rules, but customer profiles, notes, and appointment histories remain safely preserved until you explicitly request deletion.",
        ],
      },
    ],
  };

  const grievanceRedressal: LegalDocumentData = {
    key: "grievance-redressal",
    title: "Grievance Redressal Policy",
    subtitle: "How to escalate privacy, consent, security, or platform concerns",
    version: ver,
    effectiveDate: eff,
    lastUpdatedDate: upd,
    status: "PUBLISHED",
    requiresReacceptance: false,
    sections: [
      {
        heading: "1. Dedicated Official Privacy & Grievance Contact Channel",
        body: [
          `Official Desk: ${s.displayGrievanceOfficer}`,
          `Official Grievance & Privacy Email: ${s.grievanceOfficerEmail}`,
          `Online Privacy & Grievance Portal: /privacy-requests (select Privacy Grievance to receive a DPDP tracking ID)`,
          `Service Operator: ${s.operatorStatusNote}`,
          ...(s.displayAddress ? [`Registered Office Address: ${s.displayAddress}`] : []),
        ],
      },
      {
        heading: "2. How to Submit a Grievance",
        body: [
          "Submit a formal grievance online through /privacy-requests (category: Privacy Grievance) to receive a unique tracking reference ID (DPDP-REQ-...), or write directly to the grievance email above.",
        ],
      },
      {
        heading: "3. Review & Resolution Process",
        body: [
          "Each grievance goes through identity verification, administrative/owner review, documented response history, and formal closure notes. Applicable statutory timelines and escalation channels are governed by the DPDP Act, 2023 and Rules in force.",
        ],
      },
    ],
  };

  return {
    terms,
    "privacy-policy": privacyPolicy,
    "cookie-policy": cookiePolicy,
    "data-deletion": dataDeletion,
    "grievance-redressal": grievanceRedressal,
  };
}

export async function loadAdminLegalSettings(db: any): Promise<LegalSettingsData> {
  let settings: LegalSettingsData = { ...DEFAULT_LEGAL_SETTINGS };
  try {
    if (db) {
      const [globalSnap, officerSnap] = await Promise.all([
        db.collection("legal_settings").doc("global").get().catch(() => null),
        db.collection("legal_settings").doc("private_officer").get().catch(() => null),
      ]);
      if (globalSnap?.exists) {
        settings = { ...settings, ...(globalSnap.data() || {}) };
      }
      if (officerSnap?.exists) {
        settings = { ...settings, ...(officerSnap.data() || {}) };
      }
    }
  } catch {
    // Non-blocking fallback
  }
  return settings;
}

export async function loadPublishedLegalState(db: any): Promise<{
  settings: LegalSettingsData;
  documents: Record<LegalDocumentKey, LegalDocumentData>;
}> {
  let settings: LegalSettingsData = { ...DEFAULT_LEGAL_SETTINGS };
  try {
    if (db) {
      const snap = await db.collection("legal_settings").doc("global").get();
      if (snap?.exists) {
        settings = { ...settings, ...(snap.data() || {}) };
      }
    }
  } catch {
    // Non-blocking fallback
  }

  // Strictly redact internal/personal grievance officer fields before public rendering
  const publicSettings = redactPrivateLegalSettings(settings);
  const defaults = getDefaultLegalDocuments(publicSettings);
  const keys: LegalDocumentKey[] = [
    "terms",
    "privacy-policy",
    "cookie-policy",
    "data-deletion",
    "grievance-redressal",
  ];

  try {
    if (db) {
      const docsSnap = await db.collection("legal_documents").get();
      for (const d of docsSnap.docs || []) {
        const data = d.data() || {};
        const key = d.id as LegalDocumentKey;
        if (keys.includes(key) && data.published && typeof data.published === "object") {
          defaults[key] = {
            ...defaults[key],
            ...data.published,
            key,
            status: "PUBLISHED",
          };
        } else if (keys.includes(key) && data.status === "PUBLISHED" && Array.isArray(data.sections)) {
          defaults[key] = {
            ...defaults[key],
            ...data,
            key,
          };
        }
      }
    }
  } catch {
    // Non-blocking fallback
  }

  return { settings: publicSettings, documents: defaults };
}
