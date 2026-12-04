import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import {
  clearUserSessionCookies,
  resolveAuthenticatedUser,
  verifySameOrigin,
} from "@/lib/auth/serverAuth";
import { logPrivacyAudit } from "@/lib/privacy/dpdpEngine";

export const dynamic = "force-dynamic";

/**
 * Revokes all previously issued session cookies for the authenticated user across all devices.
 */
export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "FORBIDDEN_ORIGIN" }, { status: 403 });
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const authUser = await resolveAuthenticatedUser(req, db);
  if (!authUser) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  // Ensure exact-second boundary revocation even at .000ms without blocking immediate re-login
  const revokedAtIso = new Date(Date.now() + 1).toISOString();
  await db
    .collection("users")
    .doc(authUser.uid)
    .set(
      {
        sessions_revoked_at: revokedAtIso,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

  await logPrivacyAudit(db, {
    action: "SESSION_REVOKED_ALL_DEVICES",
    principalUid: authUser.uid,
    principalEmail: authUser.email,
    details: { revokedAt: revokedAtIso },
  }).catch(() => {});

  const response = NextResponse.json({
    success: true,
    revokedAt: revokedAtIso,
    message: "All active sessions across your devices have been revoked.",
  });
  clearUserSessionCookies(response);
  return response;
}
