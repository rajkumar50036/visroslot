import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { findNextConfirmedSlotForBusiness } from "@/lib/booking/slotAvailability";
import {
  buildDirectionsUrlForBusiness,
  formatBusinessFullAddress,
  resolveBusinessCoordinates,
} from "@/lib/discovery/geo";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "public_discover_store",
      req,
      limit: 60,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many store profile requests." },
        { status: 429 }
      );
    }

    const slug = String(req.nextUrl.searchParams.get("slug") || "").trim().toLowerCase();
    if (!slug) {
      return NextResponse.json({ error: "SLUG_REQUIRED", message: "Store slug is required." }, { status: 400 });
    }

    const { db, isConfigured } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json(
        {
          error: "AUTH_REQUIRED",
          message: "Sign in to discover more businesses offering this service near you.",
        },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    if (!db || !isConfigured) {
      return NextResponse.json({ error: "DB_UNAVAILABLE", message: "Store service unavailable." }, { status: 503 });
    }

    const bizSnap = await db.collection("businesses").where("slug", "==", slug).limit(1).get();
    if (bizSnap.empty) {
      return NextResponse.json({ error: "NOT_FOUND", message: "Store not found." }, { status: 404 });
    }

    const bDoc = bizSnap.docs[0];
    const b = { id: bDoc.id, ...bDoc.data() } as Record<string, any>;

    const verificationStatus = String(b.verification_status || "pending").toLowerCase();
    const publicProfileStatus = String(b.public_profile_status || "pending").toLowerCase();
    const isPaused = String(b.publicBookingStatus || "ACTIVE").toUpperCase() === "PAUSED";

    if (
      b.is_active === false ||
      b.is_demo === true ||
      b.id === "2715CnLUsE7SU6ylo9EU" ||
      slug === "demo-salon" ||
      isPaused ||
      b.discovery_enabled === false ||
      (b.public_profile_status !== undefined &&
        b.public_profile_status !== null &&
        publicProfileStatus !== "approved") ||
      verificationStatus === "suspended" ||
      verificationStatus === "rejected"
    ) {
      return NextResponse.json(
        { error: "UNAVAILABLE", message: "This store is not publicly listed for discovery." },
        { status: 404 }
      );
    }

    const [servicesSnap, hoursSnap, reviewsSnap] = await Promise.all([
      db.collection("services").where("business_id", "==", b.id).get().catch(() => ({ docs: [] })),
      db.collection("business_hours").where("business_id", "==", b.id).get().catch(() => ({ docs: [] })),
      db.collection("reviews").where("business_id", "==", b.id).get().catch(() => ({ docs: [] })),
    ]);

    const services = (servicesSnap.docs || [])
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .filter((s: any) => s.is_active !== false && Number.isFinite(Number(s.price)))
      .map((s: any) => ({
        id: s.id,
        name: String(s.name || "Service"),
        description: s.description || null,
        duration_minutes: Math.max(5, Number(s.duration_minutes || s.duration || 30)),
        price: Number(s.price),
        currency: String(s.currency || b.currency || "INR"),
        image_url: s.image_url || null,
      }))
      .sort((a: any, bSvc: any) => a.price - bSvc.price);

    if (services.length === 0) {
      return NextResponse.json(
        { error: "NO_ACTIVE_SERVICES", message: "This store currently has no active bookable services." },
        { status: 404 }
      );
    }

    const hours = (hoursSnap.docs || [])
      .map((d: any) => d.data())
      .sort((a: any, h: any) => Number(a.day_of_week) - Number(h.day_of_week));

    const reviews = (reviewsSnap.docs || [])
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .filter((r: any) => !String(r.id || "").startsWith("rev-demo-") && String(r.status || "").toUpperCase() === "PUBLISHED")
      .sort((a: any, r: any) => String(r.created_at || "").localeCompare(String(a.created_at || "")))
      .map((r: any) => ({
        id: r.id,
        customerName: r.customer_name || "Verified Customer",
        rating: Math.min(5, Math.max(1, Number(r.rating) || 5)),
        feedback: r.feedback || r.comment || null,
        serviceName: r.service_name || "Appointment",
        createdAt: r.created_at,
        verifiedBooking: Boolean(r.verified_booking !== false),
        ownerResponse: r.owner_response
          ? {
              responseText: r.owner_response.response_text,
              respondedAt: r.owner_response.responded_at,
            }
          : null,
      }));

    const totalReviews = reviews.length;
    const averageRating =
      totalReviews > 0
        ? Math.round((reviews.reduce((sum: number, r: any) => sum + r.rating, 0) / totalReviews) * 10) / 10
        : null;

    const coords = resolveBusinessCoordinates(b);
    const nextAvailableSlot = await findNextConfirmedSlotForBusiness(
      db,
      b,
      services[0]?.duration_minutes || 30,
      3
    ).catch(() => null);

    return NextResponse.json(
      {
        success: true,
        store: {
          id: b.id,
          name: b.name,
          slug: b.slug,
          category: b.category || "Service",
          description: b.description || null,
          logoUrl: b.logo_url || null,
          photos: Array.isArray(b.store_photos) ? b.store_photos : b.cover_image_url ? [b.cover_image_url] : [],
          verified: verificationStatus === "approved",
          verificationStatus,
          address: formatBusinessFullAddress(b),
          city: b.city || "",
          state: b.state || null,
          postalCode: b.postal_code || null,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
          directionsUrl: buildDirectionsUrlForBusiness(b),
          website: b.website || null,
          phone: b.phone || null,
          currencySymbol: b.currency_symbol || "₹",
          maxCustomersPerSlot: Number(b.max_customers_per_slot || b.maxCustomersPerSlot || 2),
          averageRating,
          totalReviews,
          nextAvailableSlot,
        },
        services,
        hours,
        reviews: reviews.slice(0, 20),
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (err: any) {
    console.error("[GET /api/discover/store Error]:", err?.message || err);
    return NextResponse.json(
      { error: "STORE_ERROR", message: "Unable to load store details." },
      { status: 500 }
    );
  }
}
