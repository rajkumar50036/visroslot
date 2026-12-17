import { NextResponse } from "next/server";
import { z } from "zod";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { verifySameOrigin } from "@/lib/auth/serverAuth";
import { stripDangerousMarkup } from "@/lib/privacy/dpdpEngine";

const AnalyticsSchema = z.object({
  visitorId: z.string().max(64).optional().default("anon"),
  eventName: z
    .string()
    .regex(/^[a-zA-Z0-9_.:-]{1,48}$/)
    .optional()
    .default("page_view"),
  path: z.string().min(1).max(160),
  referrer: z.string().max(240).optional().default("direct"),
  device: z.enum(["desktop", "mobile", "tablet", "unknown"]).optional().default("unknown"),
});

export async function POST(request: Request) {
  try {
    if (!verifySameOrigin(request)) {
      return NextResponse.json({ ignored: true }, { status: 403 });
    }

    const rl = await checkDistributedRateLimit({
      prefix: "analytics_collect",
      req: request,
      limit: 30,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json({ ok: false, error: "RATE_LIMITED" }, { status: 429 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = AnalyticsSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ ignored: true }, { status: 400 });
    }

    const { visitorId, eventName, path, referrer, device } = parsed.data;

    // Exclude internal admin and business dashboard traffic from public marketing counts
    if (
      path.startsWith("/app") ||
      path.startsWith("/super-admin") ||
      path.startsWith("/api") ||
      path.startsWith("/_next")
    ) {
      return NextResponse.json({ ignored: true });
    }

    const { db } = getFirebaseAdmin();
    if (db) {
      const cleanEvent = stripDangerousMarkup(eventName, 48) || "page_view";
      const cleanVisitor = stripDangerousMarkup(visitorId, 64) || "anon";
      const funnelEvents = new Set([
        "BOOKING_PAGE_VIEW",
        "BOOKING_FORM_STARTED",
        "BOOKING_SUBMITTED",
        "BOOKING_CONFIRMED",
      ]);
      const slugMatch = path.match(/^\/book\/([^/?#]+)/);
      if (funnelEvents.has(cleanEvent) && slugMatch?.[1]) {
        const bizSnap = await db
          .collection("businesses")
          .where("slug", "==", slugMatch[1].toLowerCase())
          .limit(1)
          .get();
        if (!bizSnap.empty) {
          const bizId = bizSnap.docs[0].id;
          const docId = `funnel_${bizId}_${cleanEvent}_${cleanVisitor}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
          await db.collection("analytics_events").doc(docId).set({
            business_id: bizId,
            visitor_id: cleanVisitor,
            event_name: cleanEvent,
            path: stripDangerousMarkup(path, 120),
            device,
            created_at: new Date().toISOString(),
          });
        }
      } else {
        await db.collection("analytics_events").add({
          visitor_id: cleanVisitor,
          event_name: cleanEvent,
          path: stripDangerousMarkup(path, 120),
          referrer: stripDangerousMarkup(referrer, 200) || "direct",
          device,
          created_at: new Date().toISOString(),
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
