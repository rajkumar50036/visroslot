import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusiness } from "@/lib/auth/serverAuth";
import {
  DEFAULT_MAX_CUSTOMERS_PER_SLOT,
  MAX_CUSTOMERS_PER_SLOT_UPPER_BOUND,
} from "@/lib/booking/slotCapacity";

export const dynamic = "force-dynamic";

const SlotLimitSchema = z.object({
  businessId: z.string().min(1).optional(),
  maxCustomersPerSlot: z
    .number()
    .int()
    .min(1, "Limit must be at least 1 customer per slot")
    .max(
      MAX_CUSTOMERS_PER_SLOT_UPPER_BOUND,
      `Limit cannot exceed ${MAX_CUSTOMERS_PER_SLOT_UPPER_BOUND} customers per slot`
    ),
});

/**
 * Authenticated Business Owner endpoint to update `max_customers_per_slot`
 * for future bookings without modifying or deleting existing appointments.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    }

    const parsed = SlotLimitSchema.parse({
      businessId: body.businessId,
      maxCustomersPerSlot: Number(body.maxCustomersPerSlot),
    });

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const authCheck = await resolveAuthorizedBusiness(req, db, {
      businessId: parsed.businessId,
    });
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.error },
        { status: authCheck.status }
      );
    }

    const nowIso = new Date().toISOString();
    const cleanLimit =
      parsed.maxCustomersPerSlot || DEFAULT_MAX_CUSTOMERS_PER_SLOT;

    await db.collection("businesses").doc(authCheck.businessId).update({
      max_customers_per_slot: cleanLimit,
      maxCustomersPerSlot: cleanLimit,
      updated_at: nowIso,
      updatedAt: nowIso,
    });

    return NextResponse.json({
      success: true,
      businessId: authCheck.businessId,
      maxCustomersPerSlot: cleanLimit,
      message: `Maximum customers per time slot updated to ${cleanLimit}.`,
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        {
          error: "VALIDATION_FAILED",
          message: err.errors[0]?.message || "Invalid slot capacity value.",
        },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "UPDATE_FAILED", message: err.message || "Failed to update slot limit." },
      { status: 500 }
    );
  }
}
