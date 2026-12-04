import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");

    if (!token) {
      return NextResponse.json({ error: "Management token required" }, { status: 400 });
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const apptQuery = await db
      .collection("appointments")
      .where("management_token", "==", token)
      .limit(1)
      .get();

    if (apptQuery.empty) {
      return NextResponse.json({ error: "Appointment not found or expired" }, { status: 404 });
    }

    const apptDoc = apptQuery.docs[0];
    const apptData: any = { id: apptDoc.id, ...apptDoc.data() };

    // Fetch business details
    let businessName = "Service Provider";
    let minAdvanceHours = 2;
    if (apptData.business_id) {
      const bDoc = await db.collection("businesses").doc(apptData.business_id).get();
      if (bDoc.exists) {
        const bData = bDoc.data() || {};
        businessName = bData.name || businessName;
        minAdvanceHours = Number(bData.cancellation_notice_hours || bData.min_advance_hours || 2);
      }
    }

    return NextResponse.json({
      success: true,
      appointment: {
        id: apptData.id,
        business_id: apptData.business_id,
        service_id: apptData.service_id,
        service_name: apptData.service_name,
        service_price: apptData.service_price,
        duration_minutes: apptData.duration_minutes || apptData.duration || 30,
        staff_id: apptData.staff_id || null,
        staff_name: apptData.staff_name || null,
        appointment_date: apptData.appointment_date,
        start_time: apptData.start_time,
        end_time: apptData.end_time,
        status: apptData.status,
        booking_reference: apptData.booking_reference,
        customer_name: apptData.customer_name,
        cancellation_notice_hours: minAdvanceHours,
      },
      businessName,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to load appointment" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "book_manage",
      req,
      limit: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many booking modification requests. Please wait." }, { status: 429 });
    }
    const body = await req.json();
    const { token, action, newDate, newStartTime, newEndTime } = body;

    if (!token) {
      return NextResponse.json({ error: "Management token required" }, { status: 400 });
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const apptQuery = await db
      .collection("appointments")
      .where("management_token", "==", token)
      .limit(1)
      .get();

    if (apptQuery.empty) {
      return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
    }

    const apptDoc = apptQuery.docs[0];
    const apptData: any = apptDoc.data() || {};
    const currentStatus = String(apptData.status || "").toUpperCase();

    if (currentStatus === "COMPLETED" || currentStatus === "CANCELLED") {
      return NextResponse.json(
        { error: `Completed or already cancelled appointments cannot be modified (${currentStatus}).` },
        { status: 400 }
      );
    }

    if (action === "cancel") {
      try {
        const bDoc = apptData.business_id
          ? await db.collection("businesses").doc(apptData.business_id).get()
          : null;
        const bData = bDoc?.exists ? bDoc.data() || {} : {};
        const minAdvanceHours = Number(bData.cancellation_notice_hours || bData.min_advance_hours || 2);
        const apptDt = new Date(
          `${apptData.appointment_date}T${String(apptData.start_time || "09:00").slice(0, 5)}:00+05:30`
        );
        const diffHours = (apptDt.getTime() - Date.now()) / (1000 * 60 * 60);
        if (diffHours < 0) {
          return NextResponse.json(
            { error: "Cannot cancel a past appointment." },
            { status: 400 }
          );
        }
        if (diffHours < minAdvanceHours) {
          return NextResponse.json(
            { error: `Cancellations require at least ${minAdvanceHours} hours advance notice.` },
            { status: 400 }
          );
        }
      } catch {}

      const nowIso = new Date().toISOString();
      await apptDoc.ref.update({
        status: "CANCELLED",
        cancelled_at: nowIso,
        updated_at: nowIso,
      });
      return NextResponse.json({ success: true, message: "Appointment cancelled successfully." });
    }

    if (action === "reschedule") {
      if (!newDate || !newStartTime || !newEndTime) {
        return NextResponse.json({ error: "New date and times required" }, { status: 400 });
      }

      const startTimeClean = String(newStartTime).length === 5 ? `${newStartTime}:00` : String(newStartTime);
      const endTimeClean = String(newEndTime).length === 5 ? `${newEndTime}:00` : String(newEndTime);
      const toMin = (t: string) => {
        const [h, m] = (t || "09:00").split(":").map(Number);
        return (h || 0) * 60 + (m || 0);
      };
      const nStart = toMin(startTimeClean);
      const nEnd = toMin(endTimeClean);

      const nowIso = new Date().toISOString();
      try {
        await db.runTransaction(async (tx: any) => {
          const lockRef = apptData.business_id
            ? db.collection("slot_locks").doc(`${apptData.business_id}_${newDate}`)
            : null;
          const lockSnap = lockRef ? await tx.get(lockRef) : null;

          if (apptData.business_id) {
            let q = db
              .collection("appointments")
              .where("business_id", "==", apptData.business_id)
              .where("appointment_date", "==", newDate);
            if (apptData.staff_id) {
              q = q.where("staff_id", "==", apptData.staff_id);
            }
            const snap = await tx.get(q);
            const clash = snap.docs.find((d: any) => {
              if (d.id === apptDoc.id) return false;
              const ex = d.data();
              const st = String(ex.status || "").toUpperCase();
              if (st === "CANCELLED" || st === "NO_SHOW") return false;
              const eStart = toMin(ex.start_time);
              const eEnd = ex.end_time ? toMin(ex.end_time) : eStart + 30;
              return nStart < eEnd && nEnd > eStart;
            });
            if (clash) {
              throw new Error("DOUBLE_BOOKING_CONFLICT");
            }
          }

          if (lockRef && lockSnap) {
            const prevSeq = lockSnap.exists ? Number(lockSnap.data()?.seq || 0) : 0;
            tx.set(lockRef, {
              business_id: apptData.business_id,
              appointment_date: newDate,
              seq: prevSeq + 1,
              updated_at: nowIso,
            });
          }

          tx.update(apptDoc.ref, {
            appointment_date: newDate,
            start_time: startTimeClean,
            end_time: endTimeClean,
            status: "CONFIRMED",
            rescheduled_at: nowIso,
            updated_at: nowIso,
          });
        });
      } catch (txErr: any) {
        if (txErr.message === "DOUBLE_BOOKING_CONFLICT") {
          return NextResponse.json(
            { error: "Selected slot overlaps another booking. Please pick a different time." },
            { status: 409 }
          );
        }
        throw txErr;
      }

      return NextResponse.json({ success: true, message: "Appointment rescheduled successfully." });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Operation failed" }, { status: 500 });
  }
}
