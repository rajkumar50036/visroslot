import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { CustomerAppointmentSummary } from "@/types/database";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { sendVerificationOtpEmail } from "@/lib/email/sender";
import { verifyFirebaseIdToken } from "@/lib/auth/serverAuth";
import { maskEmail } from "@/lib/privacy/dpdpEngine";
import { recordCustomerContactVerification } from "@/lib/crm/customerSync";

export const dynamic = "force-dynamic";

function normalizePhone(p: string): string {
  const digits = (p || "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "cust_lookup",
      req,
      limit: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many lookup attempts. Please wait a minute." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || !body.businessId || !body.phone) {
      return NextResponse.json(
        { error: "BAD_REQUEST", message: "businessId and customer phone number are required." },
        { status: 400 }
      );
    }

    const {
      businessId,
      phone,
      email,
      bookingReference,
      managementToken,
      verificationCode,
      firebaseIdToken,
      action,
    } = body;
    const cleanPhone = normalizePhone(phone);

    if (cleanPhone.length < 10) {
      return NextResponse.json(
        { error: "INVALID_PHONE", message: "Please provide a valid 10-digit mobile number." },
        { status: 400 }
      );
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json({ error: "DB_UNAVAILABLE", message: "Database service unavailable." }, { status: 503 });
    }

    // Step 1: Request a 6-digit verification code (never return OTP in API response)
    if (action === "request-code") {
      const otpRl = await checkDistributedRateLimit({
        prefix: "cust_otp_dispatch",
        identifier: `${businessId}_${cleanPhone}`,
        limit: 3,
        windowSeconds: 300,
      });
      if (!otpRl.allowed) {
        return NextResponse.json(
          {
            error: "OTP_RATE_LIMITED",
            message: "Too many verification code requests. Please wait 5 minutes before retrying.",
          },
          { status: 429 }
        );
      }

      const code = String(crypto.randomInt(100000, 999999));
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      await db.collection("customer_verification_codes").doc(`${businessId}_${cleanPhone}`).set({
        business_id: businessId,
        phone: cleanPhone,
        code_hash: crypto.createHash("sha256").update(code).digest("hex"),
        attempts: 0,
        expires_at: expiresAt,
        created_at: new Date().toISOString(),
      });

      // Dispatch OTP via email if email provided/found for that customer
      let targetEmail = email ? String(email).toLowerCase().trim() : "";
      if (!targetEmail) {
        const aSnap = await db
          .collection("appointments")
          .where("business_id", "==", businessId)
          .where("customer_phone", "==", cleanPhone)
          .limit(1)
          .get();
        if (!aSnap.empty) {
          targetEmail = String(aSnap.docs[0].data()?.customer_email || "").toLowerCase().trim();
        }
      }

      if (!targetEmail) {
        return NextResponse.json(
          {
            success: false,
            error: "No email address found for this phone number. Enter your email or booking reference to look up appointments.",
          },
          { status: 400 }
        );
      }

      const mailResult = await sendVerificationOtpEmail({
        toEmail: targetEmail,
        code,
        subject: "Your VISROSLOT Booking Verification Code",
        purposeLabel: "booking lookup",
      });

      if (!mailResult.delivered) {
        return NextResponse.json(
          {
            success: false,
            error:
              mailResult.error === "EMAIL_PROVIDER_NOT_CONFIGURED"
                ? "Email OTP delivery is temporarily unavailable. You can still view your bookings using your Booking Reference."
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

    // Step 2: Mandatory Verification Guard
    // Verified if: Firebase Phone Auth token OR OTP verified OR managementToken OR strict (bookingReference + phone/email) match
    let isVerified = false;
    let verifiedByBookingRefOnly = false;
    let verifiedViaOtp = false;

    if (firebaseIdToken) {
      const verifiedFb = await verifyFirebaseIdToken(String(firebaseIdToken));
      const fbPhone = normalizePhone(verifiedFb?.phoneNumber || "");
      if (verifiedFb && fbPhone && fbPhone === cleanPhone) {
        isVerified = true;
        verifiedViaOtp = true;
      }
    }

    if (!isVerified && verificationCode) {
      const codeDoc = await db.collection("customer_verification_codes").doc(`${businessId}_${cleanPhone}`).get();
      if (!codeDoc.exists) {
        return NextResponse.json({ error: "INVALID_CODE", message: "No verification code requested." }, { status: 400 });
      }
      const codeData = codeDoc.data() || {};
      if (Number(codeData.attempts || 0) >= 5) {
        return NextResponse.json({ error: "TOO_MANY_ATTEMPTS", message: "Maximum verification attempts exceeded. Request a new code." }, { status: 429 });
      }
      const providedHash = crypto.createHash("sha256").update(String(verificationCode).trim()).digest("hex");
      if (codeData.code_hash !== providedHash) {
        await codeDoc.ref.update({ attempts: Number(codeData.attempts || 0) + 1 }).catch(() => {});
        return NextResponse.json({ error: "INVALID_CODE", message: "Incorrect verification code." }, { status: 400 });
      }
      if (new Date(codeData.expires_at) < new Date()) {
        return NextResponse.json({ error: "EXPIRED_CODE", message: "Verification code has expired." }, { status: 400 });
      }
      await codeDoc.ref.delete().catch(() => {});
      isVerified = true;
      verifiedViaOtp = true;
    } else if (managementToken && String(managementToken).trim().length >= 8) {
      isVerified = true;
    } else if (bookingReference && String(bookingReference).trim().length >= 6 && cleanPhone.length >= 10) {
      // Must still prove match against both booking reference AND phone below
      isVerified = true;
      verifiedByBookingRefOnly = true;
    }

    if (!isVerified) {
      return NextResponse.json(
        {
          error: "VERIFICATION_REQUIRED",
          message: "Please enter your Booking Reference with your mobile number, or verify with a 6-digit email code.",
        },
        { status: 401 }
      );
    }

    // 1. Fetch Business Profile for Policies
    const busDoc = await db.collection("businesses").doc(businessId).get();
    const busData = busDoc.data() || {};
    const minAdvanceHours = Number(busData.cancellation_notice_hours || busData.min_advance_hours || 2);

    // 2. Query Appointments strictly scoped to businessId
    const apptsQuery = await db
      .collection("appointments")
      .where("business_id", "==", businessId)
      .get();

    const now = new Date();
    const allMatching: CustomerAppointmentSummary[] = [];
    const targetRefUpper = bookingReference ? String(bookingReference).toUpperCase().trim() : "";

    apptsQuery.forEach((doc: any) => {
      const data = doc.data();
      const apptPhone = normalizePhone(data.customer_phone || data.customer?.phone || "");
      const apptEmail = (data.customer_email || data.customer?.email || "").toLowerCase().trim();
      const apptRef = (data.booking_reference || "").toUpperCase().trim();
      const apptToken = (data.management_token || "").trim();

      const phoneMatches = cleanPhone.length >= 10 && apptPhone === cleanPhone;
      const refMatches = Boolean(targetRefUpper && apptRef === targetRefUpper);
      const emailMatches = Boolean(email && apptEmail === email.toLowerCase().trim());
      const tokenMatches = Boolean(managementToken && apptToken === String(managementToken).trim());

      const rowAuthorized = verifiedByBookingRefOnly
        ? refMatches && (phoneMatches || emailMatches)
        : managementToken
        ? tokenMatches
        : phoneMatches || emailMatches;

      if (rowAuthorized) {
        const apptDateStr = data.appointment_date;
        const startTimeStr = data.start_time || "09:00:00";
        let isPast = false;

        try {
          const apptDateTime = new Date(`${apptDateStr}T${startTimeStr.slice(0, 5)}:00+05:30`);
          isPast = apptDateTime < now;
        } catch {
          isPast = false;
        }

        const status = (data.status || "CONFIRMED").toUpperCase();
        const canCancel = (status === "CONFIRMED" || status === "PENDING") && !isPast;
        const canReschedule = (status === "CONFIRMED" || status === "PENDING") && !isPast;

        allMatching.push({
          id: doc.id,
          booking_reference: data.booking_reference || `VISRO-${doc.id.slice(-6)}`,
          management_token: data.management_token || doc.id,
          business_id: businessId,
          service_id: data.service_id || "",
          service_name: data.service_name || "Specialist Service",
          service_price: Number(data.price || data.service_price || 0),
          duration_minutes: Number(data.duration_minutes || 30),
          staff_id: data.staff_id || null,
          staff_name: data.staff_name || null,
          appointment_date: data.appointment_date,
          start_time: data.start_time,
          end_time: data.end_time,
          status,
          customer_name: data.customer_name || data.customer?.name || "Customer",
          customer_phone: data.customer_phone || data.customer?.phone || cleanPhone,
          customer_email: verifiedViaOtp
            ? data.customer_email || data.customer?.email
            : maskEmail(data.customer_email || data.customer?.email),
          is_reviewed: Boolean(data.is_reviewed),
          can_reschedule: canReschedule,
          can_cancel: canCancel,
          created_at: data.created_at || now.toISOString(),
        });
      }
    });

    // Sort descending by appointment date and time
    allMatching.sort((a, b) => `${b.appointment_date} ${b.start_time}`.localeCompare(`${a.appointment_date} ${a.start_time}`));

    if (verifiedViaOtp && allMatching.length > 0) {
      await recordCustomerContactVerification(db, {
        businessId,
        phone: cleanPhone,
        email: email || allMatching[0]?.customer_email || null,
        method: "OTP_EMAIL",
      }).catch(() => {});
    }

    const upcoming = allMatching.filter(a => (a.status === "CONFIRMED" || a.status === "PENDING") && a.can_cancel);
    const completed = allMatching.filter(a => a.status === "COMPLETED" || (!a.can_cancel && a.status === "CONFIRMED"));
    const cancelled = allMatching.filter(a => a.status === "CANCELLED");

    return NextResponse.json({
      success: true,
      totalCount: allMatching.length,
      upcoming,
      completed,
      cancelled,
      businessName: busData.name || "VisroSlot Partner",
      cancellationPolicy: busData.cancellation_policy || `Cancellations permitted up to ${minAdvanceHours} hours in advance.`,
      reschedulingPolicy: busData.rescheduling_policy || `Rescheduling permitted up to ${minAdvanceHours} hours in advance.`,
    });
  } catch (err: any) {
    console.error("[Customer Lookup Error]:", err);
    return NextResponse.json({ error: "SERVER_ERROR", message: err.message }, { status: 500 });
  }
}
