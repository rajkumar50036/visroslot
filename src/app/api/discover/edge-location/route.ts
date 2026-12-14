import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { isValidCoordinatePair } from "@/lib/discovery/geo";

export const dynamic = "force-dynamic";

function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (!clean) return true;
  if (
    clean === "::1" ||
    clean === "127.0.0.1" ||
    clean.startsWith("10.") ||
    clean.startsWith("192.168.") ||
    clean.startsWith("172.16.") ||
    clean.startsWith("fc") ||
    clean.startsWith("fd")
  ) {
    return true;
  }
  return false;
}

export async function GET(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "discover_edge_loc",
      req,
      limit: 30,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many location checks." },
        { status: 429 }
      );
    }

    const { db } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json(
        { error: "AUTH_REQUIRED", message: "Sign in to detect your location." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    // 1. Check Cloudflare Worker request.cf / visitor location headers first
    const cfObj = (req as any)?.cf || {};
    let latNum = Number(req.headers.get("cf-iplatitude") ?? cfObj.latitude ?? NaN);
    let lngNum = Number(req.headers.get("cf-iplongitude") ?? cfObj.longitude ?? NaN);
    let city = String(req.headers.get("cf-ipcity") || cfObj.city || "").trim();
    let region = String(req.headers.get("cf-region") || cfObj.region || "").trim();
    let postalCode = String(req.headers.get("cf-postal-code") || cfObj.postalCode || "").trim();

    // 2. Clean IP geolocation fallback on server if Worker headers aren't populated
    if (!isValidCoordinatePair(latNum, lngNum)) {
      const rawIp =
        req.headers.get("cf-connecting-ip") ||
        (req.headers.get("x-forwarded-for") || "").split(",")[0]?.trim() ||
        "";

      if (rawIp && !isPrivateOrLoopbackIp(rawIp)) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          const geoRes = await fetch(`https://ipwho.is/${encodeURIComponent(rawIp)}`, {
            headers: { Accept: "application/json" },
            signal: controller.signal,
          });
          clearTimeout(timer);
          if (geoRes.ok) {
            const g = await geoRes.json().catch(() => null);
            if (g?.success !== false && isValidCoordinatePair(g?.latitude, g?.longitude)) {
              latNum = Number(g.latitude);
              lngNum = Number(g.longitude);
              city = String(g.city || city || "").trim();
              region = String(g.region || region || "").trim();
              postalCode = String(g.postal || postalCode || "").trim();
            }
          }
        } catch {
          // Non-blocking fallback
        }
      }
    }

    if (!isValidCoordinatePair(latNum, lngNum)) {
      return NextResponse.json(
        { available: false, message: "Automatic network location unavailable." },
        { status: 200, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const labelParts = [city, region].filter(
      (p, idx, arr) =>
        Boolean(p) && arr.findIndex((x) => x.toLowerCase() === p.toLowerCase()) === idx
    );

    return NextResponse.json(
      {
        available: true,
        lat: latNum,
        lng: lngNum,
        city: city || undefined,
        postalCode: postalCode || undefined,
        label: labelParts.length > 0 ? labelParts.join(", ") : "Current network location",
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err: any) {
    console.error("[GET /api/discover/edge-location Error]:", err?.message || err);
    return NextResponse.json(
      { available: false, message: "Unable to detect network location." },
      { status: 200, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
