import { NextResponse } from "next/server";
import { verifySuperAdminSession, logAdminAudit, SUPER_ADMIN_EMAIL } from "@/lib/auth/superAdmin";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import {
  recordSecurityIncident,
  runRetentionSweep,
  stripDangerousMarkup,
} from "@/lib/privacy/dpdpEngine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await verifySuperAdminSession(request);
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: "Unauthorized: Super Admin access required." }, { status: 403 });
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const [incidentsSnap, privacyAuditSnap, privacyReqSnap] = await Promise.all([
    db.collection("security_incidents").get(),
    db.collection("privacy_audit_logs").get(),
    db.collection("privacy_requests").get(),
  ]);

  return NextResponse.json({
    success: true,
    incidents: incidentsSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })),
    privacyAuditLogsCount: privacyAuditSnap.docs.length,
    privacyRequests: privacyReqSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })),
  });
}

export async function POST(request: Request) {
  const auth = await verifySuperAdminSession(request);
  if (!auth.isAuthorized || !auth.uid) {
    return NextResponse.json({ error: "Unauthorized: Super Admin access required." }, { status: 403 });
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const body = await request.json();
    const { action } = body;

    if (action === "RUN_RETENTION_SWEEP") {
      const result = await runRetentionSweep(db);
      await logAdminAudit({
        admin_uid: auth.uid,
        admin_email: auth.email || SUPER_ADMIN_EMAIL,
        action: "DPDP_RETENTION_SWEEP",
        target_type: "system",
        outcome: "SUCCESS",
        metadata: result,
      });
      return NextResponse.json({ success: true, action, result });
    }

    if (action === "CREATE_INCIDENT") {
      const incident = await recordSecurityIncident({
        db,
        incidentType: String(body.incidentType || "MANUAL_SECURITY_REPORT"),
        severity: ["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(body.severity)
          ? body.severity
          : "MEDIUM",
        summary: String(body.summary || "Security event logged by administrator."),
        affectedPrincipalEmails: Array.isArray(body.affectedEmails) ? body.affectedEmails : [],
        evidence: {
          ...(body.evidence || {}),
          affected_systems: stripDangerousMarkup(body.affectedSystems || "", 300),
          data_categories: stripDangerousMarkup(body.dataCategories || "", 300),
          containment_actions: stripDangerousMarkup(body.containmentActions || "", 500),
          configured_deadline_hours: Number(body.reportingDeadlineHours) || null,
        },
      });
      return NextResponse.json({ success: true, incident });
    }

    if (action === "UPDATE_INCIDENT") {
      const { incidentId, status, remediationNotes, containmentActions, regulatorNotified, principalsNotified } = body;
      if (!incidentId) {
        return NextResponse.json({ error: "incidentId required" }, { status: 400 });
      }
      const ref = db.collection("security_incidents").doc(incidentId);
      const snap = await ref.get();
      if (!snap.exists) {
        return NextResponse.json({ error: "Incident not found" }, { status: 404 });
      }
      const nowIso = new Date().toISOString();
      await ref.update({
        ...(status ? { status: stripDangerousMarkup(status, 60) } : {}),
        ...(remediationNotes ? { remediation_notes: stripDangerousMarkup(remediationNotes, 1000) } : {}),
        ...(containmentActions ? { containment_actions: stripDangerousMarkup(containmentActions, 1000) } : {}),
        ...(typeof regulatorNotified === "boolean"
          ? { regulator_notified: regulatorNotified, regulator_notified_at: regulatorNotified ? nowIso : null }
          : {}),
        ...(typeof principalsNotified === "boolean"
          ? { principals_notified: principalsNotified, principals_notified_at: principalsNotified ? nowIso : null }
          : {}),
        updated_at: nowIso,
      });
      return NextResponse.json({ success: true, incidentId });
    }

    if (action === "CREATE_BACKUP_MANIFEST") {
      const [bus, svc, staff, subs, consents, incidents] = await Promise.all([
        db.collection("businesses").get(),
        db.collection("services").get(),
        db.collection("staff").get(),
        db.collection("subscriptions").get(),
        db.collection("consent_records").get(),
        db.collection("security_incidents").get(),
      ]);

      const manifest = {
        generated_at: new Date().toISOString(),
        collections: {
          businesses: bus.docs.map((d: any) => ({ id: d.id, ...d.data() })),
          services: svc.docs.map((d: any) => ({ id: d.id, ...d.data() })),
          staff: staff.docs.map((d: any) => ({ id: d.id, ...d.data() })),
          subscriptions: subs.docs.map((d: any) => ({ id: d.id, ...d.data() })),
          consent_records: consents.docs.map((d: any) => ({ id: d.id, ...d.data() })),
          security_incidents: incidents.docs.map((d: any) => ({ id: d.id, ...d.data() })),
        },
      };

      await logAdminAudit({
        admin_uid: auth.uid,
        admin_email: auth.email || SUPER_ADMIN_EMAIL,
        action: "BACKUP_MANIFEST_GENERATED",
        target_type: "system",
        outcome: "SUCCESS",
        metadata: {
          businesses: bus.docs.length,
          subscriptions: subs.docs.length,
          consents: consents.docs.length,
        },
      });

      return NextResponse.json({ success: true, manifest });
    }

    return NextResponse.json({ error: "Unsupported security action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
