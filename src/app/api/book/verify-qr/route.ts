import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusiness } from "@/lib/auth/serverAuth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("token")?.trim();
    if (!token) {
      return NextResponse.json({ error: "MISSING_TOKEN" }, { status: 400 });
    }

    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const snap = await db
      .collection("appointments")
      .where("management_token", "==", token)
      .limit(1)
      .get();

    if (snap.empty) {
      return NextResponse.json({ error: "APPOINTMENT_NOT_FOUND" }, { status: 404 });
    }

    const doc = snap.docs[0];
    const data = doc.data() as any;

    let businessName = data.business_name || "VISROSLOT Store";
    if (data.business_id) {
      const bDoc = await db.collection("businesses").doc(data.business_id).get();
      if (bDoc.exists) {
        businessName = (bDoc.data() as any)?.name || businessName;
      }
    }

    return NextResponse.json({
      appointment: {
        id: doc.id,
        booking_reference: data.booking_reference || doc.id.slice(0, 8).toUpperCase(),
        status: data.status || "CONFIRMED",
        appointment_date: data.appointment_date || "",
        start_time: data.start_time || "",
        service_name: data.service_name || "Service",
        business_name: businessName,
        checked_in_at: data.checked_in_at || null,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: "VERIFY_FAILED", message: err?.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const auth = await resolveAuthorizedBusiness(db, req);
    if (!auth.authorized || !auth.businessId) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const token = String(body?.token || "").trim();
    if (!token) {
      return NextResponse.json({ error: "MISSING_TOKEN" }, { status: 400 });
    }

    const snap = await db
      .collection("appointments")
      .where("management_token", "==", token)
      .limit(1)
      .get();

    if (snap.empty) {
      return NextResponse.json({ error: "APPOINTMENT_NOT_FOUND" }, { status: 404 });
    }

    const doc = snap.docs[0];
    const data = doc.data() as any;

    if (data.business_id !== auth.businessId) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    if (data.status === "CANCELLED") {
      return NextResponse.json({ error: "APPOINTMENT_CANCELLED", message: "Cannot check in a cancelled appointment." }, { status: 400 });
    }

    if (data.checked_in_at || data.status === "COMPLETED") {
      return NextResponse.json({ error: "ALREADY_CHECKED_IN", message: "This QR code has already been checked in." }, { status: 409 });
    }

    const nowIso = new Date().toISOString();
    await doc.ref.update({
      checked_in_at: nowIso,
      status: "COMPLETED",
      updated_at: nowIso,
    });

    return NextResponse.json({
      success: true,
      checked_in_at: nowIso,
      status: "COMPLETED",
    });
  } catch (err: any) {
    return NextResponse.json({ error: "CHECKIN_FAILED", message: err?.message }, { status: 500 });
  }
}
