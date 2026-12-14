import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { resolveGoogleMapsLinkServer } from "@/lib/location/googleMaps";
import { reverseGeocodeCoordinatesServer } from "@/lib/discovery/geo";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "resolve_maps_link",
      req,
      limit: 25,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
    }

    const { db } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const url = typeof body?.url === "string" ? body.url.trim() : "";
    if (!url) {
      return NextResponse.json({ error: "INVALID_URL" }, { status: 400 });
    }

    const expanded = await resolveGoogleMapsLinkServer(url);
    if (!expanded.resolvedUrl) {
      return NextResponse.json({ error: "INVALID_GOOGLE_MAPS_URL" }, { status: 400 });
    }

    let addressDetails: Awaited<ReturnType<typeof reverseGeocodeCoordinatesServer>> | null = null;
    if (expanded.coords) {
      addressDetails = await reverseGeocodeCoordinatesServer(
        expanded.coords.latitude,
        expanded.coords.longitude
      ).catch(() => null);
    }

    return NextResponse.json(
      {
        success: true,
        resolvedUrl: expanded.resolvedUrl,
        coords: expanded.coords,
        placeHint: expanded.placeHint,
        address: addressDetails?.area || expanded.placeHint || null,
        city: addressDetails?.city || null,
        state: addressDetails?.state || null,
        postalCode: addressDetails?.postalCode || null,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "RESOLVE_FAILED", message: err?.message || "Could not inspect Google Maps link." },
      { status: 500 }
    );
  }
}
