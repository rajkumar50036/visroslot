import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

const CategoryRatingsSchema = z
  .object({
    serviceQuality: z.number().int().min(1).max(5).optional(),
    staffBehaviour: z.number().int().min(1).max(5).optional(),
    cleanliness: z.number().int().min(1).max(5).optional(),
    valueForMoney: z.number().int().min(1).max(5).optional(),
    waitingTime: z.number().int().min(1).max(5).optional(),
  })
  .optional();

const EMOJI_LABELS: Record<number, string> = {
  1: "Terrible",
  2: "Bad",
  3: "Okay",
  4: "Good",
  5: "Excellent",
};

const StoreReviewSchema = z.object({
  businessId: z.string().min(1),
  bookingReference: z.string().min(1),
  customerName: z.string().min(1).max(120),
  serviceName: z.string().max(160).optional().default("Appointment"),
  rating: z.number().int().min(1).max(5),
  categoryRatings: CategoryRatingsSchema,
  feedback: z.string().max(1000).optional().default(""),
});

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "store_review_submit",
      req,
      limit: 10,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many review attempts. Please try again shortly." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = StoreReviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: parsed.error.errors[0]?.message || "Invalid review." },
        { status: 400 }
      );
    }

    const { businessId, bookingReference, customerName, serviceName, rating, categoryRatings, feedback } = parsed.data;
    const { db } = getFirebaseAdmin();

    const apptSnap = await db
      .collection("appointments")
      .where("business_id", "==", businessId)
      .where("booking_reference", "==", bookingReference)
      .limit(1)
      .get();

    if (apptSnap.empty) {
      return NextResponse.json(
        { error: "APPOINTMENT_NOT_FOUND", message: "Booking reference not found." },
        { status: 404 }
      );
    }

    const existing = await db
      .collection("reviews")
      .where("business_id", "==", businessId)
      .where("booking_reference", "==", bookingReference)
      .limit(1)
      .get();

    if (!existing.empty) {
      return NextResponse.json(
        { error: "ALREADY_REVIEWED", message: "You have already submitted a review for this booking." },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();
    const reviewDoc = {
      business_id: businessId,
      appointment_id: apptSnap.docs[0].id,
      booking_reference: bookingReference,
      customer_name: customerName.trim(),
      service_name: serviceName,
      rating,
      emoji_label: EMOJI_LABELS[rating] || "Good",
      category_ratings: categoryRatings || null,
      feedback: feedback.trim(),
      verified_booking: true,
      status: "PUBLISHED",
      created_at: nowIso,
      updated_at: nowIso,
    };

    const createdRef = await db.collection("reviews").add(reviewDoc);

    const reviewsSnap = await db
      .collection("reviews")
      .where("business_id", "==", businessId)
      .where("status", "==", "PUBLISHED")
      .get();

    const totalReviews = reviewsSnap.size;
    let sum = 0;
    const ratingBreakdown: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    reviewsSnap.forEach((doc: any) => {
      const r = Number(doc.data().rating) || 0;
      if (r >= 1 && r <= 5) {
        sum += r;
        ratingBreakdown[String(r)] = (ratingBreakdown[String(r)] || 0) + 1;
      }
    });
    const averageRating = totalReviews > 0 ? Math.round((sum / totalReviews) * 10) / 10 : 0;

    await db.collection("businesses").doc(businessId).update({
      average_rating: averageRating,
      total_reviews: totalReviews,
      rating_breakdown: ratingBreakdown,
      updated_at: nowIso,
    });

    return NextResponse.json({
      success: true,
      reviewId: createdRef.id,
      averageRating,
      totalReviews,
      ratingBreakdown,
    });
  } catch (err: any) {
    console.error("[Store Review Submit Error]:", err?.message || err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Could not save review. Please try again." },
      { status: 500 }
    );
  }
}
