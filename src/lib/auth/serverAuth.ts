import { type NextRequest, type NextResponse } from "next/server";
import { OWNER_EMAIL } from "@/lib/auth/userBusiness";
import { signTokenPayload, verifySignedTokenPayload } from "@/lib/privacy/dpdpEngine";

export const USER_SIG_COOKIE = "visroslot_user_sig";

export interface AuthenticatedUser {
  uid: string;
  email: string;
  isPlatformOwner: boolean;
  authSource: "firebase_id_token" | "signed_user_cookie" | "signed_admin_cookie";
  userData: Record<string, any> | null;
}

export interface AuthorizedBusinessResult {
  authorized: true;
  user: AuthenticatedUser;
  businessId: string;
  business: Record<string, any>;
  businessRef?: any;
}

export interface UnauthorizedBusinessResult {
  authorized: false;
  status: 401 | 403 | 404;
  error: string;
}

function getCookieValue(req: Request | NextRequest, name: string): string | undefined {
  if ("cookies" in req && typeof (req as any).cookies?.get === "function") {
    return (req as any).cookies.get(name)?.value;
  }
  const cookieHeader = req.headers.get("cookie") || "";
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : undefined;
}

/**
 * Verifies a Firebase Authentication ID Token against Firebase Identity Toolkit.
 * Rejects forged, malformed, disabled, or expired tokens.
 */
export async function verifyFirebaseIdToken(
  idToken?: string | null
): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  if (!idToken || typeof idToken !== "string") return null;
  const trimmed = idToken.trim();
  // Firebase ID Tokens are strictly 3-segment JWTs; raw UIDs are immediately rejected.
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(trimmed)) {
    return null;
  }

  const fbApiKey =
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY;
  if (!fbApiKey || fbApiKey.includes("placeholder")) {
    return null;
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: trimmed }),
      }
    );
    if (!res.ok) return null;
    const json: any = await res.json().catch(() => null);
    const fbUser = json?.users?.[0];
    if (!fbUser?.localId || fbUser.disabled === true) {
      return null;
    }
    return {
      uid: String(fbUser.localId),
      email: String(fbUser.email || "").toLowerCase().trim(),
      emailVerified: Boolean(fbUser.emailVerified),
    };
  } catch {
    return null;
  }
}

/**
 * Verifies caller identity strictly from either:
 * 1. Verified Firebase ID Token (`Authorization: Bearer <jwt>`), or
 * 2. HMAC-SHA256 signed HttpOnly cookie (`visroslot_user_sig` or `visroslot_admin_sig`).
 *
 * Raw `visroslot_session` / `slotora_session` cookies and raw `Bearer <uid>` headers
 * are never trusted without cryptographic verification.
 */
export async function resolveAuthenticatedUser(
  req: Request | NextRequest,
  db?: any
): Promise<AuthenticatedUser | null> {
  const authHeader = req.headers.get("authorization") || "";
  let verifiedUid: string | null = null;
  let tokenEmail = "";
  let tokenIssuedAtSec: number | null = null;
  let authSource: AuthenticatedUser["authSource"] | null = null;

  if (authHeader.startsWith("Bearer ")) {
    const bearerToken = authHeader.slice(7).trim();
    const verifiedToken = await verifyFirebaseIdToken(bearerToken);
    if (verifiedToken) {
      verifiedUid = verifiedToken.uid;
      tokenEmail = verifiedToken.email;
      authSource = "firebase_id_token";
    }
  }

  if (!verifiedUid) {
    const signedUserCookie = getCookieValue(req, USER_SIG_COOKIE);
    if (signedUserCookie) {
      const check = verifySignedTokenPayload(signedUserCookie);
      if (check.valid && check.subject) {
        verifiedUid = check.subject;
        tokenIssuedAtSec = check.issuedAt ?? null;
        authSource = "signed_user_cookie";
      }
    }
  }

  if (!verifiedUid) {
    const signedAdminCookie = getCookieValue(req, "visroslot_admin_sig");
    if (signedAdminCookie) {
      const check = verifySignedTokenPayload(signedAdminCookie);
      if (check.valid && check.subject) {
        verifiedUid = check.subject;
        tokenIssuedAtSec = check.issuedAt ?? null;
        authSource = "signed_admin_cookie";
      }
    }
  }

  if (!verifiedUid || !authSource) {
    return null;
  }

  let userData: Record<string, any> | null = null;
  let resolvedEmail = tokenEmail;

  if (db) {
    try {
      const uDoc = await db.collection("users").doc(verifiedUid).get();
      if (uDoc?.exists) {
        userData = uDoc.data() || null;
        if (userData?.suspended === true || String(userData?.status || "").toUpperCase() === "SUSPENDED") {
          return null;
        }
        if (tokenIssuedAtSec !== null && userData?.sessions_revoked_at) {
          const revokedMs = Date.parse(String(userData.sessions_revoked_at));
          if (Number.isFinite(revokedMs) && tokenIssuedAtSec * 1000 < revokedMs) {
            return null;
          }
        }
        if (!resolvedEmail && userData?.email) {
          resolvedEmail = String(userData.email).toLowerCase().trim();
        }
      }
    } catch {
      // Non-fatal; verifiedUid remains authoritative
    }
  }

  const isPlatformOwner =
    resolvedEmail === OWNER_EMAIL ||
    (userData?.role === "OWNER" && userData?.lifetime_free === true) ||
    userData?.role === "SUPER_ADMIN" ||
    userData?.is_super_admin === true;

  return {
    uid: verifiedUid,
    email: resolvedEmail,
    isPlatformOwner,
    authSource,
    userData,
  };
}

/**
 * Verifies same-origin / allowed-origin for state-changing requests to stop CSRF.
 */
export function verifySameOrigin(req: Request | NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // Non-browser server/CLI calls without Origin header
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const allowedHosts = new Set([
      "visroslot.pages.dev",
      "app.visroslot.workers.dev",
      "localhost:3000",
      "127.0.0.1:3000",
    ]);
    const configuredApp = process.env.NEXT_PUBLIC_APP_URL;
    if (configuredApp) {
      allowedHosts.add(new URL(configuredApp).host.toLowerCase());
    }
    if (allowedHosts.has(originHost)) return true;
    if (originHost.endsWith(".visroslot.pages.dev") || originHost.endsWith(".visroslot.workers.dev")) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Verifies authentication AND strict server-side business tenant ownership.
 */
export async function resolveAuthorizedBusiness(
  req: Request | NextRequest,
  db: any,
  opts?: { businessId?: string | null }
): Promise<AuthorizedBusinessResult | UnauthorizedBusinessResult> {
  const user = await resolveAuthenticatedUser(req, db);
  if (!user) {
    return { authorized: false, status: 401, error: "UNAUTHORIZED" };
  }

  const requestedBizId = opts?.businessId?.trim();
  if (requestedBizId) {
    const busDoc = await db.collection("businesses").doc(requestedBizId).get();
    if (!busDoc?.exists) {
      return { authorized: false, status: 404, error: "BUSINESS_NOT_FOUND" };
    }
    const bData = busDoc.data() || {};
    const ownerMatches =
      user.isPlatformOwner ||
      bData.owner_id === user.uid ||
      bData.ownerUid === user.uid ||
      (user.email && bData.owner_email && String(bData.owner_email).toLowerCase().trim() === user.email);

    if (!ownerMatches) {
      return { authorized: false, status: 403, error: "FORBIDDEN" };
    }
    return {
      authorized: true,
      user,
      businessId: busDoc.id || requestedBizId,
      business: bData,
      businessRef: busDoc.ref,
    };
  }

  // Discover business belonging strictly to verified caller
  let busSnap = await db.collection("businesses").where("owner_id", "==", user.uid).limit(1).get();
  if (busSnap.empty && user.email) {
    busSnap = await db.collection("businesses").where("owner_email", "==", user.email).limit(1).get();
  }
  if (busSnap.empty && user.isPlatformOwner) {
    busSnap = await db.collection("businesses").limit(1).get();
  }
  if (busSnap.empty) {
    return { authorized: false, status: 404, error: "BUSINESS_NOT_FOUND" };
  }

  const bDoc = busSnap.docs[0];
  return {
    authorized: true,
    user,
    businessId: bDoc.id,
    business: bDoc.data() || {},
    businessRef: bDoc.ref,
  };
}

export function setSignedUserSessionCookies(response: NextResponse, uid: string): void {
  const isProd = process.env.NODE_ENV === "production";
  response.cookies.set(USER_SIG_COOKIE, signTokenPayload(uid, 7 * 86400), {
    path: "/",
    maxAge: 604800,
    sameSite: "lax",
    httpOnly: true,
    secure: isProd,
  });

  // Compatibility presence cookie for Next.js edge middleware navigation gating only.
  // API routes never authenticate from this value without USER_SIG_COOKIE or Firebase Bearer JWT.
  response.cookies.set("visroslot_session", uid, {
    path: "/",
    maxAge: 604800,
    sameSite: "lax",
    httpOnly: false,
    secure: isProd,
  });
}

export function clearUserSessionCookies(response: NextResponse): void {
  const expired = {
    path: "/",
    maxAge: 0,
    expires: new Date(0),
    sameSite: "lax" as const,
  };
  for (const name of [
    USER_SIG_COOKIE,
    "visroslot_session",
    "slotora_session",
    "visroslot_admin_session",
    "visroslot_admin_sig",
  ]) {
    response.cookies.set(name, "", expired);
    response.cookies.delete(name);
  }
}
