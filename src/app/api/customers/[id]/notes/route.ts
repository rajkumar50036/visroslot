import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusinessMember } from "@/lib/auth/serverAuth";
import { checkBusinessPremiumAccess } from "@/lib/subscription/planEntitlements";
import { stripDangerousMarkup } from "@/lib/privacy/dpdpEngine";

export const dynamic = "force-dynamic";

async function loadAuthorizedCustomerForNotes(
  req: NextRequest,
  customerId: string,
  businessIdHint?: string | null
) {
  const { db } = getFirebaseAdmin();
  if (!db) {
    return { ok: false as const, status: 503, error: "DB_UNAVAILABLE" };
  }

  const authCheck = await resolveAuthorizedBusinessMember(req, db, {
    businessId: businessIdHint || undefined,
  });
  if (!authCheck.authorized) {
    return { ok: false as const, status: authCheck.status, error: authCheck.error };
  }

  const prem = await checkBusinessPremiumAccess(db, authCheck.businessId);
  if (!prem.allowed) {
    return {
      ok: false as const,
      status: 403,
      error: "PREMIUM_PLAN_REQUIRED",
      message:
        prem.reason ||
        "Private customer notes are a Premium CRM feature (₹999/month). Upgrade to unlock.",
    };
  }

  const custDoc = await db.collection("customers").doc(customerId).get();
  if (!custDoc.exists) {
    return { ok: false as const, status: 404, error: "CUSTOMER_NOT_FOUND" };
  }

  const custData = custDoc.data() || {};
  if (custData.business_id !== authCheck.businessId) {
    return { ok: false as const, status: 403, error: "FORBIDDEN" };
  }

  return { ok: true as const, db, authCheck, custDoc, custData };
}

// GET: List authorized Staff Private Notes + change audit trail
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { searchParams } = new URL(req.url);
    const ctx = await loadAuthorizedCustomerForNotes(
      req,
      params.id,
      searchParams.get("businessId")
    );
    if (!ctx.ok) {
      return NextResponse.json(
        { error: ctx.error, ...(ctx.message ? { message: ctx.message, upgradeUrl: "/app/subscription?plan=business" } : {}) },
        { status: ctx.status }
      );
    }

    const { db, authCheck } = ctx;
    if (
      authCheck.memberRole !== "OWNER" &&
      (!authCheck.permissions.can_view_customers || !authCheck.permissions.can_view_all_notes)
    ) {
      return NextResponse.json(
        { error: "NOTES_FORBIDDEN", message: "You are not authorized to view customer private notes." },
        { status: 403 }
      );
    }

    const [notesSnap, auditsSnap] = await Promise.all([
      db
        .collection("customer_notes")
        .where("business_id", "==", authCheck.businessId)
        .where("customer_id", "==", params.id)
        .get(),
      db
        .collection("customer_note_audits")
        .where("business_id", "==", authCheck.businessId)
        .where("customer_id", "==", params.id)
        .get()
        .catch(() => ({ docs: [] })),
    ]);

    const canSeeRestricted =
      authCheck.memberRole === "OWNER" || authCheck.permissions.can_view_restricted_notes;

    const visibleNotes = notesSnap.docs
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .filter((n: any) => !n.is_deleted)
      .filter((n: any) => canSeeRestricted || n.visibility !== "OWNER_ONLY")
      .map((n: any) => ({
        ...n,
        canEdit:
          authCheck.memberRole === "OWNER" ||
          (authCheck.permissions.can_edit_own_notes && n.author_uid === authCheck.user.uid),
      }))
      .sort((a: any, b: any) =>
        String(b.updated_at || b.created_at || "").localeCompare(
          String(a.updated_at || a.created_at || "")
        )
      );

    const visibleNoteIds = new Set(visibleNotes.map((n: any) => n.id));
    const audits = (auditsSnap.docs || [])
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .filter((a: any) => visibleNoteIds.has(a.note_id))
      .sort((a: any, b: any) =>
        String(b.created_at || "").localeCompare(String(a.created_at || ""))
      );

    return NextResponse.json({
      success: true,
      notes: visibleNotes,
      audits,
      memberRole: authCheck.memberRole,
      permissions: authCheck.permissions,
    });
  } catch (err: any) {
    console.error("[Customer Notes GET Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to load notes" }, { status: 500 });
  }
}

// POST: Create a new private staff note + audit history record
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body.content !== "string") {
      return NextResponse.json({ error: "NOTE_CONTENT_REQUIRED" }, { status: 400 });
    }

    const ctx = await loadAuthorizedCustomerForNotes(
      req,
      params.id,
      typeof body.businessId === "string" ? body.businessId : undefined
    );
    if (!ctx.ok) {
      return NextResponse.json(
        { error: ctx.error, ...(ctx.message ? { message: ctx.message, upgradeUrl: "/app/subscription?plan=business" } : {}) },
        { status: ctx.status }
      );
    }

    const { db, authCheck } = ctx;
    if (authCheck.memberRole !== "OWNER" && !authCheck.permissions.can_add_notes) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "You do not have permission to add private notes." },
        { status: 403 }
      );
    }

    const content = stripDangerousMarkup(body.content, 1500);
    if (!content) {
      return NextResponse.json({ error: "NOTE_CONTENT_REQUIRED" }, { status: 400 });
    }

    const requestedVisibility = String(body.visibility || "ALL_STAFF").toUpperCase();
    const visibility: "ALL_STAFF" | "OWNER_ONLY" =
      requestedVisibility === "OWNER_ONLY" &&
      (authCheck.memberRole === "OWNER" || authCheck.permissions.can_view_restricted_notes)
        ? "OWNER_ONLY"
        : "ALL_STAFF";

    const nowIso = new Date().toISOString();
    const noteRef = db.collection("customer_notes").doc();
    const notePayload = {
      id: noteRef.id,
      customer_id: params.id,
      business_id: authCheck.businessId,
      author_uid: authCheck.user.uid,
      author_name: authCheck.memberName,
      author_role: authCheck.memberRole,
      staff_id: authCheck.staffId || null,
      visibility,
      content,
      is_deleted: false,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const auditRef = db.collection("customer_note_audits").doc();
    const auditPayload = {
      id: auditRef.id,
      note_id: noteRef.id,
      customer_id: params.id,
      business_id: authCheck.businessId,
      actor_uid: authCheck.user.uid,
      actor_name: authCheck.memberName,
      actor_role: authCheck.memberRole,
      action: "CREATED",
      previous_content: null,
      new_content: content,
      created_at: nowIso,
    };

    await Promise.all([noteRef.set(notePayload), auditRef.set(auditPayload)]);

    return NextResponse.json({
      success: true,
      note: { ...notePayload, canEdit: true },
      audit: auditPayload,
    });
  } catch (err: any) {
    console.error("[Customer Notes POST Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to create note" }, { status: 500 });
  }
}

// PATCH: Edit an existing private note (strict ownership & role-permission checks)
export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body.noteId !== "string" || typeof body.content !== "string") {
      return NextResponse.json({ error: "noteId and content are required" }, { status: 400 });
    }

    const ctx = await loadAuthorizedCustomerForNotes(
      req,
      params.id,
      typeof body.businessId === "string" ? body.businessId : undefined
    );
    if (!ctx.ok) {
      return NextResponse.json(
        { error: ctx.error, ...(ctx.message ? { message: ctx.message, upgradeUrl: "/app/subscription?plan=business" } : {}) },
        { status: ctx.status }
      );
    }

    const { db, authCheck } = ctx;
    const noteRef = db.collection("customer_notes").doc(body.noteId);
    const noteSnap = await noteRef.get();
    if (!noteSnap.exists) {
      return NextResponse.json({ error: "NOTE_NOT_FOUND" }, { status: 404 });
    }

    const noteData = noteSnap.data() || {};
    if (
      noteData.business_id !== authCheck.businessId ||
      noteData.customer_id !== params.id ||
      noteData.is_deleted
    ) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const isOwner = authCheck.memberRole === "OWNER";
    if (!isOwner) {
      if (noteData.visibility === "OWNER_ONLY" && !authCheck.permissions.can_view_restricted_notes) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      if (!authCheck.permissions.can_edit_own_notes || noteData.author_uid !== authCheck.user.uid) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Staff members can only edit their own notes." },
          { status: 403 }
        );
      }
    }

    const updatedContent = stripDangerousMarkup(body.content, 1500);
    if (!updatedContent) {
      return NextResponse.json({ error: "NOTE_CONTENT_REQUIRED" }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const updateFields: Record<string, any> = {
      content: updatedContent,
      updated_at: nowIso,
    };

    if (isOwner && typeof body.visibility === "string") {
      const vis = body.visibility.toUpperCase();
      if (vis === "ALL_STAFF" || vis === "OWNER_ONLY") {
        updateFields.visibility = vis;
      }
    }

    const auditRef = db.collection("customer_note_audits").doc();
    const auditPayload = {
      id: auditRef.id,
      note_id: body.noteId,
      customer_id: params.id,
      business_id: authCheck.businessId,
      actor_uid: authCheck.user.uid,
      actor_name: authCheck.memberName,
      actor_role: authCheck.memberRole,
      action: "EDITED",
      previous_content: noteData.content || "",
      new_content: updatedContent,
      created_at: nowIso,
    };

    await Promise.all([noteRef.update(updateFields), auditRef.set(auditPayload)]);

    return NextResponse.json({
      success: true,
      note: { id: body.noteId, ...noteData, ...updateFields, canEdit: true },
      audit: auditPayload,
    });
  } catch (err: any) {
    console.error("[Customer Notes PATCH Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to update note" }, { status: 500 });
  }
}
