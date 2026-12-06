import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { loadPublishedLegalState } from "@/lib/legal/legalConfig";
import { recordConsentEvent, stripDangerousMarkup } from "@/lib/privacy/dpdpEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const user = await resolveAuthenticatedUser(req, db);
    const legalState = await loadPublishedLegalState(db);

    let acceptances: any[] = [];
    if (user) {
      const snap = await db
        .collection("legal_acceptances")
        .where("user_id", "==", user.uid)
        .get()
        .catch(() => ({ docs: [] }));
      acceptances = (snap.docs || [])
        .map((d: any) => ({ id: d.id, ...d.data() }))
        .sort((a: any, b: any) =>
          String(b.accepted_at || "").localeCompare(String(a.accepted_at || ""))
        );
    }

    return NextResponse.json({
      success: true,
      policyVersion: legalState.settings.policyVersion,
      effectiveDate: legalState.settings.effectiveDate,
      acceptances,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load legal acceptances" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const user = await resolveAuthenticatedUser(req, db);
    if (!user) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    }

    const legalState = await loadPublishedLegalState(db);
    const nowIso = new Date().toISOString();
    const docsAccepted = Array.isArray(body.documents)
      ? body.documents.map((d: any) => stripDangerousMarkup(d, 50)).filter(Boolean)
      : ["terms", "privacy-policy"];

    const method = stripDangerousMarkup(body.method || "EXPLICIT_CHECKBOX", 50);
    const source = stripDangerousMarkup(body.source || "WEB_AUTH", 60);
    const businessId = typeof body.businessId === "string" ? body.businessId.trim() : null;

    const createdIds: string[] = [];
    for (const docKey of docsAccepted) {
      const docInfo = (legalState.documents as any)[docKey];
      const version = String(body.version || docInfo?.version || legalState.settings.policyVersion || "v2.0");
      const effectiveDate = String(docInfo?.effectiveDate || legalState.settings.effectiveDate || "2026-12-06");
      const accRef = db.collection("legal_acceptances").doc();
      await accRef.set({
        id: accRef.id,
        user_id: user.uid,
        user_email: user.email || null,
        business_id: businessId,
        document_name: docKey,
        version,
        effective_date: effectiveDate,
        accepted_at: nowIso,
        method,
        source,
      });
      createdIds.push(accRef.id);
    }

    if (body.essentialConsent === true) {
      await recordConsentEvent({
        db,
        userId: user.uid,
        email: user.email,
        businessId,
        purpose: "ESSENTIAL_ACCOUNT_BILLING",
        granted: true,
        consentText: "Account authentication and workspace setup processing",
        source,
        policyVersion: legalState.settings.policyVersion,
        consentMethod: method,
      }).catch(() => {});
    }

    if (typeof body.marketingConsent === "boolean") {
      await recordConsentEvent({
        db,
        userId: user.uid,
        email: user.email,
        businessId,
        purpose: "OPTIONAL_MARKETING",
        granted: body.marketingConsent === true,
        consentText: "Optional product updates and feature announcements",
        source,
        policyVersion: legalState.settings.policyVersion,
        consentMethod: method,
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      acceptanceIds: createdIds,
      acceptedAt: nowIso,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to record acceptance" }, { status: 500 });
  }
}
