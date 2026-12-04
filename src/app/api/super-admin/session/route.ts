import { NextResponse } from "next/server";
import {
  verifySuperAdminSession,
  logAdminAudit,
  normalizeAdminMobile,
  verifyAdminPasscode,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_MOBILE,
  SUPER_ADMIN_UID,
} from "@/lib/auth/superAdmin";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { signTokenPayload, recordSecurityIncident } from "@/lib/privacy/dpdpEngine";
import { clearUserSessionCookies, setSignedUserSessionCookies } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";

export async function GET(request: Request) {
  const result = await verifySuperAdminSession(request);

  if (!result.isAuthorized) {
    return NextResponse.json({ authenticated: false, reason: result.reason }, { status: 401 });
  }

  return NextResponse.json({
    authenticated: true,
    user: {
      uid: result.uid,
      email: result.email,
      role: result.role,
    },
  });
}

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for") || "unknown";
    const body = await request.json();
    let { uid, email, idToken, mobile, password, loginMethod } = body;

    let activeUid = SUPER_ADMIN_UID;
    let resolvedEmail = SUPER_ADMIN_EMAIL;
    let authType: "MOBILE_PASSCODE" | "FIREBASE_TOKEN" = "FIREBASE_TOKEN";

    if (loginMethod === "mobile" || (mobile && password)) {
      const normalizedMobile = normalizeAdminMobile(mobile);
      const [ipRateCheck, targetRateCheck] = await Promise.all([
        checkDistributedRateLimit({
          prefix: "admin_mobile_login",
          req: request,
          limit: 5,
          windowSeconds: 900,
        }),
        checkDistributedRateLimit({
          prefix: "admin_mobile_target",
          identifier: normalizedMobile || "unknown_mobile",
          limit: 5,
          windowSeconds: 900,
        }),
      ]);

      if (!ipRateCheck.allowed || !targetRateCheck.allowed) {
        const { db } = getFirebaseAdmin();
        await recordSecurityIncident({
          db,
          incidentType: "ADMIN_BRUTE_FORCE_ALERT",
          severity: "HIGH",
          summary: "Super Admin mobile login rate limit exceeded; temporary lockout enforced.",
          evidence: {
            ip,
            attemptedMobile: normalizedMobile || "UNKNOWN",
            userAgent: request.headers.get("user-agent") || "unknown",
          },
        }).catch(() => {});

        return NextResponse.json(
          { error: "Too many login attempts. Please wait 15 minutes and try again." },
          { status: 429 }
        );
      }

      const isValidMobile = normalizedMobile === SUPER_ADMIN_MOBILE;
      const isValidPass = verifyAdminPasscode(password);

      if (!isValidMobile || !isValidPass) {
        const { db } = getFirebaseAdmin();
        await logAdminAudit({
          admin_uid: "UNKNOWN",
          admin_email: normalizedMobile || "UNKNOWN_MOBILE",
          action: "ADMIN_LOGIN_REJECTED",
          target_type: "session",
          outcome: "FAILURE",
          metadata: { reason: "INVALID_MOBILE_OR_PASSCODE", attemptedMobile: normalizedMobile },
          ip_address: ip,
          user_agent: request.headers.get("user-agent") || "unknown",
        });

        await recordSecurityIncident({
          db,
          incidentType: "ADMIN_FAILED_LOGIN_ATTEMPT",
          severity: "MEDIUM",
          summary: "Rejected invalid Super Admin mobile passcode login attempt.",
          evidence: {
            ip,
            attemptedMobile: normalizedMobile || "UNKNOWN",
            userAgent: request.headers.get("user-agent") || "unknown",
          },
        }).catch(() => {});

        return NextResponse.json(
          { error: "Invalid mobile number or password." },
          { status: 401 }
        );
      }

      authType = "MOBILE_PASSCODE";
      activeUid = SUPER_ADMIN_UID;
      resolvedEmail = SUPER_ADMIN_EMAIL;
    } else {
      // Require cryptographic Firebase idToken verification when API key is configured
      const fbApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
      if (fbApiKey && !fbApiKey.includes("placeholder")) {
        if (!idToken || typeof idToken !== "string") {
          return NextResponse.json(
            { error: "Verified Firebase authentication token is required." },
            { status: 401 }
          );
        }
        const verifyRes = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${fbApiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ idToken }),
          }
        );
        if (!verifyRes.ok) {
          return NextResponse.json(
            { error: "Invalid or expired Firebase authentication token." },
            { status: 401 }
          );
        }
        const vJson = await verifyRes.json();
        const fbUser = vJson?.users?.[0];
        if (!fbUser?.localId) {
          return NextResponse.json(
            { error: "Unable to resolve verified Firebase identity." },
            { status: 401 }
          );
        }
        uid = fbUser.localId;
        email = fbUser.email || email;
      }

      const normalizedEmail = (email || "").toLowerCase().trim();

      // Verify authorized administrator identity
      const isAuthorizedEmail = normalizedEmail === SUPER_ADMIN_EMAIL.toLowerCase();
      const isAuthorizedUid = uid === SUPER_ADMIN_UID;

      if (!isAuthorizedEmail && !isAuthorizedUid) {
        await logAdminAudit({
          admin_uid: uid || "UNKNOWN",
          admin_email: normalizedEmail || "UNKNOWN",
          action: "ADMIN_LOGIN_REJECTED",
          target_type: "session",
          outcome: "FAILURE",
          metadata: { reason: "EMAIL_OR_UID_NOT_AUTHORIZED", attemptedEmail: normalizedEmail, attemptedUid: uid },
          ip_address: ip,
          user_agent: request.headers.get("user-agent") || "unknown",
        });

        return NextResponse.json(
          { error: "Access Restricted: You are not authorized to access the Super Admin console." },
          { status: 403 }
        );
      }

      activeUid = uid || SUPER_ADMIN_UID;
      resolvedEmail = normalizedEmail || SUPER_ADMIN_EMAIL;
    }

    // Verify Firestore User Record
    const { db } = getFirebaseAdmin();
    if (db && activeUid) {
      const userRef = db.collection("users").doc(activeUid);
      const userDoc = await userRef.get();
      if (!userDoc.exists) {
        await userRef.set({
          id: activeUid,
          email: resolvedEmail,
          phone: SUPER_ADMIN_MOBILE,
          role: "SUPER_ADMIN",
          is_super_admin: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      } else {
        await userRef.update({
          role: "SUPER_ADMIN",
          is_super_admin: true,
          last_admin_login: new Date().toISOString(),
        });
      }
    }

    // Set secure admin session cookie
    const response = NextResponse.json({
      success: true,
      user: {
        uid: activeUid,
        email: SUPER_ADMIN_EMAIL,
        role: "SUPER_ADMIN",
      },
    });

    // Set cryptographic HttpOnly admin signature cookie + compatibility cookies
    response.cookies.set("visroslot_admin_sig", signTokenPayload(activeUid), {
      path: "/",
      maxAge: 604800,
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });

    response.cookies.set("visroslot_admin_session", activeUid, {
      path: "/",
      maxAge: 604800,
      sameSite: "lax",
      httpOnly: false, // Accessible to client auth guards
      secure: process.env.NODE_ENV === "production",
    });

    setSignedUserSessionCookies(response, activeUid);

    // Record login in immutable audit log
    await logAdminAudit({
      admin_uid: activeUid,
      admin_email: SUPER_ADMIN_EMAIL,
      action: "ADMIN_LOGIN",
      target_type: "session",
      outcome: "SUCCESS",
      metadata: { login_method: authType },
      ip_address: ip,
      user_agent: request.headers.get("user-agent") || "unknown",
    });

    return response;
  } catch (err: any) {
    console.error("Super Admin session error:", err);
    return NextResponse.json({ error: "Failed to establish admin session." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const result = await verifySuperAdminSession(request);

  if (result.isAuthorized && result.uid) {
    await logAdminAudit({
      admin_uid: result.uid,
      admin_email: result.email || SUPER_ADMIN_EMAIL,
      action: "ADMIN_LOGOUT",
      target_type: "session",
      outcome: "SUCCESS",
      ip_address: request.headers.get("x-forwarded-for") || "unknown",
      user_agent: request.headers.get("user-agent") || "unknown",
    });
  }

  const response = NextResponse.json({ success: true });
  response.cookies.delete("visroslot_admin_session");
  response.cookies.delete("visroslot_admin_sig");
  clearUserSessionCookies(response);
  return response;
}
