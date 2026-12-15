import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { isValidCoordinatePair, reverseGeocodeCoordinatesServer } from "@/lib/discovery/geo";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "discover_reverse_geocode",
      req,
      limit: 20,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many location requests. Please wait a moment." },
        { status: 429, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const { db } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json(
        { error: "AUTH_REQUIRED", message: "Sign in to detect your discovery area." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    const authRecord = authUser as unknown as Record<string, unknown>;
    const roleLower = String(authRecord.role || "").toLowerCase();
    if (roleLower === "owner" || roleLower === "business" || Boolean(authRecord.businessId)) {
      return NextResponse.json(
        { error: "OWNER_FORBIDDEN", message: "Business owner accounts cannot access customer discovery." },
        { status: 403, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const body = await req.json().catch(() => null);
    const lat = Number(body?.lat);
    const lng = Number(body?.lng);

    if (!isValidCoordinatePair(lat, lng)) {
      return NextResponse.json(
        { error: "INVALID_COORDINATES", message: "Valid latitude and longitude are required." },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const resolved = await reverseGeocodeCoordinatesServer(lat, lng);
    return NextResponse.json(resolved, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err: any) {
    console.error("[API /discover/reverse-geocode] error:", err);
    return NextResponse.json(
      { error: "REVERSE_GEOCODE_ERROR", message: err?.message || "Failed to detect area name." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
