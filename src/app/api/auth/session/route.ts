import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import {
  clearUserSessionCookies,
  resolveAuthenticatedUser,
  setSignedUserSessionCookies,
  verifyFirebaseIdToken,
} from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { db } = getFirebaseAdmin();
  const user = await resolveAuthenticatedUser(req, db);
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    uid: user.uid,
    email: user.email,
    isPlatformOwner: user.isPlatformOwner,
    authSource: user.authSource,
  });
}

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "auth_session",
      req,
      limit: 25,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many sign-in attempts. Please wait a moment." },
        {
          status: 429,
          headers: {
            "X-RateLimit-Remaining": "0",
            "X-RateLimit-Backend": rl.backend,
          },
        }
      );
    }

    const body = await req.json().catch(() => null);
    const idToken = typeof body?.idToken === "string" ? body.idToken.trim() : "";

    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      return NextResponse.json(
        { error: "INVALID_ID_TOKEN", message: "Valid Firebase authentication token is required." },
        { status: 401 }
      );
    }

    const { db } = getFirebaseAdmin();
    if (db) {
      try {
        const userRef = db.collection("users").doc(verified.uid);
        const existing = await userRef.get();
        const nowIso = new Date().toISOString();
        if (!existing.exists) {
          await userRef.set({
            uid: verified.uid,
            email: verified.email,
            created_at: nowIso,
            updated_at: nowIso,
          });
        } else {
          await userRef.update({
            email: verified.email || existing.data()?.email || "",
            last_login_at: nowIso,
          });
        }
      } catch {
        // Session minting stays operational even if optional user sync fails
      }
    }

    const response = NextResponse.json({
      success: true,
      uid: verified.uid,
      email: verified.email,
    });
    setSignedUserSessionCookies(response, verified.uid);
    return response;
  } catch (err: any) {
    console.error("[Auth Session POST Error]:", err);
    return NextResponse.json({ error: "SESSION_FAILED" }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  clearUserSessionCookies(response);
  return response;
}
