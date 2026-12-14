import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import {
  resolvePrivateResidentialAddressServer,
  searchPlacesAutocompleteServer,
} from "@/lib/discovery/geo";

export const dynamic = "force-dynamic";

function cleanStr(v: unknown, maxLen = 140): string {
  return typeof v === "string" ? v.trim().slice(0, maxLen) : "";
}

export async function GET(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "discover_place_search",
      req,
      limit: 50,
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

    const sp = req.nextUrl.searchParams;
    const q = cleanStr(sp.get("q"), 140);
    const mode = sp.get("mode") === "building" ? "building" : "area";
    if (q.length < 2) {
      return NextResponse.json(
        { success: true, suggestions: [] },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const suggestions = await searchPlacesAutocompleteServer(q, mode);
    return NextResponse.json(
      { success: true, suggestions },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "PLACE_SEARCH_ERROR", suggestions: [] },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "discover_residential_resolve",
      req,
      limit: 30,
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
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
    }

    const houseFlat = cleanStr(body.houseFlat, 80);
    const building = cleanStr(body.building, 140);
    const street = cleanStr(body.street, 160);
    const area = cleanStr(body.area, 140);
    const landmark = cleanStr(body.landmark, 140);
    const postalCode = cleanStr(body.postalCode, 12);
    const city = cleanStr(body.city, 120);
    const district = cleanStr(body.district, 120);
    const state = cleanStr(body.state, 120);
    const country = cleanStr(body.country, 80) || "India";

    if (!area && !city && !postalCode && !building && !street) {
      return NextResponse.json(
        { error: "MISSING_FIELDS", message: "Please enter at least your area, city, or PIN code." },
        { status: 400 }
      );
    }

    const resolved = await resolvePrivateResidentialAddressServer({
      houseFlat,
      building,
      street,
      area,
      landmark,
      postalCode,
      city,
      district,
      state,
      country,
    });

    return NextResponse.json(
      {
        success: true,
        address: resolved,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "ADDRESS_RESOLVE_ERROR", message: "Unable to resolve address right now." },
      { status: 500 }
    );
  }
}
