import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser, resolveAuthorizedBusiness } from "@/lib/auth/serverAuth";

export const dynamic = "force-dynamic";

function pickPrimarySub(docs: any[]): any | null {
  if (!docs || docs.length === 0) return null;
  const score = (x: any) => {
    const st = String(x?.subscriptionStatus || x?.status || "").toUpperCase();
    if (st === "ACTIVE") return 5;
    if (st === "TRIALING" || st === "TRIAL") return 4;
    if (
      (st === "CANCELLED" || st === "HALTED" || st === "EXPIRED") &&
      (x?.trialEndAt || x?.trial_end_at || x?.paid_through_date || x?.razorpay_subscription_id)
    ) {
      return 3;
    }
    if (st === "CANCELLED" || st === "HALTED" || st === "EXPIRED") return 2;
    return 1;
  };
  const sorted = [...docs].sort((a, b) => {
    const da = typeof a.data === "function" ? a.data() : a;
    const dbData = typeof b.data === "function" ? b.data() : b;
    return (
      score(dbData) - score(da) ||
      String(dbData?.updated_at || dbData?.created_at || "").localeCompare(
        String(da?.updated_at || da?.created_at || "")
      )
    );
  });
  const top = sorted[0];
  return { id: top.id, ...(typeof top.data === "function" ? top.data() : top) };
}

/**
 * Authenticated Business Owner context loader.
 * Strictly returns ONLY the signed-in user's own user doc, business, subscription, and overview counts.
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
    const includeOverview = new URL(req.url).searchParams.get("includeOverview") === "1";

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

    const userData = userDoc?.exists ? { uid, ...userDoc.data() } : null;
    const business = businessDoc ? { id: businessDoc.id, ...businessDoc.data() } : null;

    let subscription: any = null;
    if (business?.id) {
      const subByBus = await db
        .collection("subscriptions")
        .where("business_id", "==", business.id)
        .get()
        .catch(() => ({ empty: true, docs: [] }));
      if (!subByBus.empty) subscription = pickPrimarySub(subByBus.docs);
    }
    if (!subscription) {
      const subByUid = await db
        .collection("subscriptions")
        .where("user_id", "==", uid)
        .get()
        .catch(() => ({ empty: true, docs: [] }));
      if (!subByUid.empty) subscription = pickPrimarySub(subByUid.docs);
    }
    if (!subscription && email) {
      const subByEmail = await db
        .collection("subscriptions")
        .where("user_email", "==", email)
        .get()
        .catch(() => ({ empty: true, docs: [] }));
      if (!subByEmail.empty) subscription = pickPrimarySub(subByEmail.docs);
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
      "landmark",
      "city",
      "state",
      "postal_code",
      "country",
      "latitude",
      "longitude",
      "slot_interval_minutes",
      "buffer_minutes",
      "min_advance_hours",
      "max_advance_days",
      "cancellation_notice_hours",
      "confirmation_mode",
      "publicBookingStatus",
      "max_customers_per_slot",
      "maxCustomersPerSlot",
    ]);

    const updates: Record<string, any> = {};
    for (const [k, v] of Object.entries(body.updates || {})) {
      if (allowedKeys.has(k)) {
        updates[k] = v;
      }
    }
    if (updates.max_customers_per_slot !== undefined) {
      const clamped = Math.min(100, Math.max(1, Math.floor(Number(updates.max_customers_per_slot) || 2)));
      updates.max_customers_per_slot = clamped;
      updates.maxCustomersPerSlot = clamped;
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
