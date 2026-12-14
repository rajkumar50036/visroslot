import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import {
  USER_SIG_COOKIE,
  clearUserSessionCookies,
  resolveAuthenticatedUser,
  setSignedUserSessionCookies,
  verifyFirebaseIdToken,
} from "@/lib/auth/serverAuth";
import { verifySignedTokenPayload } from "@/lib/privacy/dpdpEngine";
import { verifyTurnstileToken } from "@/lib/security/turnstile";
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
    const profile = body?.profile && typeof body.profile === "object" ? body.profile : null;
    const turnstileToken =
      typeof body?.turnstileToken === "string" ? body.turnstileToken.trim() : "";
    const handoffId = typeof body?.handoffId === "string" ? body.handoffId.trim() : "";

    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      return NextResponse.json(
        { error: "INVALID_ID_TOKEN", message: "Valid Firebase authentication token is required." },
        { status: 401 }
      );
    }

    // Require Cloudflare Turnstile on fresh logins unless the caller already holds a valid
    // HMAC-signed HttpOnly session cookie for this UID OR a valid short-lived native-handoff Turnstile proof.
    const existingSignedCookie = req.cookies.get(USER_SIG_COOKIE)?.value;
    const existingCheck = existingSignedCookie
      ? verifySignedTokenPayload(existingSignedCookie)
      : null;
    const hasExistingSessionForUid = Boolean(
      existingCheck?.valid && existingCheck.subject === verified.uid
    );

    const tsHandoffCookie = req.cookies.get("visroslot_ts_handoff")?.value;
    const tsHandoffCheck = tsHandoffCookie ? verifySignedTokenPayload(tsHandoffCookie) : null;
    const hasValidHandoffProof = Boolean(
      handoffId && tsHandoffCheck?.valid && tsHandoffCheck.subject === `ts:${handoffId}`
    );

    const isGoogleProvider = (verified as any)?.firebase?.sign_in_provider === "google.com";
    if (!hasExistingSessionForUid && !hasValidHandoffProof && !isGoogleProvider) {
      const turnstileCheck = await verifyTurnstileToken(req, turnstileToken, "login");
      if (!turnstileCheck.ok) {
        return NextResponse.json(
          {
            error: "CAPTCHA_REQUIRED",
            message: "Please complete the Cloudflare security check and try again.",
          },
          { status: 403 }
        );
      }
    }

    const { db } = getFirebaseAdmin();
    if (db) {
      try {
        const userRef = db.collection("users").doc(verified.uid);
        const existing = await userRef.get();
        const nowIso = new Date().toISOString();
        const cleanEmail = (verified.email || "").toLowerCase().trim();
        const isOwnerEmail = cleanEmail === "rajkumar50036@gmail.com";
        const accountType = profile?.accountType === "customer" ? "customer" : "owner";
        const fullName =
          typeof profile?.fullName === "string" && profile.fullName.trim()
            ? profile.fullName.trim().slice(0, 120)
            : "";
        const phone =
          typeof profile?.phone === "string" ? profile.phone.replace(/\D/g, "").slice(-10) : "";
        const photoURL =
          typeof profile?.photoURL === "string" && profile.photoURL.startsWith("https://")
            ? profile.photoURL.slice(0, 500)
            : "";
        const authProvider = profile?.authProvider === "google" ? "google" : "email";

        if (!existing.exists) {
          await userRef.set({
            id: verified.uid,
            uid: verified.uid,
            email: verified.email,
            fullName: fullName || (accountType === "owner" ? "Business Owner" : "Customer"),
            ...(phone ? { phone } : {}),
            ...(photoURL ? { photoURL } : {}),
            role: accountType === "owner" || isOwnerEmail ? "OWNER" : "CUSTOMER",
            is_owner: accountType === "owner" || isOwnerEmail,
            lifetime_free: isOwnerEmail,
            authProvider,
            dpdp_consent: profile?.dpdpConsent !== false,
            consent_timestamp: nowIso,
            created_at: nowIso,
            createdAt: nowIso,
            updated_at: nowIso,
            updatedAt: nowIso,
          });
        } else {
          const existingData = existing.data() || {};
          await userRef.set(
            {
              id: verified.uid,
              uid: verified.uid,
              email: verified.email || existingData.email || "",
              ...(fullName ? { fullName } : {}),
              ...(photoURL ? { photoURL } : {}),
              ...(isOwnerEmail
                ? { is_owner: true, lifetime_free: true }
                : accountType === "owner" && existingData.role !== "SUPER_ADMIN"
                ? { is_owner: true, role: existingData.role === "OWNER" ? "OWNER" : "OWNER" }
                : {}),
              dpdp_consent: existingData.dpdp_consent === true || profile?.dpdpConsent === true,
              last_login_at: nowIso,
              updated_at: nowIso,
              updatedAt: nowIso,
            },
            { merge: true }
          );
        }

        // Persist any prior anonymous cookie Accept All / Reject Optional choice onto user_${uid}
        const rawCookieConsent = req.cookies.get("visroslot_cookie_consent")?.value;
        if (rawCookieConsent) {
          try {
            const parsedCookie = JSON.parse(decodeURIComponent(rawCookieConsent));
            if (parsedCookie && (typeof parsedCookie.analytics === "boolean" || parsedCookie.choice)) {
              const analytics = parsedCookie.analytics === true;
              const choice =
                parsedCookie.choice === "ACCEPT_ALL" || analytics ? "ACCEPT_ALL" : "REJECT_OPTIONAL";
              await db
                .collection("cookie_preferences")
                .doc(`user_${verified.uid}`)
                .set(
                  {
                    id: `user_${verified.uid}`,
                    user_id: verified.uid,
                    user_email: verified.email || null,
                    essential: true,
                    analytics,
                    choice,
                    version: String(parsedCookie.version || "v2.0"),
                    updated_at: nowIso,
                  },
                  { merge: true }
                );
            }
          } catch {
            // ignore cookie parse errors
          }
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
