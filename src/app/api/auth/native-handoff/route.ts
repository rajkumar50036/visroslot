import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { verifyFirebaseIdToken } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { signTokenPayload } from "@/lib/privacy/dpdpEngine";
import { verifyTurnstileToken } from "@/lib/security/turnstile";

export const dynamic = "force-dynamic";

const HANDOFF_COLLECTION = "native_auth_handoffs";
const HANDOFF_ID_RE = /^[a-zA-Z0-9_-]{24,96}$/;
const HANDOFF_TTL_MS = 3 * 60 * 1000;

/**
 * Verifies Cloudflare Turnstile before Android APK opens Chrome Custom Tabs,
 * minting a short-lived HttpOnly signed cookie (`visroslot_ts_handoff`) bound to `handoffId`.
 */
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const handoffId = typeof body?.handoffId === "string" ? body.handoffId.trim() : "";
    const turnstileToken =
      typeof body?.turnstileToken === "string" ? body.turnstileToken.trim() : "";

    if (!HANDOFF_ID_RE.test(handoffId)) {
      return NextResponse.json({ error: "INVALID_HANDOFF_ID" }, { status: 400 });
    }

    const tsCheck = await verifyTurnstileToken(req, turnstileToken, "login");
    if (!tsCheck.ok) {
      return NextResponse.json(
        {
          error: "CAPTCHA_REQUIRED",
          message: "Please complete the Cloudflare security check first.",
        },
        { status: 403 }
      );
    }

    const res = NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } }
    );
    res.cookies.set("visroslot_ts_handoff", signTokenPayload(`ts:${handoffId}`, 600), {
      path: "/",
      maxAge: 600,
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });
    return res;
  } catch {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const handoffId = typeof body?.handoffId === "string" ? body.handoffId.trim() : "";
    if (!HANDOFF_ID_RE.test(handoffId)) {
      return NextResponse.json({ error: "INVALID_HANDOFF_ID" }, { status: 400 });
    }
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }
    const nowMs = Date.now();
    await db
      .collection(HANDOFF_COLLECTION)
      .doc(handoffId)
      .set({
        id: handoffId,
        fallbackReason: "redirect_blocked",
        consumed: false,
        createdAtMs: nowMs,
        expiresAtMs: nowMs + HANDOFF_TTL_MS,
      });
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "native_auth_post",
      req,
      limit: 20,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many sign-in attempts. Please wait a moment." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const handoffId = typeof body?.handoffId === "string" ? body.handoffId.trim() : "";
    const firebaseIdToken =
      typeof body?.firebaseIdToken === "string" ? body.firebaseIdToken.trim() : "";
    const googleIdToken =
      typeof body?.googleIdToken === "string" ? body.googleIdToken.trim() : "";
    const googleAccessToken =
      typeof body?.googleAccessToken === "string" ? body.googleAccessToken.trim() : "";

    if (!HANDOFF_ID_RE.test(handoffId)) {
      return NextResponse.json({ error: "INVALID_HANDOFF_ID" }, { status: 400 });
    }

    const verified = await verifyFirebaseIdToken(firebaseIdToken);
    if (!verified) {
      return NextResponse.json(
        { error: "INVALID_TOKEN", message: "Valid Firebase sign-in verification is required." },
        { status: 401 }
      );
    }

    if (!googleIdToken && !googleAccessToken) {
      return NextResponse.json(
        { error: "MISSING_CREDENTIAL", message: "Google OAuth credential missing." },
        { status: 400 }
      );
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const nowMs = Date.now();
    await db
      .collection(HANDOFF_COLLECTION)
      .doc(handoffId)
      .set({
        id: handoffId,
        uid: verified.uid,
        email: verified.email || null,
        googleIdToken: googleIdToken || null,
        googleAccessToken: googleAccessToken || null,
        consumed: false,
        createdAtMs: nowMs,
        expiresAtMs: nowMs + HANDOFF_TTL_MS,
      });

    return NextResponse.json(
      { success: true, handoffId },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "SERVER_ERROR", message: err?.message || "Failed to store auth handoff." },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "native_auth_get",
      req,
      limit: 120,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
    }

    const handoffId = (req.nextUrl.searchParams.get("handoffId") || "").trim();
    if (!HANDOFF_ID_RE.test(handoffId)) {
      return NextResponse.json({ error: "INVALID_HANDOFF_ID" }, { status: 400 });
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const docRef = db.collection(HANDOFF_COLLECTION).doc(handoffId);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json(
        { ready: false },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = snap.data() || {};
    if (data.fallbackReason) {
      await docRef.delete().catch(() => {});
      return NextResponse.json(
        { ready: false, fallback: String(data.fallbackReason) },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (data.consumed) {
      return NextResponse.json(
        { error: "CONSUMED", message: "Sign-in code already used." },
        { status: 410, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (Date.now() > Number(data.expiresAtMs || 0)) {
      await docRef.delete().catch(() => {});
      return NextResponse.json(
        { error: "EXPIRED", message: "Sign-in session expired. Please try again." },
        { status: 410, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Consume once so tokens cannot be replayed
    await docRef
      .set(
        {
          consumed: true,
          consumedAtMs: Date.now(),
          googleIdToken: null,
          googleAccessToken: null,
        },
        { merge: true }
      )
      .catch(() => {});

    return NextResponse.json(
      {
        ready: true,
        googleIdToken: data.googleIdToken || null,
        googleAccessToken: data.googleAccessToken || null,
        email: data.email || null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "SERVER_ERROR", message: err?.message || "Failed to read auth handoff." },
      { status: 500 }
    );
  }
}
