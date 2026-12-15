import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { DiscoverySortMode, queryEligibleStores } from "@/lib/discovery/engine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "public_discover",
      req,
      limit: 80,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many discovery requests. Please wait a moment." },
        { status: 429 }
      );
    }

    const { db } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json(
        { error: "AUTH_REQUIRED", message: "Customer login is required for discovery." },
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

    const sp = req.nextUrl.searchParams;
    const rawLat = sp.get("lat");
    const rawLng = sp.get("lng");
    const lat = rawLat !== null && rawLat !== "" ? Number(rawLat) : null;
    const lng = rawLng !== null && rawLng !== "" ? Number(rawLng) : null;
    const rawRadius = sp.get("radiusKm");
    const radiusKm = rawRadius !== null && rawRadius !== "" ? Number(rawRadius) : null;
    const rawMaxPrice = sp.get("maxPrice");
    const maxPrice = rawMaxPrice !== null && rawMaxPrice !== "" ? Number(rawMaxPrice) : null;

    const rawSort = (sp.get("sort") || "recommended").toLowerCase();
    const sort: DiscoverySortMode =
      rawSort === "nearest" || rawSort === "price_low" || rawSort === "rating_high"
        ? rawSort
        : "recommended";

    const result = await queryEligibleStores({
      lat: Number.isFinite(lat as number) ? lat : null,
      lng: Number.isFinite(lng as number) ? lng : null,
      city: sp.get("city"),
      area: sp.get("area"),
      district: sp.get("district"),
      state: sp.get("state"),
      postalCode: sp.get("postalCode"),
      q: sp.get("q"),
      category: sp.get("category"),
      service: sp.get("service"),
      radiusKm: Number.isFinite(radiusKm as number) ? radiusKm : null,
      autoExpand: sp.get("autoExpand") === "1" || sp.get("autoExpand") === "true",
      sort,
      verifiedOnly: sp.get("verifiedOnly") === "1" || sp.get("verifiedOnly") === "true",
      availableOnly: sp.get("availableOnly") === "1" || sp.get("availableOnly") === "true",
      maxPrice: Number.isFinite(maxPrice as number) ? maxPrice : null,
      excludeBusinessId: sp.get("fromId"),
      excludeSlug: sp.get("fromSlug"),
      page: Number(sp.get("page") || 1),
      limit: Number(sp.get("limit") || 4),
    });

    return NextResponse.json(
      {
        success: true,
        ...result,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (err: any) {
    console.error("[GET /api/discover Error]:", err?.message || err);
    return NextResponse.json(
      { error: "DISCOVERY_ERROR", message: "Unable to load nearby businesses right now." },
      { status: 500 }
    );
  }
}
