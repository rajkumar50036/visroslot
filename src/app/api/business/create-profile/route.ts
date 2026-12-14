import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { OWNER_EMAIL } from "@/lib/auth/userBusiness";
import {
  getDocumentRest,
  setDocumentRest,
  fetchCollectionRest,
} from "@/lib/firebase/firestoreRest";
import {
  extractPlaceHintFromGoogleMapsUrl,
  normalizeGoogleMapsUrl,
  parseGoogleMapsCoords,
  resolveGoogleMapsLinkServer,
} from "@/lib/location/googleMaps";
import {
  buildSearchableCategories,
  isValidCoordinatePair,
  reverseGeocodeCoordinatesServer,
  resolveOrGeocodeBusinessCoordinates,
} from "@/lib/discovery/geo";

export const dynamic = "force-dynamic";

const CreateProfileSchema = z.object({
  name: z.string().min(2, "Business name must be at least 2 characters").max(100),
  category: z.string().min(2, "Category is required"),
  phone: z
    .string()
    .transform((val) => {
      let clean = val.replace(/\D/g, "");
      if (clean.length === 12 && clean.startsWith("91")) clean = clean.slice(2);
      if (clean.length === 11 && clean.startsWith("0")) clean = clean.slice(1);
      return clean;
    })
    .refine((val) => val.length === 10, {
      message: "Business phone number must be 10 or 11 digits (e.g. 09876543210)",
    }),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().max(300).optional().default(""),
  area: z.string().max(160).optional(),
  landmark: z.string().max(160).optional(),
  district: z.string().max(160).optional(),
  googleMapsUrl: z.string().max(1000).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  city: z.string().optional(),
  state: z.string().optional(),
  postalCode: z.string().max(12).optional(),
  postal_code: z.string().max(12).optional(),
  country: z.string().default("India"),
  discoveryEnabled: z.boolean().optional(),
  website: z.string().optional(),
  description: z.string().min(3, "Description must be at least 3 characters").max(1000),
  logoUrl: z.string().optional().nullable(),
  workingHours: z.string().min(2, "Working hours are required").default("9:00 AM - 8:00 PM (Monday - Saturday)"),
  timezone: z.string().default("Asia/Kolkata"),
  slug: z
    .string()
    .min(2, "Slug must be at least 2 characters")
    .regex(/^[a-z0-9-]+$/, "Slug must contain only lowercase letters, numbers, and hyphens"),
}).superRefine((val, ctx) => {
  const rawMap = val.googleMapsUrl?.trim() || "";
  if (rawMap && !normalizeGoogleMapsUrl(rawMap)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["googleMapsUrl"],
      message: "Please provide a valid Google Maps URL",
    });
  }
  const hasAddress = (val.address?.trim() || "").length >= 3 || (val.city?.trim() || "").length >= 2;
  if (!hasAddress && !normalizeGoogleMapsUrl(rawMap)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["address"],
      message: "Address/city or Google Maps link is required",
    });
  }
});

export async function POST(req: NextRequest) {
  try {
    const rl = await checkDistributedRateLimit({
      prefix: "create_profile",
      req,
      limit: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "Too many profile requests. Please wait a moment." },
        { status: 429 }
      );
    }

    const rawBody = await req.json().catch(() => ({}));
    const { db } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);

    if (!authUser) {
      return NextResponse.json(
        { error: "UNAUTHENTICATED", message: "Please sign in to create your business profile." },
        { status: 401 }
      );
    }

    const userId = authUser.uid;
    let userData: any = authUser.userData || {};
    if (!Object.keys(userData).length) {
      if (db) {
        try {
          const userDoc = await db.collection("users").doc(userId).get();
          userData = userDoc.data() || {};
        } catch (uErr) {
          console.warn("Admin user fetch warning, falling back to REST:", uErr);
          userData = (await getDocumentRest("users", userId)) || {};
        }
      } else {
        userData = (await getDocumentRest("users", userId)) || {};
      }
    }

    const userEmail = (userData.email || authUser.email || "").toLowerCase().trim();
    const isOwner = authUser.isPlatformOwner || userEmail === OWNER_EMAIL;

    // 1. Subscription & Plan Verification:
    // User must have selected a plan or started trial
    const hasVerifiedSubscription =
      isOwner ||
      Boolean(userData.plan) ||
      Boolean(userData.selected_plan) ||
      userData.payment_verified === true ||
      userData.paymentVerified === true ||
      userData.subscription_status === "active" ||
      userData.subscription_status === "trialing" ||
      userData.subscription_status === "ACTIVE" ||
      userData.subscription_status === "TRIALING" ||
      userData.subscriptionStatus === "ACTIVE" ||
      userData.subscriptionStatus === "TRIALING";

    let activeSubDoc: any = null;
    let hasSubRecord = hasVerifiedSubscription;

    if (!hasSubRecord && db) {
      try {
        const subSnap = await db
          .collection("subscriptions")
          .where("user_id", "==", userId)
          .where("status", "in", ["active", "ACTIVE", "TRIALING", "trialing"])
          .limit(1)
          .get();

        if (!subSnap.empty) {
          hasSubRecord = true;
          activeSubDoc = subSnap.docs[0];
        } else {
          const subSnapAlt = await db
            .collection("subscriptions")
            .where("uid", "==", userId)
            .where("subscriptionStatus", "in", ["ACTIVE", "TRIALING"])
            .limit(1)
            .get();
          if (!subSnapAlt.empty) {
            hasSubRecord = true;
            activeSubDoc = subSnapAlt.docs[0];
          }
        }
      } catch (subErr) {
        console.warn("Admin sub fetch warning:", subErr);
      }
    }

    const validated = CreateProfileSchema.parse(rawBody);

    const cleanSlug = validated.slug.toLowerCase().trim();

    // 2. Slug Uniqueness Check (Do not overwrite another business's slug)
    if (db) {
      try {
        const existingSlugSnap = await db
          .collection("businesses")
          .where("slug", "==", cleanSlug)
          .limit(1)
          .get();

        if (!existingSlugSnap.empty) {
          const existingDoc = existingSlugSnap.docs[0];
          if (existingDoc.data().owner_id !== userId && existingDoc.data().ownerUid !== userId) {
            return NextResponse.json(
              {
                error: "SLUG_TAKEN",
                message: `The booking link "${cleanSlug}" is already taken by another business. Please choose a different link name.`,
              },
              { status: 409 }
            );
          }
        }
      } catch (slugErr) {
        console.warn("Admin slug check warning:", slugErr);
      }
    } else {
      const allBusinesses = await fetchCollectionRest("businesses");
      const existingSlugBiz = allBusinesses.find(
        (b: any) => (b.slug || "").toLowerCase() === cleanSlug
      );
      if (
        existingSlugBiz &&
        existingSlugBiz.owner_id !== userId &&
        existingSlugBiz.ownerUid !== userId
      ) {
        return NextResponse.json(
          {
            error: "SLUG_TAKEN",
            message: `The booking link "${cleanSlug}" is already taken by another business. Please choose a different link name.`,
          },
          { status: 409 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    const canonicalBase = (process.env.NEXT_PUBLIC_APP_URL || "https://visroslot.com").replace(/\/+$/, "");
    const bookingUrl = `${canonicalBase}/book/${cleanSlug}`;

    // 3. Resolve plan and subscription details
    const subData = activeSubDoc ? activeSubDoc.data() : null;
    const activePlan =
      subData?.plan ||
      userData.subscription_plan ||
      userData.plan ||
      userData.selected_plan ||
      "professional";
    const activeStatus =
      subData?.subscriptionStatus ||
      subData?.status ||
      userData.subscription_status ||
      (isOwner ? "ACTIVE" : "TRIALING");
    const isUnlimited = activePlan === "business" || subData?.is_unlimited === true;

    const normalizedMapUrl = normalizeGoogleMapsUrl(validated.googleMapsUrl);
    let parsedCoords = normalizedMapUrl ? parseGoogleMapsCoords(normalizedMapUrl) : null;
    let placeHint = normalizedMapUrl ? extractPlaceHintFromGoogleMapsUrl(normalizedMapUrl) : null;

    if (normalizedMapUrl && !parsedCoords) {
      const expanded = await resolveGoogleMapsLinkServer(normalizedMapUrl);
      if (expanded.coords) parsedCoords = expanded.coords;
      if (expanded.placeHint && !placeHint) placeHint = expanded.placeHint;
    }

    let finalAddress =
      validated.address?.trim() ||
      placeHint ||
      validated.city?.trim() ||
      (normalizedMapUrl ? "View on Google Maps" : "India");

    const explicitOrParsedLat =
      validated.latitude !== null && validated.latitude !== undefined
        ? validated.latitude
        : parsedCoords?.latitude ?? null;
    const explicitOrParsedLng =
      validated.longitude !== null && validated.longitude !== undefined
        ? validated.longitude
        : parsedCoords?.longitude ?? null;

    let finalCoords = isValidCoordinatePair(explicitOrParsedLat, explicitOrParsedLng)
      ? { latitude: Number(explicitOrParsedLat), longitude: Number(explicitOrParsedLng) }
      : null;
    const isExplicitVerified = Boolean(finalCoords);

    let areaClean = validated.area?.trim() || "";
    let cityClean = validated.city?.trim() || "";
    let districtClean = validated.district?.trim() || "";
    let stateClean = validated.state?.trim() || "";
    let postalClean = (validated.postalCode || validated.postal_code || "").trim();

    // When owner provided Google Maps link without full manual fields, fill via reverse geocoding
    if (finalCoords && (!areaClean || !cityClean || !districtClean || !postalClean || !stateClean || finalAddress === "View on Google Maps" || finalAddress === "India")) {
      const rev = await reverseGeocodeCoordinatesServer(finalCoords.latitude, finalCoords.longitude).catch(() => null);
      if (rev) {
        if (!areaClean && rev.area) areaClean = rev.area;
        if (!cityClean && rev.city) cityClean = rev.city;
        if (!districtClean && rev.district) districtClean = rev.district;
        if (!stateClean && rev.state) stateClean = rev.state;
        if (!postalClean && rev.postalCode) postalClean = rev.postalCode;
        if ((finalAddress === "View on Google Maps" || finalAddress === "India") && (rev.area || rev.city)) {
          finalAddress = [rev.area, rev.city].filter(Boolean).join(", ");
        }
      }
    }

    if (!finalCoords) {
      finalCoords = await resolveOrGeocodeBusinessCoordinates({
        address: [finalAddress, areaClean, districtClean].filter(Boolean).join(", "),
        city: cityClean,
        state: stateClean,
        postal_code: postalClean,
        google_maps_url: normalizedMapUrl,
      });
      if (finalCoords && (!areaClean || !districtClean || !stateClean || !postalClean || !cityClean)) {
        const rev = await reverseGeocodeCoordinatesServer(finalCoords.latitude, finalCoords.longitude).catch(() => null);
        if (rev) {
          if (!areaClean && rev.area) areaClean = rev.area;
          if (!cityClean && rev.city) cityClean = rev.city;
          if (!districtClean && rev.district) districtClean = rev.district;
          if (!stateClean && rev.state) stateClean = rev.state;
          if (!postalClean && rev.postalCode) postalClean = rev.postalCode;
        }
      }
    }

    // Check if user already has an existing business doc to update or create new
    let businessId = "";
    const businessData: any = {
      owner_id: userId,
      ownerUid: userId,
      owner_email: userEmail,
      businessName: validated.name.trim(),
      name: validated.name.trim(),
      category: validated.category,
      phone: validated.phone.trim(),
      email: validated.email ? validated.email.trim() : userEmail,
      address: finalAddress,
      area: areaClean || null,
      landmark: validated.landmark?.trim() || null,
      city: cityClean,
      district: districtClean || null,
      state: stateClean,
      postal_code: postalClean || null,
      country: validated.country?.trim() || "India",
      google_maps_url: normalizedMapUrl,
      googleMapsUrl: normalizedMapUrl,
      ...(finalCoords
        ? {
            latitude: finalCoords.latitude,
            longitude: finalCoords.longitude,
            coordinate_verified: isExplicitVerified,
            coordinate_source: isExplicitVerified
              ? parsedCoords
                ? "google_maps_pin"
                : "owner_gps"
              : "address_geocode",
          }
        : { coordinate_verified: false, coordinate_source: "missing" }),
      website: validated.website?.trim() || "",
      description: validated.description.trim(),
      logo_url: validated.logoUrl || null,
      working_hours: validated.workingHours,
      timezone: validated.timezone || "Asia/Kolkata",
      slug: cleanSlug,
      bookingSlug: cleanSlug,
      bookingUrl: bookingUrl,
      paymentVerified: Boolean(hasSubRecord || isOwner),
      profileCompleted: true,
      sharingLinkUnlocked: true,
      publicBookingStatus: hasSubRecord || isOwner ? "ACTIVE" : "PAUSED",
      publicBookingPauseReason: hasSubRecord || isOwner ? null : "SUBSCRIPTION_REQUIRED",
      plan: activePlan,
      subscription_status: activeStatus,
      subscriptionStatus: activeStatus,
      is_unlimited: isUnlimited,
      is_active: true,
      discovery_enabled:
        validated.discoveryEnabled !== undefined
          ? validated.discoveryEnabled
          : rawBody?.discovery_enabled !== undefined
          ? Boolean(rawBody.discovery_enabled)
          : true,
      verification_status: isOwner ? "approved" : "pending",
      public_profile_status: "approved",
      searchable_service_categories: buildSearchableCategories(validated.category, []),
      created_at: nowIso,
      updated_at: nowIso,
      updatedAt: nowIso,
    };

    if (db) {
      try {
        const existingBusQuery = await db
          .collection("businesses")
          .where("owner_id", "==", userId)
          .limit(1)
          .get();

        if (!existingBusQuery.empty) {
          businessId = existingBusQuery.docs[0].id;
          businessData.businessId = businessId;
          await db.collection("businesses").doc(businessId).update(businessData);
        } else {
          businessData.servicesCompleted = false;
          businessData.staffCompleted = false;
          businessData.created_at = nowIso;
          businessData.createdAt = nowIso;
          const newBusRef = await db.collection("businesses").add(businessData);
          businessId = newBusRef.id;
          await newBusRef.update({ businessId, id: businessId });
        }

        // Update user profile in Firestore
        await db.collection("users").doc(userId).set(
          {
            uid: userId,
            businessId,
            business_id: businessId,
            businessName: validated.name.trim(),
            bookingSlug: cleanSlug,
            accountStatus: "ACTIVE",
            onboarding_step: 4,
            onboardingStatus: "PROFILE_COMPLETED",
            profileCompleted: true,
            sharingLinkUnlocked: true,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      } catch (dbErr) {
        console.warn("Admin Firestore write warning, falling back to REST:", dbErr);
        businessId = "";
      }
    }

    // Direct REST API Fallback (Guaranteed to write to visroslot Firestore!)
    if (!businessId) {
      const allBusinesses = await fetchCollectionRest("businesses");
      const existingUserBiz = allBusinesses.find(
        (b: any) => b.owner_id === userId || b.ownerUid === userId
      );

      businessId =
        existingUserBiz?.id ||
        `biz_${userId.substring(0, 8)}_${Date.now().toString(36)}`;

      businessData.businessId = businessId;
      businessData.id = businessId;
      if (!existingUserBiz) {
        businessData.servicesCompleted = false;
        businessData.staffCompleted = false;
        businessData.created_at = nowIso;
        businessData.createdAt = nowIso;
      }

      await setDocumentRest("businesses", businessId, businessData);

      await setDocumentRest("users", userId, {
        ...userData,
        uid: userId,
        businessId,
        business_id: businessId,
        businessName: validated.name.trim(),
        bookingSlug: cleanSlug,
        accountStatus: "ACTIVE",
        onboarding_step: 4,
        onboardingStatus: "PROFILE_COMPLETED",
        profileCompleted: true,
        sharingLinkUnlocked: true,
        updatedAt: nowIso,
      });
    }

    // 5. Link businessId to any pending subscriptions and payment records
    if (db) {
      try {
        const batch = db.batch();

        const [userSubsByUserId, userSubsByUid] = await Promise.all([
          db.collection("subscriptions").where("user_id", "==", userId).get(),
          db.collection("subscriptions").where("uid", "==", userId).get(),
        ]);

        const seenSubIds = new Set<string>();
        [...userSubsByUserId.docs, ...userSubsByUid.docs].forEach((sDoc) => {
          if (!seenSubIds.has(sDoc.id)) {
            seenSubIds.add(sDoc.id);
            const sData = sDoc.data();
            if (!sData.business_id || !sData.businessId || sData.business_id.startsWith("pending_") || sData.businessId.startsWith("pending_")) {
              batch.update(sDoc.ref, {
                businessId,
                business_id: businessId,
                businessSlug: cleanSlug,
                businessName: validated.name.trim(),
                updated_at: nowIso,
                updatedAt: nowIso,
              });
            }
          }
        });

        await batch.commit();
      } catch (batchErr) {
        console.warn("Notice updating linked sub references:", batchErr);
      }
    }

    // 6. Non-blocking email alert to customers watching this PIN code or city (if email key configured)
    if (db && businessData.discovery_enabled !== false && (postalClean || businessData.city)) {
      Promise.resolve()
        .then(async () => {
          const alertsSnap = await db
            .collection("discovery_area_alerts")
            .where("active", "==", true)
            .get()
            .catch(() => ({ docs: [] }));
          const resendKey = process.env.RESEND_API_KEY;
          const fromEmail = process.env.EMAIL_FROM || "VISROSLOT <onboarding@resend.dev>";
          if (!resendKey || resendKey.includes("placeholder")) return;

          const bCityLower = String(businessData.city || "").trim().toLowerCase();
          const matchedEmails = new Set<string>();
          for (const d of alertsSnap.docs || []) {
            const al = d.data() || {};
            if (!al.email || !String(al.email).includes("@")) continue;
            const alPostal = String(al.postal_code || "").trim();
            const alCity = String(al.city || "").trim().toLowerCase();
            const postalMatch = Boolean(postalClean && alPostal && alPostal === postalClean);
            const cityMatch = Boolean(bCityLower && alCity && (bCityLower.includes(alCity) || alCity.includes(bCityLower)));
            if (postalMatch || cityMatch) matchedEmails.add(String(al.email).trim());
          }

          for (const toEmail of Array.from(matchedEmails).slice(0, 20)) {
            await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${resendKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                from: fromEmail,
                to: [toEmail],
                subject: `New ${businessData.category} registered near you on VISROSLOT: ${businessData.name}`,
                html: `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #D8DED8;border-radius:14px;"><h2 style="color:#046A38;margin-top:0;">New Store Registered Nearby</h2><p><strong>${businessData.name}</strong> (${businessData.category}) just registered in <strong>${businessData.city || ""}${postalClean ? ` · PIN ${postalClean}` : ""}</strong>.</p><p>View live services, prices, and slots:</p><p><a href="${bookingUrl}" style="display:inline-block;padding:10px 18px;background:#046A38;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">Open Store &amp; Book Appointment</a></p></div>`,
              }),
            }).catch(() => {});
          }
        })
        .catch(() => {});
    }

    return NextResponse.json({
      success: true,
      businessId,
      slug: cleanSlug,
      bookingUrl,
      publicBookingStatus: "ACTIVE",
      location: {
        address: finalAddress,
        area: areaClean,
        city: cityClean,
        district: districtClean,
        state: stateClean,
        postalCode: postalClean,
      },
      message: "Business profile created successfully. Booking link unlocked!",
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "VALIDATION_FAILED", message: err.errors[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }
    console.error("Profile creation error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: err.message || "Failed to create business profile." },
      { status: 500 }
    );
  }
}
