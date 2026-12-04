import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import {
  verifyUnsubscribeToken,
  withdrawConsentByPrincipal,
} from "@/lib/privacy/dpdpEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");

    const verified = verifyUnsubscribeToken(token);
    if (!verified.valid || !verified.email) {
      return new NextResponse(
        `<!DOCTYPE html><html><body style="font-family:Inter,Arial,sans-serif;padding:40px;background:#FAF9F6;color:#161B18;"><div style="max-width:480px;margin:0 auto;background:#fff;padding:28px;border-radius:12px;border:1px solid #E6EBE5;"><h2 style="margin:0 0 8px 0;">Invalid Unsubscribe Link</h2><p style="font-size:14px;color:#4B5751;">This unsubscribe link is expired or invalid. You can manage communication preferences from your VISROSLOT account settings.</p></div></body></html>`,
        { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }

    const { db } = getFirebaseAdmin();
    if (db) {
      await withdrawConsentByPrincipal({
        db,
        email: verified.email,
        businessId: verified.businessId || null,
        purpose: verified.purpose || "OPTIONAL_MARKETING",
      });
    }

    return new NextResponse(
      `<!DOCTYPE html><html><body style="font-family:Inter,Arial,sans-serif;padding:40px;background:#FAF9F6;color:#161B18;"><div style="max-width:480px;margin:0 auto;background:#fff;padding:28px;border-radius:12px;border:1px solid #E6EBE5;"><h2 style="margin:0 0 8px 0;color:#123C30;">Unsubscribed Successfully</h2><p style="font-size:14px;color:#4B5751;line-height:1.6;">Optional promotional communications have been stopped for your email address. Essential booking confirmations and payment receipts remain unaffected.</p></div></body></html>`,
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const token = body.token;
    const verified = verifyUnsubscribeToken(token);

    if (!verified.valid || !verified.email) {
      return NextResponse.json({ error: "Invalid unsubscribe token." }, { status: 400 });
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const result = await withdrawConsentByPrincipal({
      db,
      email: verified.email,
      businessId: verified.businessId || null,
      purpose: verified.purpose || "OPTIONAL_MARKETING",
    });

    return NextResponse.json({
      success: true,
      message: "Optional communications unsubscribed and consent withdrawn.",
      ...result,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
