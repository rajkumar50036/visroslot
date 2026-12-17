import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";

export const dynamic = "force-dynamic";

async function verifyStaffOwnership(req: NextRequest, staffId: string, db: any) {
  const user = await resolveAuthenticatedUser(req, db);
  if (!user) return { authorized: false, error: "UNAUTHORIZED", status: 401 };

  const staffDoc = await db.collection("staff").doc(staffId).get();
  if (!staffDoc.exists) return { authorized: false, error: "STAFF_NOT_FOUND", status: 404 };

  const staffData = staffDoc.data();
  const businessId = staffData?.business_id;

  const busDoc = await db.collection("businesses").doc(businessId).get();
  if (!busDoc.exists) return { authorized: false, error: "BUSINESS_NOT_FOUND", status: 404 };

  const bData = busDoc.data();
  const isOwner =
    user.isPlatformOwner ||
    bData?.owner_id === user.uid ||
    bData?.ownerUid === user.uid ||
    (user.email && bData?.owner_email && String(bData.owner_email).toLowerCase().trim() === user.email);

  if (!isOwner) return { authorized: false, error: "FORBIDDEN", status: 403 };

  return { authorized: true, staffDoc, staffData, businessId, userId: user.uid };
}

// PATCH: Update staff member
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { id } = params;
    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const authCheck = await verifyStaffOwnership(req, id, db);
    if (!authCheck.authorized) return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });

    const { staffDoc, userId } = authCheck;
    const body = await req.json().catch(() => null);
    if (!body) return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });

    const nowIso = new Date().toISOString();
    const updatePayload: any = { updated_at: nowIso };

    if (body.name && typeof body.name === "string") updatePayload.name = body.name.trim();
    if (body.user_id !== undefined) updatePayload.user_id = typeof body.user_id === "string" && body.user_id.trim() ? body.user_id.trim() : null;
    if (body.email !== undefined) updatePayload.email = (body.email || "").trim().toLowerCase();
    if (body.phone !== undefined) updatePayload.phone = (body.phone || "").trim();
    if (body.role !== undefined) updatePayload.role = (body.role || "Specialist").trim();
    if (body.is_active !== undefined) updatePayload.is_active = Boolean(body.is_active);
    if (body.weekly_hours !== undefined && typeof body.weekly_hours === "object" && body.weekly_hours !== null) {
      updatePayload.weekly_hours = body.weekly_hours;
    }
    if (Array.isArray(body.breaks)) updatePayload.breaks = body.breaks;
    if (Array.isArray(body.leave_dates)) {
      updatePayload.leave_dates = body.leave_dates.filter((d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d));
    }
    if (Array.isArray(body.partial_leaves)) updatePayload.partial_leaves = body.partial_leaves;
    if (Array.isArray(body.unavailable_periods)) updatePayload.unavailable_periods = body.unavailable_periods;
    if (Array.isArray(body.service_ids)) {
      updatePayload.service_ids = body.service_ids.filter((id: unknown) => typeof id === "string" && id.trim().length > 0);
    }
    if (body.permissions && typeof body.permissions === "object") {
      updatePayload.permissions = {
        can_view_customers: body.permissions.can_view_customers !== false,
        can_view_all_notes: body.permissions.can_view_all_notes !== false,
        can_add_notes: body.permissions.can_add_notes !== false,
        can_edit_own_notes: body.permissions.can_edit_own_notes !== false,
        can_view_restricted_notes: body.permissions.can_view_restricted_notes === true,
        can_manage_merges: body.permissions.can_manage_merges === true,
      };
    }

    await staffDoc.ref.update(updatePayload);

    await db.collection("admin_audit_logs").add({
      admin_uid: userId,
      action: "STAFF_UPDATED",
      target_record: id,
      target_type: "business",
      outcome: "SUCCESS",
      metadata: updatePayload,
      created_at: nowIso,
    }).catch(() => {});

    return NextResponse.json({ success: true, message: "Staff record updated successfully." });
  } catch (err: any) {
    console.error("[Staff PATCH Error]:", err);
    return NextResponse.json({ error: "SERVER_ERROR", message: err.message }, { status: 500 });
  }
}

// DELETE: Remove staff member
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { id } = params;
    const { db } = getFirebaseAdmin();
    if (!db) return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });

    const authCheck = await verifyStaffOwnership(req, id, db);
    if (!authCheck.authorized) return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });

    const { staffDoc, userId, staffData } = authCheck;
    await staffDoc.ref.delete();

    await db.collection("admin_audit_logs").add({
      admin_uid: userId,
      action: "STAFF_DELETED",
      target_record: id,
      target_type: "business",
      outcome: "SUCCESS",
      metadata: { deletedStaffName: staffData?.name },
      created_at: new Date().toISOString(),
    }).catch(() => {});

    return NextResponse.json({ success: true, message: "Staff record deleted successfully." });
  } catch (err: any) {
    console.error("[Staff DELETE Error]:", err);
    return NextResponse.json({ error: "SERVER_ERROR", message: err.message }, { status: 500 });
  }
}
