import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { stripDangerousMarkup } from "@/lib/privacy/dpdpEngine";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { sendBookingPushNotification } from "@/lib/push/webPushServer";

export const dynamic = "force-dynamic";

const ContactMessageSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Please enter your full name (at least 2 characters).")
    .max(100, "Name must be under 100 characters."),
  phone: z
    .string()
    .trim()
    .refine((val) => {
      const digits = val.replace(/\D/g, "");
      if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits);
      if (digits.length === 12 && digits.startsWith("91")) return /^[6-9]\d{9}$/.test(digits.slice(2));
      return digits.length >= 10 && digits.length <= 15;
    }, "Please enter a valid 10-digit Indian mobile number (starting with 6-9) or international phone number."),
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address.")
    .max(120, "Email address must be under 120 characters.")
    .optional()
    .or(z.literal("")),
  message: z
    .string()
    .trim()
    .min(5, "Please enter a brief message (at least 5 characters).")
    .max(2000, "Message cannot exceed 2000 characters."),
});

export async function POST(req: NextRequest) {
  try {
    // 1. Distributed IP Rate Limiting via Cloudflare KV
    const rl = await checkDistributedRateLimit({
      prefix: "contact_submit",
      req,
      limit: 5,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: "Too many messages sent recently. Please wait a minute before trying again.",
        },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const parsed = ContactMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.errors[0]?.message ||
            "Please provide a valid name, phone number, and message.",
        },
        { status: 400 }
      );
    }

    const cleanName = stripDangerousMarkup(parsed.data.name, 100);
    const cleanPhoneRaw = stripDangerousMarkup(parsed.data.phone, 24);
    const digits = cleanPhoneRaw.replace(/\D/g, "");
    const normalizedPhone =
      digits.length === 10
        ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`
        : digits.length === 12 && digits.startsWith("91")
        ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`
        : cleanPhoneRaw;
    const cleanMessage = stripDangerousMarkup(parsed.data.message, 2000);
    const cleanEmail = parsed.data.email
      ? stripDangerousMarkup(parsed.data.email, 120).toLowerCase()
      : null;

    if (cleanName.length < 2 || cleanMessage.length < 5) {
      return NextResponse.json(
        { error: "Please enter valid text for your name and message." },
        { status: 400 }
      );
    }

    // 2. Duplicate Submission Prevention (same phone + message within 60 seconds)
    const dedupFingerprint = crypto
      .createHash("sha256")
      .update(`${digits}|${cleanMessage.toLowerCase()}`)
      .digest("hex")
      .slice(0, 24);
    const dedupCheck = await checkDistributedRateLimit({
      prefix: "contact_dedup",
      identifier: dedupFingerprint,
      limit: 1,
      windowSeconds: 60,
    });
    if (!dedupCheck.allowed) {
      return NextResponse.json(
        {
          error:
            "We already received this exact message moments ago. Our team will reach out to you shortly.",
        },
        { status: 409 }
      );
    }

    const { db } = getFirebaseAdmin();
    if (!db) {
      return NextResponse.json(
        { error: "Database service unavailable. Please try again shortly." },
        { status: 503 }
      );
    }

    // 3. Authoritative Server Timestamp & Canonical Record
    const nowIso = new Date().toISOString();
    const docRef = db.collection("contact_messages").doc();
    const messageId = docRef.id;

    const contactRecord = {
      id: messageId,
      customer_name: cleanName,
      phone: normalizedPhone,
      phone_digits: digits,
      email: cleanEmail,
      message: cleanMessage,
      status: "NEW" as const,
      read_status: "UNREAD" as const,
      admin_response: null,
      created_at: nowIso,
      updated_at: nowIso,
      opened_at: null,
      resolved_at: null,
      source: "website_contact_form",
    };

    await docRef.set(contactRecord);

    // 4. Optional Background Push Notification to Subscribed Admin Browsers
    const preview =
      cleanMessage.length > 80 ? `${cleanMessage.slice(0, 77)}...` : cleanMessage;
    await sendBookingPushNotification("visroslot_admin_inbox", {
      title: `New Contact Message: ${cleanName}`,
      body: `${normalizedPhone} — "${preview}"`,
      appointmentId: messageId,
      url: "/super-admin/messages",
      customerName: cleanName,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      messageId,
      createdAt: nowIso,
      message: "Your message has been saved and forwarded to the VISROSLOT team.",
    });
  } catch (error: any) {
    console.error("[Contact Message Error]:", error);
    return NextResponse.json(
      { error: "Unable to send your message right now. Please try again shortly." },
      { status: 500 }
    );
  }
}
