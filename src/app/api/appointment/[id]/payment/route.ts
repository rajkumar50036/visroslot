import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import type { AppointmentPaymentStatus } from "@/types/database";

export const dynamic = "force-dynamic";

const PaymentSchema = z.object({
  type: z.enum(["PAYMENT", "REFUND"]),
  amountPaise: z.number().int().positive().max(100_000_000),
  method: z.enum(["CASH", "UPI", "CARD", "ONLINE", "OTHER"]),
  idempotencyKey: z.string().trim().min(8).max(128),
  note: z.string().trim().max(240).optional(),
  originalPaymentId: z.string().trim().min(1).max(128).optional(),
});

function computePaymentStatus(
  paidPaise: number,
  refundPaise: number,
  netPaidPaise: number,
  servicePricePaise: number
): AppointmentPaymentStatus {
  if (refundPaise > 0 && netPaidPaise <= 0) return "REFUNDED";
  if (refundPaise > 0 && netPaidPaise > 0) return "PARTIALLY_REFUNDED";
  if (paidPaise <= 0 || netPaidPaise <= 0) return "UNPAID";
  if (servicePricePaise > 0 && netPaidPaise < servicePricePaise) return "PARTIAL";
  return "PAID";
}

class PaymentRuleError extends Error {
  status: number;
  code: string;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "appointment_payment",
      req,
      limit: 30,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const user = await resolveAuthenticatedUser(req, db);
    if (!user) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = PaymentSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID_PAYMENT_PAYLOAD", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { type, amountPaise, method, idempotencyKey, note, originalPaymentId } =
      parsed.data;
    if (type === "REFUND" && !originalPaymentId) {
      return NextResponse.json(
        { error: "ORIGINAL_PAYMENT_ID_REQUIRED", message: "Refunds must reference an original payment." },
        { status: 400 }
      );
    }

    const appointmentId = params.id;
    const apptRef = db.collection("appointments").doc(appointmentId);

    const result = await db.runTransaction(async (tx: any) => {
      const apptDoc = await tx.get(apptRef);
      if (!apptDoc.exists) {
        throw new PaymentRuleError("APPOINTMENT_NOT_FOUND", "Appointment not found.", 404);
      }

      const apptData = apptDoc.data();
      const businessId = String(apptData.business_id || "");
      const busDoc = await tx.get(db.collection("businesses").doc(businessId));
      if (!busDoc.exists) {
        throw new PaymentRuleError("BUSINESS_NOT_FOUND", "Business not found.", 404);
      }

      const bData = busDoc.data();
      const isOwner =
        user.isPlatformOwner ||
        bData.owner_id === user.uid ||
        bData.ownerUid === user.uid ||
        (user.email &&
          bData.owner_email &&
          String(bData.owner_email).toLowerCase().trim() === user.email);
      if (!isOwner) {
        throw new PaymentRuleError("FORBIDDEN", "Not authorized for this business.", 403);
      }

      const idemHash = crypto
        .createHash("sha256")
        .update(idempotencyKey)
        .digest("hex");
      const ledgerId = `pay_${businessId}_${appointmentId}_${idemHash}`.slice(0, 140);
      const ledgerRef = db.collection("appointment_payments").doc(ledgerId);
      const existingIdem = await tx.get(ledgerRef);

      if (existingIdem.exists) {
        const existingData = existingIdem.data() || {};
        const normalizedIncomingOrigId =
          type === "REFUND" ? originalPaymentId ?? null : null;
        const normalizedExistingOrigId = existingData.original_payment_id ?? null;

        if (
          existingData.type !== type ||
          existingData.amount_paise !== amountPaise ||
          existingData.method !== method ||
          normalizedExistingOrigId !== normalizedIncomingOrigId
        ) {
          throw new PaymentRuleError(
            "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD",
            "Idempotency key was already used with a different payment payload.",
            409
          );
        }

        return {
          deduplicated: true,
          entry: { id: existingIdem.id, ...existingData },
          summary: {
            payment_status: apptData.payment_status ?? "UNRECORDED",
            paid_amount_paise: apptData.paid_amount_paise ?? 0,
            refund_amount_paise: apptData.refund_amount_paise ?? 0,
            net_paid_amount_paise: apptData.net_paid_amount_paise ?? 0,
            last_payment_at: apptData.last_payment_at ?? null,
          },
        };
      }

      const ledgerSnap = await tx.get(
        db
          .collection("appointment_payments")
          .where("business_id", "==", businessId)
          .where("appointment_id", "==", appointmentId)
      );

      let totalPaidPaise = 0;
      let totalRefundPaise = 0;
      let originalPaymentEntry: any = null;
      let refundedAgainstOriginal = 0;

      for (const doc of ledgerSnap.docs || []) {
        const d = doc.data();
        const amt = Number(d.amount_paise) || 0;
        if (d.type === "PAYMENT") {
          totalPaidPaise += amt;
          if (originalPaymentId && doc.id === originalPaymentId) {
            originalPaymentEntry = { id: doc.id, ...d };
          }
        } else if (d.type === "REFUND") {
          totalRefundPaise += amt;
          if (originalPaymentId && d.original_payment_id === originalPaymentId) {
            refundedAgainstOriginal += amt;
          }
        }
      }

      const netPaidPaise = totalPaidPaise - totalRefundPaise;
      const servicePricePaise = Math.round(
        (Number(apptData.service_price ?? apptData.price ?? 0) || 0) * 100
      );

      if (type === "PAYMENT") {
        if (servicePricePaise > 0 && netPaidPaise + amountPaise > servicePricePaise) {
          throw new PaymentRuleError(
            "OVERPAYMENT_NOT_ALLOWED",
            "Payment exceeds remaining appointment balance.",
            400
          );
        }
      } else {
        if (!originalPaymentEntry) {
          throw new PaymentRuleError(
            "ORIGINAL_PAYMENT_NOT_FOUND",
            "Referenced payment entry does not exist for this appointment.",
            400
          );
        }
        if (
          refundedAgainstOriginal + amountPaise >
          Number(originalPaymentEntry.amount_paise || 0)
        ) {
          throw new PaymentRuleError(
            "REFUND_EXCEEDS_PAYMENT",
            "Cumulative refunds cannot exceed the original payment amount.",
            400
          );
        }
      }

      const nowIso = new Date().toISOString();
      const newEntry = {
        business_id: businessId,
        appointment_id: appointmentId,
        type,
        amount_paise: amountPaise,
        method,
        recorded_by_uid: user.uid,
        recorded_by_email: user.email || null,
        note: note || null,
        original_payment_id: type === "REFUND" ? originalPaymentId! : null,
        idempotency_key: idempotencyKey,
        created_at: nowIso,
      };

      const newPaidPaise =
        type === "PAYMENT" ? totalPaidPaise + amountPaise : totalPaidPaise;
      const newRefundPaise =
        type === "REFUND" ? totalRefundPaise + amountPaise : totalRefundPaise;
      const newNetPaidPaise = newPaidPaise - newRefundPaise;
      const newStatus = computePaymentStatus(
        newPaidPaise,
        newRefundPaise,
        newNetPaidPaise,
        servicePricePaise
      );

      const summary = {
        payment_status: newStatus,
        paid_amount_paise: newPaidPaise,
        refund_amount_paise: newRefundPaise,
        net_paid_amount_paise: newNetPaidPaise,
        last_payment_at: nowIso,
      };

      tx.set(ledgerRef, newEntry);
      tx.update(apptRef, summary);

      return {
        deduplicated: false,
        entry: { id: ledgerId, ...newEntry },
        summary,
      };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    if (err instanceof PaymentRuleError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "PAYMENT_RECORD_FAILED", message: err?.message || "Failed to record payment." },
      { status: 500 }
    );
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const user = await resolveAuthenticatedUser(req, db);
    if (!user) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    const appointmentId = params.id;
    const apptDoc = await db.collection("appointments").doc(appointmentId).get();
    if (!apptDoc.exists) {
      return NextResponse.json({ error: "APPOINTMENT_NOT_FOUND" }, { status: 404 });
    }

    const apptData = apptDoc.data();
    const businessId = String(apptData.business_id || "");
    const busDoc = await db.collection("businesses").doc(businessId).get();
    if (!busDoc.exists) {
      return NextResponse.json({ error: "BUSINESS_NOT_FOUND" }, { status: 404 });
    }

    const bData = busDoc.data();
    const isOwner =
      user.isPlatformOwner ||
      bData.owner_id === user.uid ||
      bData.ownerUid === user.uid ||
      (user.email &&
        bData.owner_email &&
        String(bData.owner_email).toLowerCase().trim() === user.email);
    if (!isOwner) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const ledgerSnap = await db
      .collection("appointment_payments")
      .where("business_id", "==", businessId)
      .where("appointment_id", "==", appointmentId)
      .get();

    const entries = (ledgerSnap.docs || [])
      .map((doc: any) => {
        const d = doc.data() || {};
        return {
          id: doc.id,
          business_id: d.business_id,
          appointment_id: d.appointment_id,
          type: d.type,
          amount_paise: Number(d.amount_paise) || 0,
          method: d.method,
          recorded_by_uid: d.recorded_by_uid,
          recorded_by_email: d.recorded_by_email ?? null,
          note: d.note ?? null,
          original_payment_id: d.original_payment_id ?? null,
          created_at: d.created_at,
        };
      })
      .sort((a: any, b: any) =>
        String(b.created_at || "").localeCompare(String(a.created_at || ""))
      );

    return NextResponse.json({
      success: true,
      entries,
      summary: {
        payment_status: apptData.payment_status ?? "UNRECORDED",
        paid_amount_paise: apptData.paid_amount_paise ?? 0,
        refund_amount_paise: apptData.refund_amount_paise ?? 0,
        net_paid_amount_paise: apptData.net_paid_amount_paise ?? 0,
        last_payment_at: apptData.last_payment_at ?? null,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "PAYMENT_HISTORY_FAILED", message: err?.message || "Failed to load payment history." },
      { status: 500 }
    );
  }
}
