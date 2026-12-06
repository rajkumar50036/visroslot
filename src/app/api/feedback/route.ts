import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { verifySuperAdminSession } from "@/lib/auth/superAdmin";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { stripDangerousMarkup } from "@/lib/privacy/dpdpEngine";
import { sendBookingPushNotification } from "@/lib/push/webPushServer";

export const dynamic = "force-dynamic";

const FeedbackSubmitSchema = z.object({
  rating: z.coerce.number().int().min(1, "Please select a rating between 1 and 5.").max(5),
  sentiment: z.string().trim().max(80).optional().default(""),
  comment: z
    .string()
    .trim()
    .max(500, "Feedback comment must be 500 characters or fewer.")
    .optional()
    .default(""),
  page: z.string().trim().max(200).optional().default("/app/overview"),
  time: z.string().trim().max(64).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "owner_feedback_post",
      req,
      limit: 15,
      windowSeconds: 3600,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many feedback submissions. Please try again later." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = FeedbackSubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Invalid feedback submission." },
        { status: 400 }
      );
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database service unavailable." }, { status: 503 });
    }

    const authUser = await resolveAuthenticatedUser(req, db).catch(() => null);
    let businessId: string | null = null;
    let businessName: string | null = null;
    let ownerEmail: string | null = authUser?.email || null;

    if (authUser?.uid) {
      try {
        const busSnap = await db
          .collection("businesses")
          .where("owner_id", "==", authUser.uid)
          .limit(1)
          .get();
        if (!busSnap.empty) {
          const bDoc = busSnap.docs[0];
          const bData = bDoc.data() || {};
          businessId = bDoc.id;
          businessName = bData.name || null;
          ownerEmail = ownerEmail || bData.owner_email || null;
        }
      } catch {
        // Non-fatal business lookup
      }
    }

    const cleanComment = parsed.data.comment
      ? stripDangerousMarkup(parsed.data.comment, 500)
      : "";
    const cleanSentiment = parsed.data.sentiment
      ? stripDangerousMarkup(parsed.data.sentiment, 80)
      : "";
    const cleanPage = stripDangerousMarkup(parsed.data.page || "/app/overview", 200) || "/app/overview";
    const nowIso = new Date().toISOString();

    const docRef = db.collection("owner_feedback").doc();
    const record = {
      id: docRef.id,
      rating: parsed.data.rating,
      sentiment: cleanSentiment || null,
      comment: cleanComment,
      page: cleanPage,
      user_id: authUser?.uid || null,
      user_email: ownerEmail || null,
      business_id: businessId,
      business_name: businessName,
      status: "UNREAD" as const,
      source: "html_feedback_popup",
      submitted_client_time: parsed.data.time || nowIso,
      created_at: nowIso,
      updated_at: nowIso,
      reviewed_at: null,
    };

    await docRef.set(record);

    const summaryPreview = cleanComment
      ? `(${record.rating}★) "${cleanComment.slice(0, 75)}"`
      : `Submitted a ${record.rating}-star rating from ${cleanPage}`;
    await sendBookingPushNotification("visroslot_admin_inbox", {
      title: `New Owner Feedback: ${record.rating}/5 ★`,
      body: `${businessName || ownerEmail || "VISROSLOT User"} — ${summaryPreview}`,
      appointmentId: docRef.id,
      url: "/super-admin/feedback",
      customerName: businessName || ownerEmail || "VISROSLOT User",
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      id: docRef.id,
      createdAt: nowIso,
      message: "Thank you. Your feedback helps us improve VISROSLOT.",
    });
  } catch (err: any) {
    console.error("[Feedback POST Error]:", err);
    return NextResponse.json(
      { error: "Unable to save feedback right now." },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const authCheck = await verifySuperAdminSession(req);
  if (!authCheck.isAuthorized) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Super Admin authorization required." },
      { status: 401 }
    );
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const snap = await db.collection("owner_feedback").get();
    const allReports = (snap.docs || [])
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .sort((a: any, b: any) =>
        String(b.created_at || "").localeCompare(String(a.created_at || ""))
      );

    const breakdown: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let unreadCount = 0;
    let reviewedCount = 0;
    let ratingSum = 0;

    for (const item of allReports) {
      const r = Number(item.rating || 0);
      if (r >= 1 && r <= 5) {
        breakdown[r as 1 | 2 | 3 | 4 | 5] += 1;
        ratingSum += r;
      }
      if (String(item.status || "UNREAD").toUpperCase() === "REVIEWED") {
        reviewedCount += 1;
      } else {
        unreadCount += 1;
      }
    }

    const totalCount = allReports.length;
    const avgRating = totalCount > 0 ? Number((ratingSum / totalCount).toFixed(2)) : 0;

    const { searchParams } = new URL(req.url);
    const filter = (searchParams.get("filter") || "all").toLowerCase();
    const search = (searchParams.get("search") || "").trim().toLowerCase();

    let filtered = allReports;
    if (filter === "unread") {
      filtered = filtered.filter((r: any) => String(r.status || "UNREAD").toUpperCase() !== "REVIEWED");
    } else if (filter === "reviewed") {
      filtered = filtered.filter((r: any) => String(r.status || "").toUpperCase() === "REVIEWED");
    } else if (filter === "5") {
      filtered = filtered.filter((r: any) => Number(r.rating) === 5);
    } else if (filter === "low") {
      filtered = filtered.filter((r: any) => Number(r.rating) <= 3);
    }

    if (search) {
      filtered = filtered.filter((r: any) => {
        return (
          String(r.comment || "").toLowerCase().includes(search) ||
          String(r.business_name || "").toLowerCase().includes(search) ||
          String(r.user_email || "").toLowerCase().includes(search) ||
          String(r.page || "").toLowerCase().includes(search)
        );
      });
    }

    return NextResponse.json(
      {
        success: true,
        reports: filtered,
        summary: {
          totalCount,
          unreadCount,
          reviewedCount,
          avgRating,
          fiveStarCount: breakdown[5],
          lowRatingCount: breakdown[1] + breakdown[2] + breakdown[3],
          breakdown,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    console.error("[Feedback GET Error]:", err);
    return NextResponse.json({ error: "SERVER_ERROR", message: err.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const authCheck = await verifySuperAdminSession(req);
  if (!authCheck.isAuthorized) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Super Admin authorization required." },
      { status: 401 }
    );
  }

  const { db } = getFirebaseAdmin();
  if (!db) return NextResponse.json({ error: "Database unavailable." }, { status: 503 });

  try {
    const body = await req.json().catch(() => null);
    const nowIso = new Date().toISOString();

    if (body?.markAllReviewed) {
      const snap = await db.collection("owner_feedback").get();
      const pending = (snap.docs || []).filter(
        (d: any) => String(d.data()?.status || "UNREAD").toUpperCase() !== "REVIEWED"
      );
      await Promise.all(
        pending.map((d: any) =>
          d.ref.update({
            status: "REVIEWED",
            reviewed_at: nowIso,
            updated_at: nowIso,
          })
        )
      );
      return NextResponse.json({ success: true, updatedCount: pending.length });
    }

    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const status = String(body?.status || "").toUpperCase() === "UNREAD" ? "UNREAD" : "REVIEWED";
    if (!id) {
      return NextResponse.json({ error: "Feedback ID is required." }, { status: 400 });
    }

    await db.collection("owner_feedback").doc(id).update({
      status,
      reviewed_at: status === "REVIEWED" ? nowIso : null,
      updated_at: nowIso,
    });

    return NextResponse.json({ success: true, id, status });
  } catch (err: any) {
    return NextResponse.json({ error: "SERVER_ERROR", message: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const authCheck = await verifySuperAdminSession(req);
  if (!authCheck.isAuthorized) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Super Admin authorization required." },
      { status: 401 }
    );
  }

  const { db } = getFirebaseAdmin();
  if (!db) return NextResponse.json({ error: "Database unavailable." }, { status: 503 });

  try {
    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get("id");
    const body = idParam ? null : await req.json().catch(() => null);
    const id = (idParam || body?.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Feedback ID is required." }, { status: 400 });
    }
    await db.collection("owner_feedback").doc(id).delete();
    return NextResponse.json({ success: true, id });
  } catch (err: any) {
    return NextResponse.json({ error: "SERVER_ERROR", message: err.message }, { status: 500 });
  }
}
