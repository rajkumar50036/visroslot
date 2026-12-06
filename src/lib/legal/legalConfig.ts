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
          "By creating an account, booking an appointment, or activating a business workspace, you agree to these Terms under applicable Indian law (including the Information Technology Act, 2000 and the Digital Personal Data Protection Act, 2023).",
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
          "Confirmed bookings generate a booking reference and private management link. Customers may cancel or reschedule according to the notice window configured by the business (default: 2 hours before appointment start time; customizable per business in Settings).",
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
          "VISRO SLOT offers two plans with all limits displayed prior to checkout:",
        ],
        bullets: [
          "Starter (Professional) — Rs. 499/month or Rs. 4,990/year: up to 3 staff members, 300 successful bookings per billing month, dedicated booking link & QR code, calendar conflict protection, and customer CRM.",
          "Premium (Business Suite) — Rs. 999/month or Rs. 9,990/year: up to 10 staff members with independent schedules, unlimited monthly bookings, all Starter features, revenue & service analytics, and priority support.",
        ],
      },
      {
        heading: "10. Seven-Day Trial Eligibility & Day-8 Billing Schedule",
        body: [
          "Eligible new business customers receive a 7-day trial (up to 10 real trial appointments) starting upon AutoPay mandate authorization. You may cancel anytime before Day 8 to prevent the first recurring debit. Existing or prior-trial customers are detected server-side and proceed directly to paid billing without duplicate trial periods.",
        ],
      },
      {
        heading: "11. One-Time Rs. 2 Verification Charge & Automatic Refund Timeline",
        body: [
          "Prior to authorizing a 7-day trial AutoPay mandate for eligible new accounts, Razorpay processes a one-time Rs. 2 token charge to verify your UPI/payment instrument and initiates a full automatic Rs. 2 refund immediately. Depending on your bank and UPI app, credit settlement typically completes within 5–7 business days. The Rs. 2 verification transaction is NOT subscription revenue; once a paid billing cycle begins on Day 8 (or direct checkout), subscription charges are non-refundable except for verified duplicate payments or gateway errors refunded within 5–7 business days (see /cancellation-policy).",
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
          "To the maximum extent permitted under applicable Indian law, VISRO SLOT is not liable for offline service quality disputes between customers and independent businesses or for indirect or consequential losses. VISRO SLOT's aggregate direct contractual liability for platform service claims is capped at the total subscription fees actually paid by you during the 3 months preceding the claim, except for liabilities that cannot lawfully be excluded or limited under applicable Indian statutes (including statutory DPDP data protection duties).",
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
          "These Terms are governed by the laws of India. Before formal proceedings, parties agree to seek good-faith resolution via our Official Support & Grievance Channel (privacy@visroslot.com), after which courts of competent jurisdiction in India have jurisdiction over formal disputes.",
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
        heading: "D. Data Retention Schedule & Non-Deletion on Subscription Expiry",
        body: [
          "Business profiles, customer CRM profiles, internal notes, and appointment histories remain preserved when a subscription expires, AutoPay is revoked, or a booking link is paused.",
          "Upon verified Data Erasure request via /privacy-requests, personal identifiers are deleted or irreversibly anonymized within the review window, subject to strict statutory retention:",
        ],
        bullets: [
          "Active Owner, Staff & Customer Account Data: Retained while your workspace or customer record remains active; erased or anonymized upon verified deletion request.",
          "Payment Invoices, GST/Tax Ledgers & Razorpay References: Retained for up to 8 years in restricted archival records under Indian Income Tax and GST statutory mandates (DPDP Act Section 8(7)).",
          "Security, Rate-Limit, Breach & Consent Audit Logs: Retained for at least 1 year (or longer where required under CERT-In directions and DPDP Rules).",
          "Optional First-Party Analytics Identifiers (visroslot_vid): Cleared immediately when optional analytics is rejected or turned off in Cookie Settings.",
        ],
      },
      {
        heading: "E. Role Split (Data Fiduciary vs. Data Processor) & DPDP Rights",
        body: [
          "Role Classification under the DPDP Act, 2023: For account registration, platform authentication, subscription billing, and support records of business owners and direct users, VISRO SLOT acts as the Data Fiduciary. When a customer books with an independent salon, clinic, or studio via its booking page, that independent Business acts as the Data Fiduciary for client appointment/CRM records and VISRO SLOT processes such data strictly as a Data Processor on the business's behalf.",
          "Data Location & Infrastructure Transfers: Data is hosted on managed cloud infrastructure (Google Cloud / Firebase and Cloudflare global edge workers/KV) under encrypted transport and access controls.",
          "Data Principals may exercise rights via /privacy-requests: (1) Right to Access personal data summaries, (2) Right to Correction, Completion & Updating, (3) Right to Erasure (where eligible), (4) Right of Nomination (to nominate another individual to exercise DPDP rights in the event of death or incapacity), and (5) Grievance Redressal.",
          `Official Privacy & Grievance Channel: ${s.displayGrievanceOfficer} (${s.grievanceOfficerEmail}) | Online Portal: /privacy-requests.`,
        ],
      },
      {
        heading: "F. Technical & Organizational Security Safeguards",
        body: [
          "In alignment with DPDP Section 8(5), VISRO SLOT implements reasonable security safeguards including TLS/HTTPS encryption in transit, cloud-managed storage encryption at rest, Firebase Authentication with HttpOnly HMAC-SHA256 signed session cookies, strict per-business tenant query isolation, server-side cryptographic payment/webhook signature verification, distributed rate limiting with salted IP hashing, and zero storage of raw debit/credit card numbers or UPI PINs.",
        ],
      },
      {
        heading: "G. Personal Data Breach Notification",
        body: [
          "In the event of a confirmed personal data breach affecting account or customer data, VISRO SLOT investigates immediately, takes containment actions, and notifies affected Data Principals and the Data Protection Board of India in accordance with Section 8(6) of the DPDP Act, 2023 and applicable DPDP Rules (including preliminary notice and detailed reporting within 72 hours where required).",
        ],
      },
      {
        heading: "H. Children's Personal Data",
        body: [
          "VISRO SLOT accounts and business workspaces are intended strictly for individuals aged 18 years and older. VISRO SLOT does not knowingly permit independent account registration by children under 18 without verifiable parent or lawful guardian consent, and prohibits behavioral tracking or targeted advertising for all users.",
        ],
      },
    ],
  };

  const cookiePolicy: LegalDocumentData = {
    key: "cookie-policy",
    title: "Cookie & Local Storage Policy",
    subtitle: "Clear explanation of strictly essential session cookies, local storage, retention, and optional first-party analytics",
    version: ver,
    effectiveDate: eff,
    lastUpdatedDate: upd,
    status: "PUBLISHED",
    requiresReacceptance: false,
    sections: [
      {
        heading: "1. What Technologies VISRO SLOT Uses",
        body: [
          "VISRO SLOT does NOT load third-party ad networks, social tracking pixels, or marketing retargeting cookies. Only strictly essential session/storage items and optional first-party telemetry exist on the platform:",
        ],
      },
      {
        heading: "2. Category A — Essential Cookies & Local Storage (Always Active)",
        body: [
          "Required for secure authentication sessions, CSRF/replay protection, UI preferences, and storing your consent selection:",
        ],
        bullets: [
          "HttpOnly Security Cookies (visroslot_user_sig, visroslot_admin_sig, slotora_user_sig) — Signed HMAC-SHA256 server session authentication. Retention: up to 7 days (or cleared immediately on Sign Out / Revoke All Devices).",
          "Essential Client Cookies (visroslot_session, slotora_session) — Lightweight navigation indicator for logged-in routing. Retention: up to 7 days / cleared on Sign Out.",
          "Consent Cookie & Local Storage (visroslot_cookie_consent cookie & visroslot_cookie_consent_v1 in browser localStorage) — Remembers your Accept All / Reject / Customize preference so the prompt does not reappear repeatedly. Retention: 365 days.",
          "UI Theme Local Storage (visroslot_theme) — Remembers Light or Dark theme preference locally in your browser. Retention: persistent until cleared.",
        ],
      },
      {
        heading: "3. Category B — First-Party Analytics (Optional — Disabled Until Consented)",
        body: [
          "Used solely for anonymous first-party page counts and feature health on public pages (visroslot_vid stored in browser localStorage and sent to /api/analytics/collect). Remains disabled until you click Accept All or enable First-Party Analytics in Customize Preferences. Retention: 30 days sliding window / deleted immediately when disabled.",
        ],
      },
      {
        heading: "4. Managing Your Preferences Anytime",
        body: [
          "You can update your analytics preference at any time by clicking 'Cookie Settings' in the site footer.",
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
        heading: "1. How to Request Deletion & Verification",
        body: [
          "Submit an Erase Data request directly in the Privacy Rights Request Center (/privacy-requests) or email privacy@visroslot.com. Before executing data deletion, VISROSLOT verifies your identity via an active signed-in session or a 6-digit email OTP sent to your registered email address.",
          "All verified deletion requests are acknowledged with a unique tracking ID within 24 hours and executed within 15 days.",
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
        heading: "3. Acknowledgment Timeline, Resolution & Data Protection Board Escalation",
        body: [
          "Official Privacy & Grievance queries submitted via /privacy-requests or privacy@visroslot.com are acknowledged with a unique tracking ID within 24 hours and resolved within 15 days (or earlier where mandated by DPDP Rules in force).",
          "Each grievance undergoes identity verification, operator review, documented response history, and closure notes. If a grievance remains unresolved after exhausting VISRO SLOT's official redressal channel, a Data Principal may escalate the complaint to the Data Protection Board of India in accordance with the Digital Personal Data Protection Act, 2023.",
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
