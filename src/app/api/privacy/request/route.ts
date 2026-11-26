import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { setDocumentRest } from "@/lib/firebase/firestoreRest";

const PrivacyRequestSchema = z.object({
  requestType: z.enum([
    "ACCESS_DATA",
    "CORRECT_DATA",
    "ERASE_DATA",
    "WITHDRAW_CONSENT",
    "PRIVACY_GRIEVANCE",
  ]),
  fullName: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Invalid email address"),
  phone: z.string().min(8, "Phone number is required"),
  details: z.string().min(10, "Please provide brief details (at least 10 characters)"),
  identityAffirmed: z.boolean().refine((val) => val === true, {
    message: "You must affirm that you are the data principal or authorized representative.",
  }),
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

export async function POST(request: Request) {
  try {
    const rawBody = await request.json();
    const validated = PrivacyRequestSchema.parse(rawBody);

    const requestId = generateRequestId();
    const cleanEmail = validated.email.toLowerCase().trim();
    const cleanPhone = validated.phone.trim();
    const cleanName = validated.fullName.trim();
    const timestamp = new Date().toISOString();

    const requestRecord = {
      requestId,
      requestType: validated.requestType,
      fullName: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      details: validated.details.trim(),
      status: "SUBMITTED",
      identityAffirmed: true,
      created_at: timestamp,
      updated_at: timestamp,
      grievanceOfficer: "Raj Kumar Sharma (privacy@visroslot.com)",
      acknowledgementSla: "48 Hours",
      resolutionSla: "30 Calendar Days",
    };

    const { db, isConfigured } = getFirebaseAdmin();

    if (db && isConfigured) {
      try {
        await db.collection("privacy_requests").doc(requestId).set(requestRecord);
      } catch (firestoreErr) {
        console.warn("Firestore Admin direct write failed, falling back to REST:", firestoreErr);
        await setDocumentRest("privacy_requests", requestId, requestRecord);
      }
    } else {
      await setDocumentRest("privacy_requests", requestId, requestRecord);
    }

    return NextResponse.json({
      success: true,
      requestId,
      requestType: validated.requestType,
      message:
        "Your statutory DPDP request has been recorded. Our Grievance Redressal Officer will acknowledge your request within 48 hours and process it within statutory timelines.",
      acknowledgment: {
        referenceNumber: requestId,
        officer: "Raj Kumar Sharma",
        email: "privacy@visroslot.com",
        phone: "+91 93913 54003",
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
