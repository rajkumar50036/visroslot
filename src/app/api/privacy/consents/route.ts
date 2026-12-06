import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import {
  ConsentPurpose,
  recordConsentEvent,
  withdrawConsentByPrincipal,
} from "@/lib/privacy/dpdpEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const user = await resolveAuthenticatedUser(req, db);
    if (!user) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    const [byUidSnap, byEmailSnap, histSnap] = await Promise.all([
      db.collection("consent_records").where("user_id", "==", user.uid).get(),
      user.email
        ? db.collection("consent_records").where("principal_email", "==", user.email).get()
        : Promise.resolve({ docs: [] }),
      user.email
        ? db.collection("consent_history").where("principal_email", "==", user.email).get()
        : db.collection("consent_history").where("user_id", "==", user.uid).get(),
    ]);

    const seen = new Set<string>();
    const records: any[] = [];
    for (const d of [...byUidSnap.docs, ...byEmailSnap.docs]) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      records.push({ id: d.id, ...d.data() });
    }
    records.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

    const history = (histSnap.docs || [])
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .sort((a: any, b: any) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

    return NextResponse.json({
      success: true,
      consents: records,
      history,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load consents" }, { status: 500 });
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

    const action = String(body.action || "withdraw").toLowerCase();
    const purpose = (body.purpose || "OPTIONAL_MARKETING") as ConsentPurpose;

    if (action === "withdraw") {
      const result = await withdrawConsentByPrincipal({
        db,
        userId: user.uid,
        email: user.email || body.email || null,
        phone: user.userData?.phone || null,
        businessId: body.businessId || null,
        purpose: body.purpose === "ALL_OPTIONAL" ? "ALL_OPTIONAL" : purpose,
      });
      return NextResponse.json({
        success: true,
        action: "WITHDRAWN",
        ...result,
      });
    }

    if (action === "grant") {
      const id = await recordConsentEvent({
        db,
        userId: user.uid,
        email: user.email || null,
        phone: user.userData?.phone || null,
        businessId: body.businessId || null,
        purpose,
        granted: true,
        consentText: String(body.consentText || `Explicit consent granted for ${purpose}`),
        source: String(body.source || "PRIVACY_PORTAL"),
        policyVersion: String(body.policyVersion || "v2.0"),
        consentMethod: "EXPLICIT_CHECKBOX",
      });
      return NextResponse.json({
        success: true,
        action: "GRANTED",
        consentId: id,
      });
    }

    return NextResponse.json({ error: "UNSUPPORTED_ACTION" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Consent update failed" }, { status: 500 });
  }
}
