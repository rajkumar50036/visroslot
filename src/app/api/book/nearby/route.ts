import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { isValidCoordinatePair, resolveBusinessCoordinates } from "@/lib/discovery/geo";
import { queryEligibleStores } from "@/lib/discovery/engine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "book_nearby_stores",
      req,
      limit: 60,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many nearby requests." },
        { status: 429 }
      );
    }

    const { db, isConfigured } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json(
        {
          error: "AUTH_REQUIRED",
          message: "Sign in to discover more businesses offering this service near you.",
          stores: [],
          totalMatching: 0,
          hasMore: false,
        },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const sp = req.nextUrl.searchParams;
    const businessIdParam = String(sp.get("businessId") || "").trim();
    const slugParam = String(sp.get("slug") || "").trim().toLowerCase();
    const serviceNameParam = String(sp.get("serviceName") || "").trim();
    const page = Math.max(1, Number(sp.get("page") || 1));
    const limit = Math.min(12, Math.max(1, Number(sp.get("limit") || 4)));
    const radiusKm = Math.min(50, Math.max(1, Number(sp.get("radiusKm") || 15)));

    if (!businessIdParam && !slugParam) {
      return NextResponse.json({ stores: [], totalMatching: 0, page, limit, hasMore: false });
    }

    if (!db || !isConfigured) {
      return NextResponse.json({ stores: [], totalMatching: 0, page, limit, hasMore: false });
    }

    let refBiz: Record<string, any> | null = null;
    if (businessIdParam) {
      const snap = await db.collection("businesses").doc(businessIdParam).get().catch(() => null);
      if (snap?.exists) refBiz = { id: snap.id, ...snap.data() };
    } else if (slugParam) {
      const snap = await db.collection("businesses").where("slug", "==", slugParam).limit(1).get().catch(() => ({ empty: true, docs: [] } as any));
      if (!snap.empty) refBiz = { id: snap.docs[0].id, ...snap.docs[0].data() };
    }

    if (!refBiz) {
      return NextResponse.json({ stores: [], totalMatching: 0, page, limit, hasMore: false });
    }

    // Use customer-provided coordinates if supplied, else default to current booking business's coordinates
    const rawCustomerLat = sp.get("lat");
    const rawCustomerLng = sp.get("lng");
    const hasOverrideCoords = isValidCoordinatePair(rawCustomerLat, rawCustomerLng);
    const bizCoords = resolveBusinessCoordinates(refBiz);

    const refLat = hasOverrideCoords ? Number(rawCustomerLat) : bizCoords?.latitude ?? null;
    const refLng = hasOverrideCoords ? Number(rawCustomerLng) : bizCoords?.longitude ?? null;

    // Rule 7: Never return distance-based nearby recommendations without valid coordinates
    if (!isValidCoordinatePair(refLat, refLng)) {
      return NextResponse.json({ stores: [], totalMatching: 0, page, limit, hasMore: false });
    }

    const result = await queryEligibleStores({
      lat: refLat,
      lng: refLng,
      category: refBiz.category || null,
      service: serviceNameParam || null,
      radiusKm,
      sort: "recommended",
      page,
      limit,
      excludeBusinessId: refBiz.id,
      excludeSlug: refBiz.slug,
      requireCoordinates: true,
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
    console.error("[GET /api/book/nearby Error]:", err?.message || err);
    return NextResponse.json({ stores: [], totalMatching: 0, page: 1, limit: 4, hasMore: false });
  }
}
