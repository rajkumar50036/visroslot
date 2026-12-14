import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

function cleanStr(v: unknown, max = 120): string {
  if (typeof v !== "string") return "";
  return v.trim().slice(0, max);
}

export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    }

    const alertsSnap = await db
      .collection("discovery_area_alerts")
      .where("user_id", "==", authUser.uid)
      .get()
      .catch(() => ({ docs: [] }));

    const alerts = (alertsSnap.docs || [])
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .filter((a: any) => a.active !== false);

    // Check whether any active discoverable businesses registered AFTER any active alert in the same PIN/city
    let newStoresMatched: Array<{
      id: string;
      name: string;
      slug: string;
      category: string;
      city: string;
      postalCode: string | null;
      createdAt: string;
    }> = [];

    if (alerts.length > 0) {
      const bizSnap = await db.collection("businesses").get().catch(() => ({ docs: [] }));
      for (const bDoc of bizSnap.docs || []) {
        const b = { id: bDoc.id, ...bDoc.data() };
        if (b.is_active === false || b.discovery_enabled === false) continue;
        if (String(b.publicBookingStatus || "ACTIVE").toUpperCase() === "PAUSED") continue;
        if (b.is_demo === true) continue;

        const createdIso = String(b.created_at || b.createdAt || "");
        const createdMs = createdIso ? new Date(createdIso).getTime() : 0;
        if (!Number.isFinite(createdMs) || createdMs <= 0) continue;

        const bPostal = String(b.postal_code || b.pincode || "").trim();
        const bCity = String(b.city || "").trim().toLowerCase();

        const matchedAlert = alerts.find((al: any) => {
          const alertCreatedMs = al.created_at ? new Date(al.created_at).getTime() : 0;
          if (!Number.isFinite(alertCreatedMs) || createdMs < alertCreatedMs) return false;
          const alPostal = String(al.postal_code || "").trim();
          const alCity = String(al.city || "").trim().toLowerCase();
          if (alPostal && bPostal && alPostal === bPostal) return true;
          if (alCity && bCity && (bCity.includes(alCity) || alCity.includes(bCity))) return true;
          return false;
        });

        if (matchedAlert) {
          newStoresMatched.push({
            id: b.id,
            name: String(b.name || ""),
            slug: String(b.slug || ""),
            category: String(b.category || "Service"),
            city: String(b.city || ""),
            postalCode: bPostal || null,
            createdAt: createdIso,
          });
        }
      }
    }

    return NextResponse.json(
      {
        success: true,
        subscribed: alerts.length > 0,
        alerts: alerts.map((a: any) => ({
          id: a.id,
          postalCode: a.postal_code || null,
          area: a.area || null,
          city: a.city || null,
          state: a.state || null,
          category: a.category || "all",
          service: a.service || null,
          createdAt: a.created_at || null,
        })),
        newStoresMatched,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "ALERT_FETCH_FAILED", message: err?.message || "Unable to load area alerts." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "discover_area_alerts",
      req,
      limit: 20,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
    }

    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const postalCode = cleanStr(body?.postalCode, 12);
    const area = cleanStr(body?.area, 120);
    const city = cleanStr(body?.city, 80);
    const state = cleanStr(body?.state, 80);
    const category = cleanStr(body?.category, 60) || "all";
    const service = cleanStr(body?.service, 100);

    if (!postalCode && !city && !area) {
      return NextResponse.json(
        { error: "AREA_REQUIRED", message: "Detected PIN code, area, or city is required to set an alert." },
        { status: 400 }
      );
    }

    // Store strictly non-coordinate area/PIN metadata (never save raw customer GPS permanently)
    const docId = `area_${authUser.uid}_${(postalCode || city || area).replace(/[^a-zA-Z0-9]/g, "_").toLowerCase()}`;
    const nowIso = new Date().toISOString();

    await db.collection("discovery_area_alerts").doc(docId).set(
      {
        user_id: authUser.uid,
        email: authUser.email || null,
        postal_code: postalCode || null,
        area: area || null,
        city: city || null,
        state: state || null,
        category,
        service: service || null,
        active: true,
        created_at: nowIso,
        updated_at: nowIso,
      },
      { merge: true }
    );

    return NextResponse.json(
      {
        success: true,
        id: docId,
        postalCode: postalCode || null,
        area: area || null,
        city: city || null,
        state: state || null,
      },
      { status: 200, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "ALERT_SAVE_FAILED", message: err?.message || "Unable to save area alert." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const authUser = await resolveAuthenticatedUser(req, db);
    if (!authUser) {
      return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    }

    const alertsSnap = await db
      .collection("discovery_area_alerts")
      .where("user_id", "==", authUser.uid)
      .get()
      .catch(() => ({ docs: [] }));

    await Promise.all(
      (alertsSnap.docs || []).map((d: any) =>
        db.collection("discovery_area_alerts").doc(d.id).set({ active: false, updated_at: new Date().toISOString() }, { merge: true })
      )
    );

    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err: any) {
    return NextResponse.json(
      { error: "ALERT_DELETE_FAILED", message: err?.message || "Unable to remove area alert." },
      { status: 500 }
    );
  }
}
