import { NextResponse, type NextRequest } from "next/server";

function getEdgeSigningSecret(): string | null {
  const configured =
    process.env.SESSION_SIGNING_SECRET ||
    process.env.RAZORPAY_KEY_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY;
  if (configured) return configured;
  if (process.env.NODE_ENV !== "production") {
    return "visroslot_local_dev_signing_secret_only";
  }
  return null;
}

async function verifyEdgeSignedToken(token?: string | null): Promise<boolean> {
  if (!token || !token.includes(".")) return false;
  const parts = token.split(".");
  if (parts.length !== 3 && parts.length !== 4) return false;

  const subject = parts[0];
  const expStr = parts[1];
  const iatStr = parts.length === 4 ? parts[2] : undefined;
  const providedSig = parts.length === 4 ? parts[3] : parts[2];

  const exp = Number(expStr);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!subject || !Number.isFinite(exp) || exp < nowSec) {
    return false;
  }

  if (iatStr !== undefined) {
    const iat = Number(iatStr);
    if (!Number.isFinite(iat) || iat <= 0 || iat > nowSec + 300) {
      return false;
    }
  }

  const secret = getEdgeSigningSecret();
  if (!secret || typeof crypto === "undefined" || !crypto.subtle) {
    return false;
  }

  try {
    const body = parts.length === 4 ? `${subject}.${expStr}.${iatStr}` : `${subject}.${expStr}`;
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sigBuf = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
    const expectedHex = Array.from(new Uint8Array(sigBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 32);

    if (providedSig.length !== expectedHex.length) return false;
    let diff = 0;
    for (let i = 0; i < expectedHex.length; i++) {
      diff |= providedSig.charCodeAt(i) ^ expectedHex.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}

const PRIVATE_NOINDEX_PREFIXES = [
  "/app",
  "/admin",
  "/super-admin",
  "/platform",
  "/dashboard",
  "/auth",
  "/login",
  "/register",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/checkout",
  "/onboarding",
  "/profile",
  "/create-business-profile",
  "/book/manage",
  "/review",
  "/r/",
  "/test",
];

function isPrivateNoIndexRoute(pathname: string): boolean {
  if (PRIVATE_NOINDEX_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/") || (prefix.endsWith("/") && pathname.startsWith(prefix)))) {
    return true;
  }
  return /^\/book\/[^/]+\/(service|date-time|details|confirmation)(\/|$)/.test(pathname);
}

function finalizeResponse(pathname: string, res: NextResponse): NextResponse {
  if (isPrivateNoIndexRoute(pathname)) {
    res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  return res;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const host = (request.headers.get("host") || request.nextUrl.host || "").split(":")[0].toLowerCase();
  const ua = request.headers.get("user-agent") || "";
  const isLegacyOrWwwHost =
    host === "www.visroslot.com" ||
    host === "visroslot.pages.dev" ||
    host === "app.visroslot.workers.dev";

  // Redirect web visitors & search bots cleanly from www / pages.dev / workers.dev -> https://visroslot.com
  // Preserves Cloudflare Pages preview deployments (*.visroslot.pages.dev), /api/*, /auth/*, /downloads/*, and native WebView shells.
  if (
    isLegacyOrWwwHost &&
    (request.method === "GET" || request.method === "HEAD") &&
    !pathname.startsWith("/api/") &&
    !pathname.startsWith("/downloads/") &&
    !/VisroSlotAndroid|Electron/i.test(ua)
  ) {
    const targetUrl = new URL(pathname + request.nextUrl.search, "https://visroslot.com");
    return NextResponse.redirect(targetUrl, 301);
  }

  // 1. Redirect legacy /dashboard routes to /login if unauthenticated, else /app routes
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) {
    const hasSession = Boolean(
      request.cookies.get("visroslot_user_sig")?.value ||
        request.cookies.get("visroslot_session")?.value ||
        request.cookies.get("slotora_session")?.value
    );
    if (!hasSession) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
      return finalizeResponse(pathname, NextResponse.redirect(loginUrl));
    }
    if (pathname === "/dashboard" || pathname === "/dashboard/") {
      return finalizeResponse(pathname, NextResponse.redirect(new URL("/app/overview", request.url)));
    }
    const subpath = pathname.replace(/^\/dashboard\//, "");
    const mapped = `/app/${subpath}`;
    return finalizeResponse(pathname, NextResponse.redirect(new URL(mapped, request.url)));
  }

  // 2. Redirect legacy /signup to /register
  if (pathname === "/signup" || pathname === "/signup/") {
    const url = new URL("/register", request.url);
    url.search = request.nextUrl.search;
    return finalizeResponse(pathname, NextResponse.redirect(url));
  }

  // 3. Protected route check for /super-admin, /platform, and /admin/legal (strictly require valid HMAC-signed cookie)
  if (
    pathname.startsWith("/super-admin") ||
    pathname.startsWith("/platform") ||
    pathname === "/admin/legal" ||
    pathname.startsWith("/admin/legal/") ||
    (process.env.NODE_ENV === "production" &&
      (pathname === "/test" || pathname.startsWith("/test/")))
  ) {
    const adminSig = request.cookies.get("visroslot_admin_sig")?.value;
    const hasValidAdminSig = await verifyEdgeSignedToken(adminSig);

    if (pathname === "/super-admin/login") {
      if (hasValidAdminSig) {
        return finalizeResponse(pathname, NextResponse.redirect(new URL("/super-admin", request.url)));
      }
      return finalizeResponse(pathname, NextResponse.next());
    }

    if (!hasValidAdminSig) {
      const loginUrl = new URL("/super-admin/login", request.url);
      loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
      const res = NextResponse.redirect(loginUrl);
      if (adminSig || request.cookies.get("visroslot_admin_session")?.value) {
        res.cookies.delete("visroslot_admin_sig");
        res.cookies.delete("visroslot_admin_session");
      }
      return finalizeResponse(pathname, res);
    }
    return finalizeResponse(pathname, NextResponse.next());
  }

  // 4. Protected route check for /app, /onboarding, /create-business-profile
  const isProtectedRoute =
    pathname.startsWith("/app") ||
    pathname.startsWith("/onboarding") ||
    pathname.startsWith("/create-business-profile");

  const userSig = request.cookies.get("visroslot_user_sig")?.value;
  if (isProtectedRoute && userSig) {
    const sigValid = await verifyEdgeSignedToken(userSig);
    if (!sigValid) {
      const redirectUrl = new URL("/login", request.url);
      redirectUrl.searchParams.set("next", pathname + request.nextUrl.search);
      const res = NextResponse.redirect(redirectUrl);
      res.cookies.delete("visroslot_user_sig");
      res.cookies.delete("visroslot_session");
      res.cookies.delete("slotora_session");
      return finalizeResponse(pathname, res);
    }
  }

  const sessionToken =
    userSig ||
    request.cookies.get("visroslot_session")?.value ||
    request.cookies.get("slotora_session")?.value;

  const isFirebaseActive = !!(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
    !process.env.NEXT_PUBLIC_FIREBASE_API_KEY.includes("placeholder")
  );

  if (isFirebaseActive && isProtectedRoute && !sessionToken) {
    const redirectUrl = new URL("/login", request.url);
    redirectUrl.searchParams.set("next", pathname + request.nextUrl.search);
    return finalizeResponse(pathname, NextResponse.redirect(redirectUrl));
  }

  return finalizeResponse(pathname, NextResponse.next());
}

export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|downloads/|assets/|favicon\\.ico|favicon\\.png|icon-192\\.png|icon-512\\.png|apple-touch-icon\\.png|manifest\\.json|sw\\.js|robots\\.txt|sitemap\\.xml).*)",
  ],
};
