import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { verifySuperAdminSession, logAdminAudit } from "@/lib/auth/superAdmin";
import { assessStoreCoordinateIntegrity, formatBusinessFullAddress } from "@/lib/discovery/geo";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifySuperAdminSession(req);
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: "Unauthorized: Super Admin access required." }, { status: 403 });
  }

  const { db } = getFirebaseAdmin();
  const [bizSnap, servicesSnap, reviewsSnap] = await Promise.all([
    db.collection("businesses").get(),
    db.collection("services").get(),
    db.collection("reviews").get().catch(() => ({ docs: [] })),
  ]);

  const activeServicesByBiz = new Map<string, number>();
  for (const d of servicesSnap.docs || []) {
    const s = d.data();
    if (s?.business_id && s?.is_active !== false) {
      activeServicesByBiz.set(s.business_id, (activeServicesByBiz.get(s.business_id) || 0) + 1);
    }
  }

  let visibleCount = 0;
  let hiddenCount = 0;
  let pendingCount = 0;
  let suspendedCount = 0;
  let missingLocationCount = 0;

  const businesses = (bizSnap.docs || []).map((d: any) => {
    const b = { id: d.id, ...d.data() };
    const coordCheck = assessStoreCoordinateIntegrity(b);
    const fullAddress = formatBusinessFullAddress(b);
    const serviceCount = activeServicesByBiz.get(b.id) || 0;
    const isSuspended =
      b.is_active === false ||
      String(b.verification_status || "").toLowerCase() === "suspended" ||
      String(b.public_profile_status || "").toLowerCase() === "suspended";
    const isPending = String(b.public_profile_status || "approved").toLowerCase() === "pending";
    const discoveryEnabled = b.discovery_enabled !== false;

    const exclusionReasons: string[] = [];
    if (isSuspended) exclusionReasons.push("Suspended or inactive account");
    if (!discoveryEnabled) exclusionReasons.push("Discovery disabled");
    if (serviceCount === 0) exclusionReasons.push("No active services");
    if (fullAddress.length < 2) exclusionReasons.push("Missing business address");
    if (!coordCheck.coordinatesVerified) exclusionReasons.push("Unverified/missing coordinates");

    const eligible = !isSuspended && discoveryEnabled && serviceCount > 0 && fullAddress.length >= 2;
    if (eligible) visibleCount++;
    else hiddenCount++;
    if (isPending) pendingCount++;
    if (isSuspended) suspendedCount++;
    if (!coordCheck.coordinatesVerified || fullAddress.length < 2) missingLocationCount++;

    return {
      id: b.id,
      name: b.name || b.businessName || "Unnamed",
      slug: b.slug || "",
      category: b.category || "General",
      address: fullAddress,
      city: b.city || "",
      state: b.state || "",
      postalCode: b.postal_code || b.pincode || "",
      coordinatesVerified: coordCheck.coordinatesVerified,
      discoveryEnabled,
      isActive: b.is_active !== false,
      publicProfileStatus: b.public_profile_status || "approved",
      averageRating: b.average_rating ?? null,
      totalReviews: b.total_reviews ?? 0,
      serviceCount,
      eligible,
      exclusionReasons,
      createdAt: b.created_at || b.createdAt || null,
    };
  });

  return NextResponse.json({
    stats: {
      totalRegistered: businesses.length,
      eligibleVisible: visibleCount,
      hiddenOrExcluded: hiddenCount,
      pendingProfiles: pendingCount,
      suspendedBusinesses: suspendedCount,
      missingOrUnverifiedLocation: missingLocationCount,
      totalGenuineReviews: (reviewsSnap.docs || []).length,
    },
    businesses,
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await verifySuperAdminSession(req);
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: "Unauthorized: Super Admin access required." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const businessId = String(body.businessId || "").trim();
  const action = String(body.action || "").trim();
  const reason = String(body.reason || "Admin update").trim().slice(0, 300);

  if (!businessId || !action) {
    return NextResponse.json({ error: "businessId and action are required." }, { status: 400 });
  }

  const { db } = getFirebaseAdmin();
  const ref = db.collection("businesses").doc(businessId);
  const snap = await ref.get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Business not found." }, { status: 404 });
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (action === "hide_discovery") {
    updates.discovery_enabled = false;
  } else if (action === "show_discovery") {
    updates.discovery_enabled = true;
  } else if (action === "suspend") {
    updates.is_active = false;
    updates.public_profile_status = "suspended";
  } else if (action === "restore") {
    updates.is_active = true;
    updates.public_profile_status = "approved";
  } else {
    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  }

  await ref.update(updates);
  await logAdminAudit({
    admin_uid: auth.uid || "super_admin",
    admin_email: auth.email || "super_admin",
    action: `discovery_${action}`,
    target_type: "business",
    outcome: "SUCCESS",
  }).catch(() => {});

  return NextResponse.json({ success: true, businessId, action, updates });
}
