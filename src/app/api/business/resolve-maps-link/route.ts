import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { resolveGoogleMapsLinkServer } from "@/lib/location/googleMaps";
import {
  resolveOrGeocodeBusinessCoordinates,
  reverseGeocodeCoordinatesServer,
} from "@/lib/discovery/geo";

export const dynamic = "force-dynamic";

function strField(val: unknown, maxLen = 160): string {
  return typeof val === "string" ? val.trim().slice(0, maxLen) : "";
}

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
    const mode = body?.mode === "manual" ? "manual" : "map_link";

    if (mode === "manual") {
      const address = strField(body?.address, 260);
      const area = strField(body?.area, 160);
      const postalCode = strField(body?.postalCode || body?.postal_code, 12);
      const city = strField(body?.city, 120);
      const district = strField(body?.district, 120);
      const state = strField(body?.state, 120);
      const country = strField(body?.country, 80) || "India";

      if (!address && !area && !city && !postalCode) {
        return NextResponse.json(
          { error: "INVALID_ADDRESS", message: "Please enter street, area, PIN code, or city." },
          { status: 400 }
        );
      }

      const fullQueryAddress = [address, area, district].filter(Boolean).join(", ");
      const coords = await resolveOrGeocodeBusinessCoordinates({
        address: fullQueryAddress || city || postalCode,
        city,
        state,
        postal_code: postalCode,
      });

      if (!coords) {
        return NextResponse.json(
          {
            success: false,
            verified: false,
            message:
              "We could not verify this address on the map yet. Please check the street, area, PIN code, and city.",
          },
          { status: 200, headers: { "Cache-Control": "private, no-store" } }
        );
      }

      const rev = await reverseGeocodeCoordinatesServer(coords.latitude, coords.longitude).catch(() => null);
      const resolvedArea = area || rev?.area || null;
      const resolvedCity = city || rev?.city || null;
      const resolvedDistrict = district || rev?.district || null;
      const resolvedState = state || rev?.state || null;
      const resolvedPostal = postalCode || rev?.postalCode || null;
      const resolvedCountry = country || rev?.country || "India";

      const formattedAddress = [
        address || resolvedArea,
        address && resolvedArea && !address.toLowerCase().includes(resolvedArea.toLowerCase()) ? resolvedArea : null,
        resolvedCity,
        resolvedDistrict && resolvedDistrict !== resolvedCity ? resolvedDistrict : null,
        resolvedState,
        resolvedPostal,
        resolvedCountry,
      ]
        .filter(Boolean)
        .join(", ");

      return NextResponse.json(
        {
          success: true,
          verified: true,
          coords,
          formattedAddress,
          address: address || rev?.area || "",
          area: resolvedArea,
          city: resolvedCity,
          district: resolvedDistrict,
          state: resolvedState,
          postalCode: resolvedPostal,
          country: resolvedCountry,
        },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const url = strField(body?.url, 1000);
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

    const resolvedAddress = addressDetails?.area || expanded.placeHint || null;
    const formattedAddress = [
      resolvedAddress,
      addressDetails?.city,
      addressDetails?.district && addressDetails.district !== addressDetails.city
        ? addressDetails.district
        : null,
      addressDetails?.state,
      addressDetails?.postalCode,
      addressDetails?.country || "India",
    ]
      .filter(Boolean)
      .join(", ");

    return NextResponse.json(
      {
        success: true,
        verified: Boolean(expanded.coords),
        resolvedUrl: expanded.resolvedUrl,
        coords: expanded.coords,
        placeHint: expanded.placeHint,
        formattedAddress: formattedAddress || expanded.placeHint || "Verified Google Maps Pin",
        address: resolvedAddress,
        area: addressDetails?.area || null,
        city: addressDetails?.city || null,
        district: addressDetails?.district || null,
        state: addressDetails?.state || null,
        postalCode: addressDetails?.postalCode || null,
        country: addressDetails?.country || "India",
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "RESOLVE_FAILED", message: err?.message || "Could not verify business location." },
      { status: 500 }
    );
  }
}
