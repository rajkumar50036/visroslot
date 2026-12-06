import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { verifySuperAdminSession, logAdminAudit, SUPER_ADMIN_EMAIL } from "@/lib/auth/superAdmin";
import {
  containsUnfinishedPlaceholder,
  DEFAULT_LEGAL_SETTINGS,
  getDefaultLegalDocuments,
  isEntityRegistered,
  LegalDocumentData,
  LegalDocumentKey,
  loadAdminLegalSettings,
  loadPublishedLegalState,
  validateLegalDetailsForPublish,
} from "@/lib/legal/legalConfig";
import { stripDangerousMarkup } from "@/lib/privacy/dpdpEngine";

export const dynamic = "force-dynamic";

const DOC_KEYS: LegalDocumentKey[] = [
  "terms",
  "privacy-policy",
  "cookie-policy",
  "data-deletion",
  "grievance-redressal",
];

export async function GET(req: NextRequest) {
  const auth = await verifySuperAdminSession(req);
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: "Unauthorized: Super Admin access required." }, { status: 403 });
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const [{ documents }, adminSettings, docsSnap, versionsSnap, reqSnap, incSnap, accSnap, retSnap, cookieSnap] =
    await Promise.all([
      loadPublishedLegalState(db),
      loadAdminLegalSettings(db),
      db.collection("legal_documents").get().catch(() => ({ docs: [] })),
      db.collection("legal_document_versions").get().catch(() => ({ docs: [] })),
      db.collection("privacy_requests").get().catch(() => ({ docs: [] })),
      db.collection("security_incidents").get().catch(() => ({ docs: [] })),
      db.collection("legal_acceptances").get().catch(() => ({ docs: [] })),
      db.collection("retention_configs").doc("global").get().catch(() => null),
      db.collection("cookie_consent_records").get().catch(() => ({ docs: [] })),
    ]);
  const settings = adminSettings;

  // Attach any stored drafts
  const drafts: Partial<Record<LegalDocumentKey, LegalDocumentData>> = {};
  for (const d of docsSnap.docs || []) {
    const k = d.id as LegalDocumentKey;
    const data = d.data() || {};
    if (DOC_KEYS.includes(k) && data.draft) {
      drafts[k] = data.draft;
    }
  }

  const versions = (versionsSnap.docs || [])
    .map((d: any) => ({ id: d.id, ...d.data() }))
    .sort((a: any, b: any) => String(b.published_at || "").localeCompare(String(a.published_at || "")));

  const privacyRequests = (reqSnap.docs || [])
    .map((d: any) => ({ id: d.id, ...d.data() }))
    .sort((a: any, b: any) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

  const slaDays = Number(settings.privacyRequestSlaDays);
  const nowMs = Date.now();
  const isCompletedStatus = (st: string) =>
    ["COMPLETED", "COMPLETED_STATUTORY_TAX_RETAINED", "REJECTED", "APPROVED"].includes(st);

  const requestMetrics = {
    total: privacyRequests.length,
    pending: privacyRequests.filter((r: any) =>
      ["SUBMITTED", "VERIFICATION_REQUIRED", "ADDITIONAL_INFO_REQUIRED"].includes(
        String(r.status || "").toUpperCase()
      )
    ).length,
    underReview: privacyRequests.filter((r: any) =>
      ["UNDER_REVIEW", "IN_REVIEW_GRIEVANCE_OFFICER"].includes(
        String(r.status || "").toUpperCase()
      )
    ).length,
    completed: privacyRequests.filter((r: any) =>
      isCompletedStatus(String(r.status || "").toUpperCase())
    ).length,
    overdue:
      Number.isFinite(slaDays) && slaDays > 0
        ? privacyRequests.filter((r: any) => {
            if (isCompletedStatus(String(r.status || "").toUpperCase())) return false;
            const createdMs = Date.parse(String(r.created_at || ""));
            return Number.isFinite(createdMs) && nowMs - createdMs > slaDays * 86400_000;
          }).length
        : 0,
    grievances: privacyRequests.filter(
      (r: any) => String(r.requestType || "") === "PRIVACY_GRIEVANCE"
    ).length,
    deletions: privacyRequests.filter(
      (r: any) => String(r.requestType || "") === "ERASE_DATA"
    ).length,
  };

  const incidents = (incSnap.docs || [])
    .map((d: any) => ({ id: d.id, ...d.data() }))
    .sort((a: any, b: any) => String(b.detected_at || "").localeCompare(String(a.detected_at || "")));

  const acceptances = (accSnap.docs || [])
    .map((d: any) => ({ id: d.id, ...d.data() }))
    .sort((a: any, b: any) => String(b.accepted_at || "").localeCompare(String(a.accepted_at || "")))
    .slice(0, 50);

  const cookieConsentRecords = (cookieSnap.docs || [])
    .map((d: any) => ({ id: d.id, ...d.data() }))
    .sort((a: any, b: any) => String(b.recorded_at || "").localeCompare(String(a.recorded_at || "")))
    .slice(0, 100);

  const cookieMetrics = {
    total: (cookieSnap.docs || []).length,
    acceptAll: (cookieSnap.docs || []).filter(
      (d: any) => String(d.data()?.choice || "").toUpperCase() === "ACCEPT_ALL"
    ).length,
    rejectOptional: (cookieSnap.docs || []).filter(
      (d: any) => String(d.data()?.choice || "").toUpperCase() === "REJECT_OPTIONAL"
    ).length,
  };

  const retentionConfig = retSnap?.exists
    ? retSnap.data()
    : {
        analytics_retention_days: 90,
        checkout_retention_days: 30,
        appointment_pii_retention_days: 365,
        statutory_log_retention_days: 365,
        financial_tax_retention_years: 7,
      };

  return NextResponse.json({
    success: true,
    settings,
    documents,
    drafts,
    versions,
    privacyRequests,
    requestMetrics,
    incidents,
    acceptances,
    cookieConsentRecords,
    cookieMetrics,
    retentionConfig,
  });
}

export async function POST(req: NextRequest) {
  const auth = await verifySuperAdminSession(req);
  if (!auth.isAuthorized || !auth.uid) {
    return NextResponse.json({ error: "Unauthorized: Super Admin access required." }, { status: 403 });
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    }

    const action = String(body.action || "").trim();
    const nowIso = new Date().toISOString();

    if (action === "save_legal_settings") {
      const incoming = body.settings || {};
      const registeredFlag =
        typeof incoming.isRegisteredEntity === "boolean"
          ? incoming.isRegisteredEntity
          : isEntityRegistered(incoming);

      const publicSettings = {
        ...DEFAULT_LEGAL_SETTINGS,
        brandName: stripDangerousMarkup(incoming.brandName || "VISRO SLOT", 120),
        isRegisteredEntity: registeredFlag,
        registrationType: registeredFlag
          ? stripDangerousMarkup(incoming.registrationType || "Registered Legal Entity", 100)
          : "Unregistered SaaS Business",
        registrationNumber: registeredFlag
          ? stripDangerousMarkup(incoming.registrationNumber || "", 100)
          : "",
        entityName: registeredFlag
          ? stripDangerousMarkup(incoming.entityName || "", 200)
          : "",
        registeredAddress: registeredFlag
          ? stripDangerousMarkup(incoming.registeredAddress || "", 400)
          : "",
        supportEmail: stripDangerousMarkup(incoming.supportEmail || "", 150).toLowerCase(),
        privacyEmail: stripDangerousMarkup(incoming.privacyEmail || "", 150).toLowerCase(),
        officialGrievanceChannel: stripDangerousMarkup(
          incoming.officialGrievanceChannel || "VISRO SLOT Privacy & Grievance Desk",
          160
        ),
        grievanceOfficerName: "",
        grievanceOfficerPersonalPhone: "",
        grievanceOfficerPersonalEmail: "",
        grievanceOfficerEmail: stripDangerousMarkup(
          incoming.grievanceOfficerEmail || "",
          150
        ).toLowerCase(),
        contactPhone: "",
        websiteUrl: stripDangerousMarkup(incoming.websiteUrl || "", 200),
        effectiveDate: stripDangerousMarkup(incoming.effectiveDate || "", 40),
        lastUpdatedDate: stripDangerousMarkup(incoming.lastUpdatedDate || nowIso.slice(0, 10), 40),
        policyVersion: stripDangerousMarkup(incoming.policyVersion || "v2.0", 30),
        privacyRequestSlaDays:
          incoming.privacyRequestSlaDays === null || incoming.privacyRequestSlaDays === ""
            ? null
            : Math.max(1, Number(incoming.privacyRequestSlaDays) || 0),
        breachNotificationWindowHours:
          incoming.breachNotificationWindowHours === null ||
          incoming.breachNotificationWindowHours === ""
            ? null
            : Math.max(1, Number(incoming.breachNotificationWindowHours) || 0),
        updatedAt: nowIso,
        updatedBy: auth.email || SUPER_ADMIN_EMAIL,
      };

      const privateOfficerSettings = {
        grievanceOfficerName: stripDangerousMarkup(incoming.grievanceOfficerName || "", 150),
        grievanceOfficerPersonalPhone: stripDangerousMarkup(
          incoming.grievanceOfficerPersonalPhone || "",
          60
        ),
        grievanceOfficerPersonalEmail: stripDangerousMarkup(
          incoming.grievanceOfficerPersonalEmail || "",
          150
        ).toLowerCase(),
        updatedAt: nowIso,
        updatedBy: auth.email || SUPER_ADMIN_EMAIL,
      };

      const validation = validateLegalDetailsForPublish({
        ...publicSettings,
        ...privateOfficerSettings,
      });
      if (!validation.valid) {
        return NextResponse.json(
          {
            error: "VALIDATION_FAILED",
            message: validation.errors.join(" "),
            errors: validation.errors,
          },
          { status: 400 }
        );
      }

      await Promise.all([
        db.collection("legal_settings").doc("global").set(publicSettings, { merge: true }),
        db
          .collection("legal_settings")
          .doc("private_officer")
          .set(privateOfficerSettings, { merge: true }),
      ]);
      await logAdminAudit({
        admin_uid: auth.uid,
        admin_email: auth.email || SUPER_ADMIN_EMAIL,
        action: "LEGAL_SETTINGS_UPDATED",
        target_type: "system",
        target_record: "legal_settings/global",
        outcome: "SUCCESS",
        metadata: {
          policyVersion: publicSettings.policyVersion,
          isRegisteredEntity: registeredFlag,
        },
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        settings: { ...publicSettings, ...privateOfficerSettings },
      });
    }

    if (action === "save_document_draft") {
      const key = body.key as LegalDocumentKey;
      if (!DOC_KEYS.includes(key)) {
        return NextResponse.json({ error: "Invalid document key." }, { status: 400 });
      }
      const docData = body.document || {};
      const draftPayload = {
        key,
        title: stripDangerousMarkup(docData.title || key, 160),
        subtitle: stripDangerousMarkup(docData.subtitle || "", 300),
        version: stripDangerousMarkup(docData.version || "v2.0", 30),
        effectiveDate: stripDangerousMarkup(docData.effectiveDate || nowIso.slice(0, 10), 40),
        lastUpdatedDate: stripDangerousMarkup(docData.lastUpdatedDate || nowIso.slice(0, 10), 40),
        status: "DRAFT",
        requiresReacceptance: Boolean(docData.requiresReacceptance),
        sections: Array.isArray(docData.sections) ? docData.sections : [],
        updatedAt: nowIso,
        updatedBy: auth.email || SUPER_ADMIN_EMAIL,
      };

      await db
        .collection("legal_documents")
        .doc(key)
        .set({ draft: draftPayload, updated_at: nowIso }, { merge: true });

      return NextResponse.json({ success: true, draft: draftPayload });
    }

    if (action === "publish_document") {
      const key = body.key as LegalDocumentKey;
      if (!DOC_KEYS.includes(key)) {
        return NextResponse.json({ error: "Invalid document key." }, { status: 400 });
      }

      // Mandatory check: legal entity details must be complete without placeholders BEFORE publishing
      const currentState = await loadPublishedLegalState(db);
      const settingsCheck = validateLegalDetailsForPublish(currentState.settings);
      if (!settingsCheck.valid) {
        return NextResponse.json(
          {
            error: "INCOMPLETE_LEGAL_DETAILS",
            message: `Cannot publish until mandatory legal details are configured: ${settingsCheck.errors.join(" ")}`,
            errors: settingsCheck.errors,
          },
          { status: 400 }
        );
      }

      const incomingDoc = body.document || currentState.documents[key];
      const sections = Array.isArray(incomingDoc.sections)
        ? incomingDoc.sections
        : getDefaultLegalDocuments(currentState.settings)[key].sections;

      // Reject unfinished placeholders inside title, subtitle, or sections
      const serialized = JSON.stringify({
        title: incomingDoc.title,
        subtitle: incomingDoc.subtitle,
        sections,
      });
      if (containsUnfinishedPlaceholder(serialized)) {
        return NextResponse.json(
          {
            error: "PLACEHOLDER_DETECTED",
            message: "Document still contains unfinished placeholders (e.g. TODO/TBD/[INSERT). Replace them before publishing.",
          },
          { status: 400 }
        );
      }

      // Archive previous published document version
      const docRef = db.collection("legal_documents").doc(key);
      const existingSnap = await docRef.get();
      const prevPublished = existingSnap.exists
        ? existingSnap.data()?.published || currentState.documents[key]
        : currentState.documents[key];

      if (prevPublished) {
        const archiveId = `ver_${key}_${Date.now()}`;
        await db.collection("legal_document_versions").doc(archiveId).set({
          id: archiveId,
          document_key: key,
          version: prevPublished.version || "v1.0",
          effective_date: prevPublished.effectiveDate || "",
          published_at: prevPublished.updatedAt || nowIso,
          published_by: prevPublished.updatedBy || SUPER_ADMIN_EMAIL,
          snapshot: prevPublished,
        });
      }

      const nextPublished: LegalDocumentData = {
        key,
        title: stripDangerousMarkup(incomingDoc.title || currentState.documents[key].title, 160),
        subtitle: stripDangerousMarkup(incomingDoc.subtitle || "", 300),
        version: stripDangerousMarkup(incomingDoc.version || "v2.1", 30),
        effectiveDate: stripDangerousMarkup(
          incomingDoc.effectiveDate || nowIso.slice(0, 10),
          40
        ),
        lastUpdatedDate: nowIso.slice(0, 10),
        status: "PUBLISHED",
        requiresReacceptance: Boolean(incomingDoc.requiresReacceptance),
        sections,
        updatedAt: nowIso,
        updatedBy: auth.email || SUPER_ADMIN_EMAIL,
      };

      await docRef.set(
        {
          published: nextPublished,
          draft: null,
          updated_at: nowIso,
        },
        { merge: true }
      );

      await logAdminAudit({
        admin_uid: auth.uid,
        admin_email: auth.email || SUPER_ADMIN_EMAIL,
        action: "LEGAL_DOCUMENT_PUBLISHED",
        target_type: "system",
        target_record: key,
        outcome: "SUCCESS",
        metadata: { version: nextPublished.version, effectiveDate: nextPublished.effectiveDate },
      }).catch(() => {});

      return NextResponse.json({ success: true, published: nextPublished });
    }

    if (action === "update_privacy_request") {
      const requestId = String(body.requestId || "").trim();
      const status = String(body.status || "").toUpperCase().trim();
      const resolutionNotes = stripDangerousMarkup(body.resolutionNotes || "", 1000);
      const validStatuses = [
        "SUBMITTED",
        "VERIFICATION_REQUIRED",
        "UNDER_REVIEW",
        "ADDITIONAL_INFO_REQUIRED",
        "APPROVED",
        "REJECTED",
        "COMPLETED",
      ];
      if (!requestId || !validStatuses.includes(status)) {
        return NextResponse.json({ error: "Invalid requestId or status." }, { status: 400 });
      }

      const reqRef = db.collection("privacy_requests").doc(requestId);
      const reqSnap = await reqRef.get();
      if (!reqSnap.exists) {
        return NextResponse.json({ error: "Privacy request not found." }, { status: 404 });
      }

      const prev = reqSnap.data() || {};
      const prevHistory = Array.isArray(prev.response_history) ? prev.response_history : [];
      const nextHistory = [
        ...prevHistory,
        {
          timestamp: nowIso,
          actor: auth.email || SUPER_ADMIN_EMAIL,
          status,
          note: resolutionNotes || `Status updated to ${status}`,
        },
      ];

      const isFinal = ["COMPLETED", "APPROVED", "REJECTED"].includes(status);
      await reqRef.update({
        status,
        resolution_notes: resolutionNotes || prev.resolution_notes || null,
        response_history: nextHistory,
        completed_at: isFinal ? nowIso : prev.completed_at || null,
        updated_at: nowIso,
      });

      await logAdminAudit({
        admin_uid: auth.uid,
        admin_email: auth.email || SUPER_ADMIN_EMAIL,
        action: "PRIVACY_REQUEST_UPDATED",
        target_type: "system",
        target_record: requestId,
        outcome: "SUCCESS",
        metadata: { status },
      }).catch(() => {});

      return NextResponse.json({ success: true, requestId, status });
    }

    if (action === "save_retention_config") {
      const cfg = {
        analytics_retention_days: Math.max(1, Number(body.analytics_retention_days) || 90),
        checkout_retention_days: Math.max(1, Number(body.checkout_retention_days) || 30),
        appointment_pii_retention_days: Math.max(
          30,
          Number(body.appointment_pii_retention_days) || 365
        ),
        statutory_log_retention_days: Math.max(
          365,
          Number(body.statutory_log_retention_days) || 365
        ),
        financial_tax_retention_years: Math.max(
          7,
          Number(body.financial_tax_retention_years) || 7
        ),
        updated_at: nowIso,
        updated_by: auth.email || SUPER_ADMIN_EMAIL,
      };
      await db.collection("retention_configs").doc("global").set(cfg, { merge: true });
      return NextResponse.json({ success: true, retentionConfig: cfg });
    }

    return NextResponse.json({ error: "Unsupported legal admin action." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Admin legal action failed" }, { status: 500 });
  }
}
