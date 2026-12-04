import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifySuperAdminSession, logAdminAudit, SUPER_ADMIN_EMAIL } from "@/lib/auth/superAdmin";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { stripDangerousMarkup } from "@/lib/privacy/dpdpEngine";

export const dynamic = "force-dynamic";

const UpdateMessageSchema = z.object({
  action: z.enum(["mark_read", "mark_unread", "resolve", "reopen", "save_response"]),
  adminResponse: z.string().max(2000).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const authCheck = await verifySuperAdminSession(req);
  if (!authCheck.isAuthorized) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = UpdateMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Invalid message action." },
        { status: 400 }
      );
    }

    const msgRef = db.collection("contact_messages").doc(params.id);
    const msgSnap = await msgRef.get();
    if (!msgSnap.exists) {
      return NextResponse.json({ error: "Message not found." }, { status: 404 });
    }

    const existing = msgSnap.data() || {};
    const nowIso = new Date().toISOString();
    const { action, adminResponse } = parsed.data;
    const updates: Record<string, any> = { updated_at: nowIso };

    if (action === "mark_read") {
      updates.read_status = "READ";
      updates.opened_at = existing.opened_at || nowIso;
      if (String(existing.status || "NEW").toUpperCase() === "NEW") {
        updates.status = "IN_PROGRESS";
      }
    } else if (action === "mark_unread") {
      updates.read_status = "UNREAD";
    } else if (action === "resolve") {
      updates.status = "RESOLVED";
      updates.read_status = "READ";
      updates.opened_at = existing.opened_at || nowIso;
      updates.resolved_at = nowIso;
      if (typeof adminResponse === "string" && adminResponse.trim()) {
        updates.admin_response = stripDangerousMarkup(adminResponse, 2000);
      }
    } else if (action === "reopen") {
      updates.status = existing.read_status === "READ" ? "IN_PROGRESS" : "NEW";
      updates.resolved_at = null;
    } else if (action === "save_response") {
      const cleanNote = stripDangerousMarkup(adminResponse || "", 2000);
      updates.admin_response = cleanNote || null;
      updates.read_status = "READ";
      updates.opened_at = existing.opened_at || nowIso;
      if (String(existing.status || "NEW").toUpperCase() === "NEW") {
        updates.status = "IN_PROGRESS";
      }
    }

    await msgRef.update(updates);

    await logAdminAudit({
      admin_uid: authCheck.uid || "SUPER_ADMIN",
      admin_email: authCheck.email || SUPER_ADMIN_EMAIL,
      action: `CONTACT_MESSAGE_${action.toUpperCase()}`,
      target_record: params.id,
      target_type: "system",
      outcome: "SUCCESS",
      metadata: { customer_name: existing.customer_name },
      ip_address: req.headers.get("x-forwarded-for") || "unknown",
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: { ...existing, ...updates, id: params.id },
    });
  } catch (err: any) {
    console.error("[Admin Message PATCH Error]:", err);
    return NextResponse.json({ error: "Failed to update message." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const authCheck = await verifySuperAdminSession(req);
  if (!authCheck.isAuthorized) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const msgRef = db.collection("contact_messages").doc(params.id);
    const msgSnap = await msgRef.get();
    if (!msgSnap.exists) {
      return NextResponse.json({ error: "Message not found." }, { status: 404 });
    }

    const existing = msgSnap.data() || {};
    await msgRef.delete();

    await logAdminAudit({
      admin_uid: authCheck.uid || "SUPER_ADMIN",
      admin_email: authCheck.email || SUPER_ADMIN_EMAIL,
      action: "CONTACT_MESSAGE_DELETED",
      target_record: params.id,
      target_type: "system",
      outcome: "SUCCESS",
      metadata: { customer_name: existing.customer_name, phone: existing.phone },
      ip_address: req.headers.get("x-forwarded-for") || "unknown",
    }).catch(() => {});

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[Admin Message DELETE Error]:", err);
    return NextResponse.json({ error: "Failed to delete message." }, { status: 500 });
  }
}
