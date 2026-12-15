import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { searchPlacesAutocompleteServer } from "@/lib/discovery/geo";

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
    const authRecord = authUser as unknown as Record<string, unknown>;
    const roleLower = String(authRecord.role || "").toLowerCase();
    if (roleLower === "owner" || roleLower === "business" || Boolean(authRecord.businessId)) {
      return NextResponse.json({ error: "OWNER_FORBIDDEN" }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const q = cleanStr(sp.get("q"), 140);
    if (q.length < 2) {
      return NextResponse.json(
        { success: true, suggestions: [] },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const suggestions = await searchPlacesAutocompleteServer(q, "area");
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
