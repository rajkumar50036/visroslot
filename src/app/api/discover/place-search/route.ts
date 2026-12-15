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

    // Public place-search for discovery (works for both guests and logged-in users)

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
