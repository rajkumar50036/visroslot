import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser, resolveAuthorizedBusiness } from "@/lib/auth/serverAuth";
import {
  verifyAndSyncBusinessPaymentState,
} from "@/lib/subscription/planEntitlements";
import { checkBusinessBookingQuota } from "@/lib/subscription/quota";
import {
  isValidCoordinatePair,
  resolveBusinessCoordinates,
  resolveOrGeocodeBusinessCoordinates,
  reverseGeocodeCoordinatesServer,
} from "@/lib/discovery/geo";
import { resolveGoogleMapsLinkServer } from "@/lib/location/googleMaps";

export const dynamic = "force-dynamic";

/**
 * Authenticated Business Owner context loader.
 * Strictly returns ONLY the signed-in user's own user doc, business, verified subscription,
 * plan entitlements, and optional overview counts.
 */
export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    const uid = authUser.uid;
    const email = authUser.email;
    const searchParams = new URL(req.url).searchParams;
    const includeOverview = searchParams.get("includeOverview") === "1";
    const verifyLive = searchParams.get("verify") === "1";

    const [userDoc, busByUid] = await Promise.all([
      db.collection("users").doc(uid).get().catch(() => null),
      db.collection("businesses").where("owner_id", "==", uid).limit(1).get().catch(() => ({ empty: true, docs: [] })),
    ]);

    let businessDoc: any = !busByUid.empty ? busByUid.docs[0] : null;
    if (!businessDoc) {
      const busByUidAlt = await db
        .collection("businesses")
        .where("ownerUid", "==", uid)
        .limit(1)
        .get()
        .catch(() => ({ empty: true, docs: [] }));
      if (!busByUidAlt.empty) businessDoc = busByUidAlt.docs[0];
    }
    if (!businessDoc && email) {
      const busByEmail = await db
        .collection("businesses")
        .where("owner_email", "==", email)
        .limit(1)
        .get()
        .catch(() => ({ empty: true, docs: [] }));
      if (!busByEmail.empty) businessDoc = busByEmail.docs[0];
    }

    const rawUserData = userDoc?.exists ? { uid, ...userDoc.data() } : null;
    const reconciled = await verifyAndSyncBusinessPaymentState({
      db,
      uid,
      userEmail: email,
      businessDoc,
      userData: rawUserData,
      syncRazorpayIfNeeded: verifyLive || Boolean(businessDoc),
    });

    const userData = reconciled.userData;
    const business = reconciled.business;
    const subscription = reconciled.subscription;
    const entitlements = reconciled.entitlements;

    let quotaSummary: {
      currentUsage: number;
      quota: number | "UNLIMITED";
      isQuotaReached: boolean;
    } | null = null;
    if (business?.id) {
      const qCheck = await checkBusinessBookingQuota(db, business.id).catch(() => null);
      if (qCheck) {
        quotaSummary = {
          currentUsage: qCheck.currentUsage,
          quota: qCheck.quota,
          isQuotaReached: qCheck.isQuotaReached,
        };
      }
    }

    let appointments: any[] | undefined;
    let hasServices: boolean | undefined;
    let hasStaff: boolean | undefined;
    if (includeOverview && business?.id) {
      const [apptsSnap, srvSnap, stSnap] = await Promise.all([
        db.collection("appointments").where("business_id", "==", business.id).get().catch(() => ({ docs: [] })),
        db.collection("services").where("business_id", "==", business.id).limit(1).get().catch(() => ({ empty: true })),
        db.collection("staff").where("business_id", "==", business.id).limit(1).get().catch(() => ({ empty: true })),
      ]);
      appointments = apptsSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
      hasServices = !srvSnap.empty;
      hasStaff = !stSnap.empty;
    }

    return NextResponse.json(
      {
        success: true,
        userData,
        business,
        subscription,
        entitlements,
        quotaSummary,
        ...(includeOverview ? { appointments, hasServices, hasStaff } : {}),
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "CONTEXT_ERROR", message: err.message || "Failed to load business context." },
      { status: 500 }
    );
  }
}

/**
 * Authenticated Business Owner settings update endpoint (fallback when client Firestore rules restrict direct writes).
 */
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    }

    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const authCheck = await resolveAuthorizedBusiness(req, db, {
      businessId: typeof body.businessId === "string" ? body.businessId : undefined,
    });
    if (!authCheck.authorized) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
    }

    const allowedKeys = new Set([
      "name",
      "slug",
      "category",
      "email",
      "phone",
      "description",
      "website",
      "timezone",
      "logo_url",
      "logoUrl",
      "google_maps_url",
      "googleMapsUrl",
      "address",
      "area",
      "landmark",
      "city",
      "district",
      "state",
      "postal_code",
      "country",
      "latitude",
      "longitude",
      "coordinate_verified",
      "coordinate_source",
      "servicesCompleted",
      "slot_interval_minutes",
      "buffer_minutes",
      "min_advance_hours",
      "max_advance_days",
      "cancellation_notice_hours",
      "confirmation_mode",
      "publicBookingStatus",
      "max_customers_per_slot",
      "maxCustomersPerSlot",
      "discovery_enabled",
      "cover_image_url",
      "store_photos",
      "searchable_service_categories",
    ]);

    const updates: Record<string, any> = {};
    for (const [k, v] of Object.entries(body.updates || {})) {
      if (allowedKeys.has(k)) {
        updates[k] = v;
      }
    }
    if (updates.discovery_enabled !== undefined) {
      updates.discovery_enabled = Boolean(updates.discovery_enabled);
    }
    if (updates.max_customers_per_slot !== undefined) {
      const clamped = Math.min(100, Math.max(1, Math.floor(Number(updates.max_customers_per_slot) || 2)));
      updates.max_customers_per_slot = clamped;
      updates.maxCustomersPerSlot = clamped;
    }

    // Resolve coordinates cleanly whether owner used GPS, Google Maps link (short or full), or Manual Address
    const hasExplicitCoords = isValidCoordinatePair(updates.latitude, updates.longitude);
    const mapUrlRaw = updates.google_maps_url || updates.googleMapsUrl;
    let parsedMapCoords = resolveBusinessCoordinates({
      google_maps_url: updates.google_maps_url,
      googleMapsUrl: updates.googleMapsUrl,
    });

    if (!hasExplicitCoords && !parsedMapCoords && mapUrlRaw) {
      const expanded = await resolveGoogleMapsLinkServer(mapUrlRaw);
      if (expanded.coords) {
        parsedMapCoords = expanded.coords;
      }
    }

    if (hasExplicitCoords) {
      updates.coordinate_verified = updates.coordinate_verified === false ? false : true;
      if (!updates.coordinate_source) updates.coordinate_source = "owner_gps";
    } else if (parsedMapCoords) {
      updates.latitude = parsedMapCoords.latitude;
      updates.longitude = parsedMapCoords.longitude;
      updates.coordinate_verified = true;
      updates.coordinate_source = "google_maps_pin";
      if (!updates.area || !updates.city || !updates.district || !updates.postal_code || !updates.state) {
        const rev = await reverseGeocodeCoordinatesServer(
          parsedMapCoords.latitude,
          parsedMapCoords.longitude
        ).catch(() => null);
        if (rev) {
          if (!updates.area && rev.area) updates.area = rev.area;
          if (!updates.city && rev.city) updates.city = rev.city;
          if (!updates.district && rev.district) updates.district = rev.district;
          if (!updates.state && rev.state) updates.state = rev.state;
          if (!updates.postal_code && rev.postalCode) updates.postal_code = rev.postalCode;
          if (!updates.address && (rev.area || rev.city)) {
            updates.address = [rev.area, rev.city].filter(Boolean).join(", ");
          }
        }
      }
    } else if (updates.address || updates.area || updates.city || updates.district || updates.postal_code) {
      const geocoded = await resolveOrGeocodeBusinessCoordinates({
        ...updates,
        address: [updates.address, updates.area, updates.district].filter(Boolean).join(", "),
      }).catch(() => null);
      if (geocoded) {
        updates.latitude = geocoded.latitude;
        updates.longitude = geocoded.longitude;
        updates.coordinate_verified = true;
        updates.coordinate_source = "address_geocode";
        const rev = await reverseGeocodeCoordinatesServer(geocoded.latitude, geocoded.longitude).catch(() => null);
        if (rev) {
          if (!updates.area && rev.area) updates.area = rev.area;
          if (!updates.city && rev.city) updates.city = rev.city;
          if (!updates.district && rev.district) updates.district = rev.district;
          if (!updates.state && rev.state) updates.state = rev.state;
          if (!updates.postal_code && rev.postalCode) updates.postal_code = rev.postalCode;
        }
      } else {
        updates.coordinate_verified = false;
        updates.coordinate_source = "unverified_address";
      }
    }

    const nowIso = new Date().toISOString();
    updates.updated_at = nowIso;
    updates.updatedAt = nowIso;

    await db.collection("businesses").doc(authCheck.businessId).update(updates);

    return NextResponse.json({
      success: true,
      businessId: authCheck.businessId,
      updates,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "SETTINGS_UPDATE_FAILED", message: err.message || "Failed to update business settings." },
      { status: 500 }
    );
  }
}
