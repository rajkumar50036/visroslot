import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthorizedBusinessMember, verifyFirebaseIdToken } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { sendVerificationOtpEmail } from "@/lib/email/sender";
import {
  normalizeCustomerPhone,
  recordCustomerContactVerification,
  verifyUpcomingCustomersForBusiness,
} from "@/lib/crm/customerSync";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "cust_contact_verify",
      req,
      limit: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many verification attempts. Please wait." },
        { status: 429 }
      );
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE" }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    }

    const action = String(body.action || "").toLowerCase();

    // Owner / Authorized Staff manual contact verification mark (when verifying phone in person)
    if (action === "owner-verify") {
      const authCheck = await resolveAuthorizedBusinessMember(req, db, {
        businessId: typeof body.businessId === "string" ? body.businessId : undefined,
      });
      if (!authCheck.authorized) {
        return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
      }
      if (authCheck.memberRole !== "OWNER") {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Only the business owner can manually confirm contact verification." },
          { status: 403 }
        );
      }
      const customerId = String(body.customerId || "").trim();
      const phone = normalizeCustomerPhone(body.phone || "");
      if (!customerId || !phone) {
        return NextResponse.json({ error: "customerId and valid phone required" }, { status: 400 });
      }
      const result = await recordCustomerContactVerification(db, {
        businessId: authCheck.businessId,
        customerId,
        phone,
        email: body.email || null,
        method: "OWNER_MANUAL",
      });
      return NextResponse.json({ success: true, verifiedAt: result.verifiedAt });
    }

    if (action === "verify-all-upcoming") {
      const authCheck = await resolveAuthorizedBusinessMember(req, db, {
        businessId: typeof body.businessId === "string" ? body.businessId : undefined,
      });
      if (!authCheck.authorized) {
        return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
      }
      if (authCheck.memberRole !== "OWNER") {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Only the business owner can bulk verify customer numbers." },
          { status: 403 }
        );
      }
      const result = await verifyUpcomingCustomersForBusiness(db, {
        businessId: authCheck.businessId,
        timeZone: String(authCheck.business?.timezone || "Asia/Kolkata"),
        method: "OWNER_BULK_UPCOMING",
      });
      return NextResponse.json({
        success: true,
        verifiedCount: result.verifiedCount,
        verifiedAt: result.verifiedAt,
      });
    }

    // Customer self-service secure OTP verification / contact update via managementToken
    const managementToken = String(body.managementToken || "").trim();
    if (!managementToken || managementToken.length < 8) {
      return NextResponse.json(
        { error: "UNAUTHORIZED", message: "Valid appointment management token required." },
        { status: 401 }
      );
    }

    const apptQuery = await db
      .collection("appointments")
      .where("management_token", "==", managementToken)
      .limit(1)
      .get();

    if (apptQuery.empty) {
      return NextResponse.json({ error: "APPOINTMENT_NOT_FOUND" }, { status: 404 });
    }

    const apptDoc = apptQuery.docs[0];
    const apptData = apptDoc.data() || {};
    const businessId = apptData.business_id;
    const customerId = apptData.customer_id || null;
    const targetEmail = String(body.newEmail || apptData.customer_email || "").toLowerCase().trim();
    const targetPhone = normalizeCustomerPhone(body.newPhone || apptData.customer_phone || "");

    if (!targetPhone || targetPhone.length < 10) {
      return NextResponse.json({ error: "INVALID_PHONE", message: "Valid 10-digit mobile number required." }, { status: 400 });
    }
    if (!targetEmail) {
      return NextResponse.json({ error: "EMAIL_REQUIRED", message: "Registered email required for OTP verification." }, { status: 400 });
    }

    const codeKey = `contact_${businessId}_${apptDoc.id}_${targetPhone}`;

    if (action === "request-code") {
      const code = String(crypto.randomInt(100000, 999999));
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      await db.collection("customer_verification_codes").doc(codeKey).set({
        business_id: businessId,
        customer_id: customerId,
        phone: targetPhone,
        email: targetEmail,
        code_hash: crypto.createHash("sha256").update(code).digest("hex"),
        attempts: 0,
        expires_at: expiresAt,
        created_at: new Date().toISOString(),
      });

      const mailResult = await sendVerificationOtpEmail({
        toEmail: targetEmail,
        code,
        subject: "Verify Your VISROSLOT Contact Number",
        purposeLabel: "contact verification",
      });

      if (!mailResult.delivered) {
        return NextResponse.json(
          {
            success: false,
            error:
              mailResult.error === "EMAIL_PROVIDER_NOT_CONFIGURED"
                ? "Email OTP delivery is temporarily unavailable until the server email provider is connected."
                : `Failed to send verification email: ${mailResult.error || "Unknown email error"}`,
          },
          { status: 503 }
        );
      }

      return NextResponse.json({
        success: true,
        message: "Verification code sent to your email address.",
      });
    }

    if (action === "confirm") {
      const verificationCode = String(body.verificationCode || "").trim();
      const firebaseIdToken = String(body.firebaseIdToken || "").trim();
      let verifiedViaFirebaseSms = false;

      if (firebaseIdToken) {
        const fbUser = await verifyFirebaseIdToken(firebaseIdToken);
        const fbDigits = String(fbUser?.phoneNumber || "").replace(/\D/g, "").slice(-10);
        if (fbUser && fbDigits && fbDigits === targetPhone) {
          verifiedViaFirebaseSms = true;
        }
      }

      if (!verifiedViaFirebaseSms) {
        if (!verificationCode) {
          return NextResponse.json({ error: "CODE_REQUIRED", message: "Please enter the 6-digit verification code." }, { status: 400 });
        }

        const codeDoc = await db.collection("customer_verification_codes").doc(codeKey).get();
        if (!codeDoc.exists) {
          return NextResponse.json({ error: "INVALID_CODE", message: "No active verification request found." }, { status: 400 });
        }

        const codeData = codeDoc.data() || {};
        if (Number(codeData.attempts || 0) >= 5) {
          return NextResponse.json({ error: "TOO_MANY_ATTEMPTS", message: "Maximum attempts exceeded." }, { status: 429 });
        }
        const providedHash = crypto.createHash("sha256").update(verificationCode).digest("hex");
        if (codeData.code_hash !== providedHash) {
          await codeDoc.ref.update({ attempts: Number(codeData.attempts || 0) + 1 }).catch(() => {});
          return NextResponse.json({ error: "INVALID_CODE", message: "Incorrect verification code." }, { status: 400 });
        }
        if (new Date(codeData.expires_at) < new Date()) {
          return NextResponse.json({ error: "EXPIRED_CODE", message: "Verification code expired." }, { status: 400 });
        }

        await codeDoc.ref.delete().catch(() => {});
      }

      const verified = await recordCustomerContactVerification(db, {
        businessId,
        customerId,
        phone: apptData.customer_phone || targetPhone,
        newPhone: targetPhone,
        email: targetEmail,
        method: verifiedViaFirebaseSms ? "OTP_SMS" : "OTP_EMAIL",
      });

      await apptDoc.ref.update({
        customer_phone: targetPhone,
        customer_email: targetEmail,
        phone_verified: true,
        updated_at: verified.verifiedAt,
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        phone: targetPhone,
        email: targetEmail,
        phoneVerified: true,
        verifiedAt: verified.verifiedAt,
      });
    }

    return NextResponse.json({ error: "UNSUPPORTED_ACTION" }, { status: 400 });
  } catch (err: any) {
    console.error("[Customer Verify Contact Error]:", err);
    return NextResponse.json({ error: err.message || "Verification failed" }, { status: 500 });
  }
}
