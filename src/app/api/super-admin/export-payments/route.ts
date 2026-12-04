import { NextResponse } from "next/server";
import { verifySuperAdminSession } from "@/lib/auth/superAdmin";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import {
  computeAdminSubscriptionMetrics,
  generateAdminExcelWorkbook,
} from "@/lib/subscription/autopayLifecycle";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authResult = await verifySuperAdminSession(request);
  if (!authResult.isAuthorized) {
    return NextResponse.json(
      { error: "Unauthorized: Super Admin access required." },
      { status: 403 }
    );
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const [busSnap, subSnap, paySnap, autoSnap, rfSnap] = await Promise.all([
      db.collection("businesses").get(),
      db.collection("subscriptions").get(),
      db.collection("payments").get(),
      db.collection("autopay_verifications").get(),
      db.collection("refund_transactions").get(),
    ]);

    const businesses = busSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    const subscriptions = subSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    const payments = paySnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    const autopayVerifications = autoSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    const refundTransactions = rfSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));

    const metrics = computeAdminSubscriptionMetrics({
      payments,
      subscriptions,
      businesses,
      autopayVerifications,
      refundTransactions,
    });

    const xml = generateAdminExcelWorkbook({
      metrics,
      subscriptions,
      businesses,
    });

    const stamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(xml, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.ms-excel; charset=utf-8",
        "Content-Disposition": `attachment; filename="visroslot-payments-autopay-${stamp}.xls"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to generate Excel export", details: err.message },
      { status: 500 }
    );
  }
}
