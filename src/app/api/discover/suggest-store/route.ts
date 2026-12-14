import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

function normalizeToken(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "discover_suggest_store",
      req,
      limit: 10,
      windowSeconds: 600,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          message: "You have submitted several suggestions recently. Please wait a few minutes.",
        },
        { status: 429 }
      );
    }

    const { db, isConfigured } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json(
        {
          error: "AUTH_REQUIRED",
          message: "Please sign in to submit a store suggestion.",
        },
        { status: 401 }
      );
    }

    if (!db || !isConfigured) {
      return NextResponse.json(
        { error: "DB_UNAVAILABLE", message: "Suggestion service is temporarily unavailable." },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "INVALID_PAYLOAD", message: "Invalid suggestion payload." },
        { status: 400 }
      );
    }

    const businessName = String(body.businessName || "").trim();
    const category = String(body.category || "").trim();
    const address = String(body.address || "").trim();
    const area = String(body.area || "").trim();
    const mapLocation = body.mapLocation ? String(body.mapLocation).trim().slice(0, 400) : null;
    const contactDetails = body.contactDetails
      ? String(body.contactDetails).trim().slice(0, 200)
      : null;
    const socialOrWebsite = body.socialOrWebsite
      ? String(body.socialOrWebsite).trim().slice(0, 300)
      : null;

    if (businessName.length < 2 || businessName.length > 140) {
      return NextResponse.json(
        { error: "INVALID_NAME", message: "Please enter a valid business name." },
        { status: 400 }
      );
    }
    if (!category || category.length > 80) {
      return NextResponse.json(
        { error: "INVALID_CATEGORY", message: "Please select a business category." },
        { status: 400 }
      );
    }
    if (address.length < 3 || address.length > 260) {
      return NextResponse.json(
        { error: "INVALID_ADDRESS", message: "Please enter the business address." },
        { status: 400 }
      );
    }
    if (area.length < 2 || area.length > 120) {
      return NextResponse.json(
        { error: "INVALID_AREA", message: "Please enter the area or locality." },
        { status: 400 }
      );
    }

    const targetNameKey = normalizeToken(businessName);
    const targetAreaKey = normalizeToken(area);

    // Duplicate prevention against existing VISROSLOT businesses & existing suggestions
    const [existingBizSnap, existingSugSnap] = await Promise.all([
      db.collection("businesses").get().catch(() => ({ docs: [] })),
      db.collection("store_suggestions").get().catch(() => ({ docs: [] })),
    ]);

    for (const d of existingBizSnap.docs || []) {
      const b = d.data();
      if (!b || b.is_demo === true) continue;
      const bNameKey = normalizeToken(String(b.name || ""));
      const bLocKey = normalizeToken([b.address, b.city].filter(Boolean).join(" "));
      if (bNameKey === targetNameKey && (!targetAreaKey || bLocKey.includes(targetAreaKey))) {
        return NextResponse.json(
          {
            error: "ALREADY_REGISTERED",
            message:
              "A business with this name in this area is already registered on VISROSLOT.",
          },
          { status: 409 }
        );
      }
    }

    for (const d of existingSugSnap.docs || []) {
      const s = d.data();
      if (!s) continue;
      const sNameKey = normalizeToken(String(s.business_name || ""));
      const sAreaKey = normalizeToken(String(s.area || ""));
      if (sNameKey === targetNameKey && sAreaKey === targetAreaKey && s.status !== "rejected") {
        return NextResponse.json(
          {
            error: "DUPLICATE_SUGGESTION",
            message:
              "This store has already been suggested for this area and is under review.",
          },
          { status: 409 }
        );
      }
    }

    const suggestionId = `sug_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const nowIso = new Date().toISOString();

    await db.collection("store_suggestions").doc(suggestionId).set({
      id: suggestionId,
      business_name: businessName,
      category,
      address,
      area,
      map_location: mapLocation,
      contact_details: contactDetails,
      social_or_website: socialOrWebsite,
      status: "pending_review",
      submitted_by_uid: authUser.uid,
      submitted_by_email: authUser.email || null,
      created_at: nowIso,
      updated_at: nowIso,
    });

    return NextResponse.json(
      {
        success: true,
        suggestionId,
        status: "pending_review",
        message:
          "Suggestion received for admin review. Store listings are published only after verification and owner permission.",
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[POST /api/discover/suggest-store Error]:", err?.message || err);
    return NextResponse.json(
      { error: "SUGGEST_ERROR", message: "Could not submit your store suggestion." },
      { status: 500 }
    );
  }
}
