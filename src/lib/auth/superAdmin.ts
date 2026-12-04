import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { type NextRequest } from "next/server";
import { verifySignedTokenPayload, recordSecurityIncident } from "@/lib/privacy/dpdpEngine";

export const SUPER_ADMIN_EMAIL = "rajkumar50036@gmail.com";
export const SUPER_ADMIN_UID = "vMZQTGlYSfM8adohQAZmSE3cNX02";
export const SUPER_ADMIN_MOBILE = "9391354003";
const ADMIN_PASSCODE_SHA256 = "11b1e1a2a6b6a42535a2f5c533dc06e9adf849bb731dae21fbf3de384cd0aa84";

export function normalizeAdminMobile(raw?: string | null): string {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

export function verifyAdminPasscode(rawPassword?: string | null): boolean {
  const clean = String(rawPassword || "").trim();
  if (!clean) return false;
  const candidateHash = crypto
    .createHash("sha256")
    .update(`visro_admin:${clean}`)
    .digest("hex");
  const expectedHash = process.env.SUPER_ADMIN_PASSCODE
    ? crypto
        .createHash("sha256")
        .update(`visro_admin:${process.env.SUPER_ADMIN_PASSCODE}`)
        .digest("hex")
    : ADMIN_PASSCODE_SHA256;

  try {
    return crypto.timingSafeEqual(
      Buffer.from(candidateHash, "hex"),
      Buffer.from(expectedHash, "hex")
    );
  } catch {
    return false;
  }
}

export interface SuperAdminSessionResult {
  isAuthorized: boolean;
  uid?: string;
  email?: string;
  role?: string;
  reason?: string;
}

export interface AdminAuditEntry {
  id?: string;
  admin_uid: string;
  admin_email: string;
  action: string;
  target_record?: string;
  target_type?: "business" | "subscription" | "payment" | "user" | "system" | "session";
  outcome: "SUCCESS" | "FAILURE";
  metadata?: Record<string, any>;
  ip_address?: string;
  user_agent?: string;
  created_at: string;
}

/**
 * Server-side authorization check for Super Admin requests.
 * Checks both session cookies and Firestore verification.
 */
export async function verifySuperAdminSession(
  request: Request | NextRequest
): Promise<SuperAdminSessionResult> {
  try {
    // 1. Require cryptographic HttpOnly signature cookie OR verified Firebase Bearer ID token
    let signedToken: string | undefined;
    let bearerToken: string | undefined;
    let rawCookieUid: string | undefined;

    if ("cookies" in request && typeof (request as any).cookies?.get === "function") {
      signedToken = (request as any).cookies.get("visroslot_admin_sig")?.value;
      rawCookieUid =
        (request as any).cookies.get("visroslot_admin_session")?.value ||
        (request as any).cookies.get("visroslot_session")?.value;
    } else {
      const cookieHeader = request.headers.get("cookie") || "";
      const sigMatch = cookieHeader.match(/visroslot_admin_sig=([^;]+)/);
      const rawMatch =
        cookieHeader.match(/visroslot_admin_session=([^;]+)/) ||
        cookieHeader.match(/visroslot_session=([^;]+)/);
      signedToken = sigMatch ? decodeURIComponent(sigMatch[1]) : undefined;
      rawCookieUid = rawMatch ? decodeURIComponent(rawMatch[1]) : undefined;
    }

    const authHeader = request.headers.get("authorization") || "";
    if (authHeader.startsWith("Bearer ")) {
      bearerToken = authHeader.slice(7).trim();
    }

    let verifiedUid: string | undefined;
    let verifiedIssuedAtSec: number | null = null;

    if (signedToken) {
      const sigCheck = verifySignedTokenPayload(signedToken);
      if (sigCheck.valid && sigCheck.subject) {
        verifiedUid = sigCheck.subject;
        verifiedIssuedAtSec = sigCheck.issuedAt ?? null;
      }
    }

    if (!verifiedUid && bearerToken && process.env.NEXT_PUBLIC_FIREBASE_API_KEY) {
      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: bearerToken }),
        }
      ).catch(() => null);
      if (verifyRes?.ok) {
        const vJson = await verifyRes.json().catch(() => null);
        const fbUser = vJson?.users?.[0];
        if (fbUser?.localId) {
          verifiedUid = fbUser.localId;
        }
      }
    }

    // Reject forged/unsigned raw UID cookie attempts and log security incident alert
    if (!verifiedUid) {
      if (rawCookieUid === SUPER_ADMIN_UID) {
        const { db } = getFirebaseAdmin();
        await recordSecurityIncident({
          db,
          incidentType: "UNSIGNED_ADMIN_COOKIE_SPOOF_ATTEMPT",
          severity: "HIGH",
          summary: "Blocked super-admin access attempt using an unsigned UID cookie without cryptographic signature.",
          evidence: {
            ip: request.headers.get("x-forwarded-for") || "unknown",
            path: request.url,
          },
        }).catch(() => {});
      }
      return {
        isAuthorized: false,
        reason: rawCookieUid ? "MISSING_CRYPTOGRAPHIC_SESSION_SIGNATURE" : "NO_SESSION_COOKIE",
      };
    }

    const { db } = getFirebaseAdmin();
    let userDocData: Record<string, any> | undefined;
    if (db) {
      const userDoc = await db.collection("users").doc(verifiedUid).get();
      if (userDoc.exists) {
        userDocData = userDoc.data();
        if (userDocData?.suspended === true || userDocData?.status === "SUSPENDED") {
          return { isAuthorized: false, reason: "ACCOUNT_SUSPENDED" };
        }
        const revokedAtMs = userDocData?.sessions_revoked_at
          ? Date.parse(String(userDocData.sessions_revoked_at))
          : NaN;
        if (
          Number.isFinite(revokedAtMs) &&
          verifiedIssuedAtSec !== null &&
          verifiedIssuedAtSec * 1000 < revokedAtMs
        ) {
          return { isAuthorized: false, reason: "SESSION_REVOKED" };
        }
      }
    }

    // 2. Direct UID validation for authorized Super Admin
    if (verifiedUid === SUPER_ADMIN_UID) {
      return {
        isAuthorized: true,
        uid: SUPER_ADMIN_UID,
        email: SUPER_ADMIN_EMAIL,
        role: "SUPER_ADMIN",
      };
    }

    // 3. Verify against Firestore Users collection via Admin SDK
    if (userDocData) {
      const userEmail = (userDocData?.email || "").toLowerCase().trim();
      const isSuperAdmin =
        verifiedUid === SUPER_ADMIN_UID ||
        userEmail === SUPER_ADMIN_EMAIL.toLowerCase();

      if (isSuperAdmin) {
        return {
          isAuthorized: true,
          uid: verifiedUid,
          email: userEmail || SUPER_ADMIN_EMAIL,
          role: "SUPER_ADMIN",
        };
      }
    }

    return { isAuthorized: false, reason: "UNAUTHORIZED_ACCOUNT" };
  } catch (err: any) {
    console.error("Super Admin verification error:", err);
    return { isAuthorized: false, reason: "VERIFICATION_ERROR" };
  }
}

/**
 * Log an immutable Super Admin audit event in Firestore.
 */
export async function logAdminAudit(entry: Omit<AdminAuditEntry, "created_at">) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) return;

    const auditDoc: AdminAuditEntry = {
      ...entry,
      created_at: new Date().toISOString(),
    };

    await db.collection("admin_audit_logs").add(auditDoc);
  } catch (err) {
    console.error("Failed to write admin audit log:", err);
  }
}
