import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { recordConsentEvent, stripDangerousMarkup } from "@/lib/privacy/dpdpEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const user = await resolveAuthenticatedUser(req, db);
    const { searchParams } = new URL(req.url);
    const visitorId = stripDangerousMarkup(searchParams.get("visitorId") || "", 80);

    const lookupId = user ? `user_${user.uid}` : visitorId ? `vid_${visitorId}` : "";
    if (!lookupId) {
      return NextResponse.json({ success: true, preference: null });
    }

    const snap = await db.collection("cookie_preferences").doc(lookupId).get();
    return NextResponse.json({
      success: true,
      preference: snap.exists ? snap.data() : null,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load cookie preferences" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    }

    const user = await resolveAuthenticatedUser(req, db);
    const visitorId = stripDangerousMarkup(body.visitorId || "", 80);
    const analytics = Boolean(body.analytics === true);
    const version = stripDangerousMarkup(body.version || "v2.0", 30) || "v2.0";
    const nowIso = new Date().toISOString();

    const docId = user ? `user_${user.uid}` : visitorId ? `vid_${visitorId}` : `anon_${Date.now()}`;
    const payload = {
      id: docId,
      user_id: user?.uid || null,
      visitor_id: visitorId || null,
      essential: true,
      analytics,
      version,
      choice: String(body.choice || (analytics ? "ACCEPT_ALL" : "REJECT_OPTIONAL")).slice(0, 40),
      updated_at: nowIso,
      created_at: nowIso,
    };

    await db.collection("cookie_preferences").doc(docId).set(payload, { merge: true });

    if (user?.email) {
      await recordConsentEvent({
        db,
        userId: user.uid,
        email: user.email,
        purpose: "OPTIONAL_ANALYTICS_COOKIES",
        granted: analytics,
        consentText: "First-party anonymous analytics cookie preference",
        source: "COOKIE_BANNER",
        policyVersion: version,
        consentMethod: "COOKIE_PREFERENCES",
      }).catch(() => {});
    }

    const res = NextResponse.json({ success: true, preference: payload });
    res.cookies.set(
      "visroslot_cookie_consent",
      JSON.stringify({ essential: true, analytics, version, updatedAt: nowIso }),
      {
        path: "/",
        maxAge: 365 * 86400,
        sameSite: "lax",
        httpOnly: false,
      }
    );
    return res;
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to save cookie preference" }, { status: 500 });
  }
}
