import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";

export async function GET(req: NextRequest) {
  try {
    const authUser = await resolveAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const paymentId = req.nextUrl.searchParams.get("paymentId");
    if (!paymentId) {
      return NextResponse.json({ error: "paymentId is required" }, { status: 400 });
    }

    const { db, isConfigured } = getFirebaseAdmin();
    if (!db || !isConfigured) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    let payDoc = await db.collection("payments").doc(paymentId).get().catch(() => null);
    if (!payDoc?.exists) {
      const snapByPaymentId = await db
        .collection("payments")
        .where("payment_id", "==", paymentId)
        .limit(1)
        .get()
        .catch(() => null);
      payDoc = snapByPaymentId?.docs?.[0] || null;
    }
    if (!payDoc?.exists) {
      const snap = await db
        .collection("payments")
        .where("razorpay_payment_id", "==", paymentId)
        .limit(1)
        .get()
        .catch(() => null);
      payDoc = snap?.docs?.[0] || null;
    }

    if (!payDoc?.exists) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    const p = payDoc.data() as any;
    const isOwner = p.user_id === authUser.uid || authUser.isPlatformOwner;
    if (!isOwner && p.business_id) {
      const bizDoc = await db.collection("businesses").doc(p.business_id).get().catch(() => null);
      if (bizDoc?.data()?.owner_id !== authUser.uid) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    } else if (!isOwner) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const esc = (v: unknown) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>VISROSLOT Receipt - ${esc(p.razorpay_payment_id || payDoc.id)}</title>
<style>
  body { font-family: Inter, -apple-system, sans-serif; background: #FAF9F6; color: #161B18; padding: 32px; }
  .card { max-width: 640px; margin: 0 auto; background: #FFF; border: 1px solid #E6EBE5; border-radius: 12px; padding: 32px; }
  .brand { color: #046A38; font-weight: 800; font-size: 20px; letter-spacing: 0.5px; }
  .row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #F0F3F0; font-size: 14px; }
  .label { color: #5C6860; }
  .val { font-weight: 600; text-align: right; }
</style>
</head>
<body>
  <div class="card">
    <div class="brand">VISROSLOT • PAYMENT RECEIPT</div>
    <p style="color:#5C6860;font-size:13px;margin-top:4px;">Razorpay Subscription & Billing Receipt</p>
    <hr style="border:none;border-top:1px solid #E6EBE5;margin:18px 0;" />
    <div class="row"><span class="label">Transaction ID</span><span class="val">${esc(p.razorpay_payment_id || p.payment_id || payDoc.id)}</span></div>
    <div class="row"><span class="label">Payment Date</span><span class="val">${esc(p.paid_at || p.created_at || "-")}</span></div>
    <div class="row"><span class="label">Plan</span><span class="val">${esc(p.plan || "Subscription")}</span></div>
    <div class="row"><span class="label">Billing Period</span><span class="val">${esc(p.billing_period || p.billing_cycle || "monthly")}</span></div>
    <div class="row"><span class="label">Amount</span><span class="val">₹${esc(p.amount ?? 0)} INR</span></div>
    <div class="row"><span class="label">Status</span><span class="val">${esc(p.status || "PAID")}</span></div>
    <div class="row"><span class="label">Subscription ID</span><span class="val">${esc(p.razorpay_subscription_id || "-")}</span></div>
    <p style="margin-top:24px;font-size:12px;color:#5C6860;">Generated automatically by VISROSLOT Billing System.</p>
  </div>
</body>
</html>`;

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to generate invoice" }, { status: 500 });
  }
}
