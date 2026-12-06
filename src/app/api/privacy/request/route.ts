import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { sendVerificationOtpEmail } from "@/lib/email/sender";
import {
  executeDataAccess,
  executeDataCorrection,
  executeDataErasure,
  logPrivacyAudit,
  stripDangerousMarkup,
  withdrawConsentByPrincipal,
} from "@/lib/privacy/dpdpEngine";

const PrivacyRequestSchema = z.object({
  requestType: z.enum([
    "ACCESS_DATA",
    "CORRECT_DATA",
    "UPDATE_DATA",
    "ERASE_DATA",
    "WITHDRAW_CONSENT",
    "PRIVACY_GRIEVANCE",
    "OTHER_PRIVACY_REQUEST",
  ]),
  fullName: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Invalid email address"),
  phone: z.string().min(8, "Phone number is required"),
  details: z.string().min(10, "Please provide brief details (at least 10 characters)"),
  identityAffirmed: z.boolean().refine((val) => val === true, {
    message: "You must affirm that you are the data principal or authorized representative.",
  }),
  businessId: z.string().optional().nullable(),
  verificationCode: z.string().optional(),
  correctedName: z.string().optional(),
  correctedPhone: z.string().optional(),
});

function generateRequestId(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let random = "";
  for (let i = 0; i < 4; i++) {
    random += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `DPDP-REQ-${dateStr}-${random}`;
}

export async function GET(request: Request) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "privacy_get",
      req: request,
      limit: 20,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests." }, { status: 429 });
    }

    const { searchParams } = new URL(request.url);
    const requestId = searchParams.get("requestId");
    const businessIdParam = searchParams.get("businessId")?.trim();
    const emailParam = searchParams.get("email")?.toLowerCase().trim();

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const authUser = await resolveAuthenticatedUser(request, db);
    if (!authUser || !authUser.email) {
      return NextResponse.json(
        { error: "Authentication required to view or track privacy requests." },
        { status: 401 }
      );
    }

    const sessionUid = authUser.uid;
    const verifiedEmail = authUser.email;

    if (businessIdParam) {
      const busDoc = await db.collection("businesses").doc(businessIdParam).get();
      if (!busDoc.exists) {
        return NextResponse.json({ error: "Business not found." }, { status: 404 });
      }
      const bData = busDoc.data() || {};
      const isBizOwner =
        authUser.isPlatformOwner ||
        bData.owner_id === sessionUid ||
        bData.ownerUid === sessionUid ||
        (bData.owner_email && String(bData.owner_email).toLowerCase().trim() === verifiedEmail);

      if (!isBizOwner) {
        return NextResponse.json({ error: "Forbidden: Cross-business privacy request access denied." }, { status: 403 });
      }

      const bizReqSnap = await db
        .collection("privacy_requests")
        .where("business_id", "==", businessIdParam)
        .get();

      const bizList = bizReqSnap.docs
        .map((d: any) => d.data())
        .sort((a: any, b: any) => (b.created_at || "").localeCompare(a.created_at || ""));

      return NextResponse.json({ success: true, requests: bizList });
    }

    if (requestId) {
      const doc = await db.collection("privacy_requests").doc(requestId).get();
      if (!doc.exists) {
        return NextResponse.json({ error: "Request not found." }, { status: 404 });
      }
      const d = doc.data() || {};
      if (d.email !== verifiedEmail && d.user_id !== sessionUid && !authUser.isPlatformOwner) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
      return NextResponse.json({ success: true, request: d });
    }

    const snap = await db
      .collection("privacy_requests")
      .where("email", "==", emailParam && emailParam === verifiedEmail ? emailParam : verifiedEmail)
      .get();

    const list = snap.docs
      .map((d: any) => d.data())
      .sort((a: any, b: any) => (b.created_at || "").localeCompare(a.created_at || ""));

    return NextResponse.json({ success: true, requests: list });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to fetch request status." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "privacy_post",
      req: request,
      limit: 10,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "RATE_LIMITED", message: "Too many privacy requests. Please try again shortly." },
        { status: 429 }
      );
    }

    const rawBody = await request.json();
    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ success: false, error: "Database unavailable" }, { status: 503 });
    }

    // Optional OTP initiation step for unauthenticated Data Principals
    if (rawBody?.action === "request-verification-code") {
      const targetEmail = String(rawBody.email || "").toLowerCase().trim();
      if (!targetEmail || !targetEmail.includes("@")) {
        return NextResponse.json({ success: false, error: "Valid email required." }, { status: 400 });
      }
      const code = String(crypto.randomInt(100000, 999999));
      const key = crypto.createHash("sha256").update(targetEmail).digest("hex").slice(0, 24);
      await db
        .collection("privacy_verification_codes")
        .doc(key)
        .set({
          email: targetEmail,
          code_hash: crypto.createHash("sha256").update(code).digest("hex"),
          attempts: 0,
          expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
          created_at: new Date().toISOString(),
        });

      const mailResult = await sendVerificationOtpEmail({
        toEmail: targetEmail,
        code,
        subject: "VISROSLOT Identity Verification Code",
        purposeLabel: "privacy request",
      });

      if (!mailResult.delivered) {
        return NextResponse.json(
          {
            success: false,
            error:
              mailResult.error === "EMAIL_PROVIDER_NOT_CONFIGURED"
                ? "Email OTP verification is currently unavailable because the server mail provider has not been connected yet. Since you are signed in (or if you sign in), you can submit your privacy request directly without an OTP."
                : `Failed to send verification email: ${mailResult.error || "Unknown email error"}`,
          },
          { status: 503 }
        );
      }

      return NextResponse.json({
        success: true,
        message: "Verification code dispatched to your registered email address.",
      });
    }

    const validated = PrivacyRequestSchema.parse(rawBody);
    const requestId = generateRequestId();
    const cleanEmail = validated.email.toLowerCase().trim();
    const cleanPhone = validated.phone.replace(/\D/g, "").slice(-10);
    const cleanName = stripDangerousMarkup(validated.fullName, 120);
    const cleanDetails = stripDangerousMarkup(validated.details, 1500);
    const timestamp = new Date().toISOString();

    // Check Identity Verification (Cryptographically verified session email/phone match OR verified email OTP)
    const authUser = await resolveAuthenticatedUser(request, db);
    const verifiedTokenPhone = String(authUser?.phoneNumber || "")
      .replace(/\D/g, "")
      .slice(-10);
    let sessionVerified = false;
    let verifiedUid: string | null = null;
    if (
      authUser &&
      (authUser.email === cleanEmail ||
        (cleanPhone.length === 10 && verifiedTokenPhone === cleanPhone))
    ) {
      sessionVerified = true;
      verifiedUid = authUser.uid;
    }

    let otpVerified = false;
    if (!sessionVerified && validated.verificationCode) {
      const key = crypto.createHash("sha256").update(cleanEmail).digest("hex").slice(0, 24);
      const otpDoc = await db.collection("privacy_verification_codes").doc(key).get();
      if (otpDoc.exists) {
        const od = otpDoc.data() || {};
        const providedHash = crypto
          .createHash("sha256")
          .update(String(validated.verificationCode).trim())
          .digest("hex");
        if (
          Number(od.attempts || 0) < 5 &&
          new Date(od.expires_at) > new Date() &&
          od.code_hash === providedHash
        ) {
          otpVerified = true;
          await otpDoc.ref.delete().catch(() => {});
        } else {
          await otpDoc.ref.update({ attempts: Number(od.attempts || 0) + 1 }).catch(() => {});
        }
      }
    }

    const identityVerified = sessionVerified || otpVerified;
    let executionStatus = identityVerified ? "COMPLETED" : "VERIFICATION_REQUIRED";
    let executionResult: any = null;

    if (identityVerified) {
      if (!verifiedUid) {
        const uLookup = await db.collection("users").where("email", "==", cleanEmail).limit(1).get();
        if (!uLookup.empty) verifiedUid = uLookup.docs[0].id;
      }

      if (validated.requestType === "ACCESS_DATA") {
        executionResult = await executeDataAccess({
          db,
          userId: verifiedUid,
          email: cleanEmail,
          phone: cleanPhone,
        });
      } else if (validated.requestType === "CORRECT_DATA" || validated.requestType === "UPDATE_DATA") {
        executionResult = await executeDataCorrection({
          db,
          userId: verifiedUid,
          currentEmail: cleanEmail,
          updatedName: validated.correctedName || cleanName,
          updatedPhone: validated.correctedPhone || cleanPhone,
        });
      } else if (validated.requestType === "WITHDRAW_CONSENT") {
        executionResult = await withdrawConsentByPrincipal({
          db,
          userId: verifiedUid,
          email: cleanEmail,
          phone: cleanPhone,
          businessId: validated.businessId || null,
          purpose: "ALL_OPTIONAL",
        });
      } else if (validated.requestType === "ERASE_DATA") {
        executionResult = await executeDataErasure({
          db,
          userId: verifiedUid,
          email: cleanEmail,
          phone: cleanPhone,
        });
        executionStatus =
          executionResult.statutoryFinancialRecordsRetained > 0
            ? "COMPLETED_STATUTORY_TAX_RETAINED"
            : "COMPLETED";
      } else if (validated.requestType === "PRIVACY_GRIEVANCE" || validated.requestType === "OTHER_PRIVACY_REQUEST") {
        executionStatus =
          validated.requestType === "PRIVACY_GRIEVANCE"
            ? "IN_REVIEW_GRIEVANCE_OFFICER"
            : "UNDER_REVIEW";
        await logPrivacyAudit(db, {
          action: `${validated.requestType}_SUBMITTED`,
          principalUid: verifiedUid,
          principalEmail: cleanEmail,
          businessId: validated.businessId || null,
          details: { requestId },
        });
      }
    }

    const isCompleted =
      executionStatus === "COMPLETED" ||
      executionStatus === "COMPLETED_STATUTORY_TAX_RETAINED";

    const requestRecord = {
      requestId,
      user_id: verifiedUid,
      business_id: validated.businessId ? stripDangerousMarkup(validated.businessId, 80) : null,
      requestType: validated.requestType,
      fullName: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      details: cleanDetails,
      status: executionStatus,
      identityVerified,
      identityAffirmed: true,
      response_history: [
        {
          timestamp,
          actor: "VISRO SLOT Privacy Desk",
          status: executionStatus,
          note: identityVerified
            ? "Identity verified and request logged for processing."
            : "Request submitted; email OTP or signed-in verification required before automated fulfillment.",
        },
      ],
      resolution_notes: isCompleted
        ? "Automated Data Principal request fulfilled."
        : null,
      completed_at: isCompleted ? timestamp : null,
      created_at: timestamp,
      updated_at: timestamp,
      grievanceOfficer: "VISROSLOT Privacy & Grievance Desk (privacy@visroslot.com)",
    };

    await db.collection("privacy_requests").doc(requestId).set(requestRecord);

    return NextResponse.json({
      success: true,
      requestId,
      requestType: validated.requestType,
      status: executionStatus,
      identityVerified,
      executionResult,
      message: identityVerified
        ? "Identity verified and your privacy request has been processed."
        : "Your request has been logged. Sign in with your registered email or verify via email OTP to execute automated data access or erasure.",
      acknowledgment: {
        referenceNumber: requestId,
        officer: "VISROSLOT Data Protection Office",
        email: "privacy@visroslot.com",
        portal: "/privacy/requests",
        statutoryTimelines: "48h Acknowledgment, 30d Resolution",
      },
    });
  } catch (err: any) {
    console.error("Privacy request processing error:", err);
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: "VALIDATION_FAILED", details: err.errors },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { success: false, error: err.message || "Failed to process privacy request." },
      { status: 500 }
    );
  }
}
