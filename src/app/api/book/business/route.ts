import { NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { checkBusinessBookingQuota } from "@/lib/subscription/quota";
import { verifyPostTrialDeductionAndEnforcePause } from "@/lib/subscription/autopayLifecycle";
import { findLatestVerifiedCommercialPayment } from "@/lib/subscription/planEntitlements";
import {
  findBusinessBySlugRest,
  fetchCollectionRest,
  getStarterServicesForBusiness,
} from "@/lib/firebase/firestoreRest";

const DEFAULT_DEMO_SALON = {
  id: "2715CnLUsE7SU6ylo9EU",
  name: "VISROSLOT Demo Salon & Wellness",
  slug: "demo-salon",
  category: "Salon & Wellness",
  description: "Premier styling salon offering precision haircuts, luxury beard grooming, therapeutic facials, and complete aesthetic care.",
  phone: "+91 98765 43210",
  email: "demo@visroslot.com",
  address: "Suite 101, Luxury Boulevard, Bangalore",
  location: {
    address: "Suite 101, Luxury Boulevard, Bangalore",
    city: "Bangalore",
    state: "Karnataka",
    postalCode: "560001",
    latitude: 12.9716,
    longitude: 77.5946,
  },
  is_active: true,
  lifetime_free: true,
  payment_verified: true,
  is_paid: true,
  subscription_status: "active",
  owner_id: "system",
  owner_email: "support@visroslot.com",
  buffer_time_mins: 15,
  advance_notice_hours: 1,
  booking_window_days: 30,
  cancellation_buffer_hours: 2,
  working_hours: {
    monday: { isOpen: true, open: "09:00", close: "20:00" },
    tuesday: { isOpen: true, open: "09:00", close: "20:00" },
    wednesday: { isOpen: true, open: "09:00", close: "20:00" },
    thursday: { isOpen: true, open: "09:00", close: "20:00" },
    friday: { isOpen: true, open: "09:00", close: "21:00" },
    saturday: { isOpen: true, open: "09:00", close: "21:00" },
    sunday: { isOpen: true, open: "10:00", close: "18:00" },
  },
};

function sanitizePublicBusiness(raw: Record<string, any> | null | undefined) {
  if (!raw || typeof raw !== "object") return raw;
  const {
    owner_email: _ownerEmail,
    owner_id: _ownerId,
    ownerUid: _ownerUid,
    owner_uid: _ownerUidSnake,
    owner_phone: _ownerPhone,
    upi_id: _upiId,
    razorpay_customer_id: _rzpCustomerId,
    razorpay_subscription_id: _rzpSubId,
    razorpay_order_id: _rzpOrderId,
    razorpay_payment_id: _rzpPayId,
    subscription_id: _subId,
    sessions_revoked_at: _revokedAt,
    ...publicFields
  } = raw;
  return publicFields;
}

const DEFAULT_DEMO_SERVICES = [
  {
    id: "srv-demo-1",
    name: "Precision Haircut & Styling",
    duration: 35,
    price: 500,
    description: "Consultation, precision scissor & clipper cut, wash, and luxury finish styling.",
    category: "Hair Care",
    is_active: true,
    business_id: "2715CnLUsE7SU6ylo9EU",
  },
  {
    id: "srv-demo-2",
    name: "Luxury Beard Grooming & Hot Towel",
    duration: 30,
    price: 350,
    description: "Razor shaping, beard oil conditioning, and soothing hot towel relaxation.",
    category: "Grooming",
    is_active: true,
    business_id: "2715CnLUsE7SU6ylo9EU",
  },
  {
    id: "srv-demo-3",
    name: "Deep Cleansing & Glowing Facial",
    duration: 60,
    price: 1200,
    description: "Skin exfoliation, blackhead extraction, rejuvenating massage, and organic gold mask.",
    category: "Facial & Skin",
    is_active: true,
    business_id: "2715CnLUsE7SU6ylo9EU",
  },
  {
    id: "srv-demo-4",
    name: "Complete Royal Spa & Grooming Package",
    duration: 90,
    price: 2499,
    description: "Haircut, luxury facial, beard grooming, and head massage experience.",
    category: "Package",
    is_active: true,
    business_id: "2715CnLUsE7SU6ylo9EU",
  },
];

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const slug = searchParams.get("slug");

  if (!slug) {
    return NextResponse.json({ error: "Slug is required" }, { status: 400 });
  }

  const cleanSlug = slug.toLowerCase().trim();
  const isDemo = cleanSlug === "demo" || cleanSlug === "sample" || cleanSlug === "demo-salon";

  const { db, isConfigured } = getFirebaseAdmin();
  if (!db || !isConfigured) {
    if (isDemo) {
      return NextResponse.json(
        {
          business: sanitizePublicBusiness(DEFAULT_DEMO_SALON),
          services: DEFAULT_DEMO_SERVICES,
          quotaCheck: {
            isQuotaReached: false,
            quota: "UNLIMITED",
            currentUsage: 0,
            isUnlimited: true,
            canAcceptBooking: true,
            status: "ACTIVE",
            businessId: "2715CnLUsE7SU6ylo9EU",
            plan: "business",
            isLifetimeFree: true,
          },
          isRedirect: cleanSlug !== "demo-salon",
          canonicalSlug: "demo-salon",
        },
        {
          headers: {
            "Cache-Control": "public, max-age=10, s-maxage=60, stale-while-revalidate=120",
          },
        }
      );
    }

    // Attempt fast Firestore REST resolution (zero service-account required)
    const restBiz = await findBusinessBySlugRest(cleanSlug);
    if (restBiz) {
      if (db) {
        const enforcement = await verifyPostTrialDeductionAndEnforcePause({
          db,
          businessId: restBiz.id,
          syncWithRazorpay: true,
        });
        if (enforcement.paused) {
          return NextResponse.json(
            {
              error: "BOOKINGS_PAUSED",
              heading: "Bookings Temporarily Unavailable",
              message:
                "This business's booking service is temporarily paused. Please contact the business directly.",
              isPaused: true,
              reason: enforcement.pauseReason || "RENEWAL_PENDING",
            },
            { status: 403 }
          );
        }
      } else if (
        String(restBiz.publicBookingStatus || "").toUpperCase() === "PAUSED" &&
        (String(restBiz.publicBookingPauseReason || "") === "MANUALLY_PAUSED" ||
          (!restBiz.lifetime_free &&
            (restBiz.owner_email || "").toLowerCase() !== "rajkumar50036@gmail.com" &&
            !(restBiz.is_trial && restBiz.trial_ends_at && new Date(restBiz.trial_ends_at) > new Date())))
      ) {
        return NextResponse.json(
          {
            error: "BOOKINGS_PAUSED",
            heading: "Bookings Temporarily Unavailable",
            message:
              "This business's booking service is temporarily paused. Please contact the business directly.",
            isPaused: true,
            reason: restBiz.publicBookingPauseReason || "RENEWAL_PENDING",
          },
          { status: 403 }
        );
      }
      let services: any[] = [];
      try {
        const allServices = await fetchCollectionRest("services");
        services = allServices.filter(
          (s: any) => s.business_id === restBiz.id && s.is_active !== false
        );
      } catch (e) {}

      if (!services.length) {
        services = getStarterServicesForBusiness(restBiz.id, restBiz.name || "VISROSLOT Partner");
      }

      const isBusiness =
        restBiz.lifetime_free === true ||
        (restBiz.plan || "").toLowerCase().includes("business") ||
        (restBiz.plan || "").toLowerCase().includes("999");

      return NextResponse.json(
        {
          business: sanitizePublicBusiness(restBiz),
          services,
          quotaCheck: {
            isQuotaReached: false,
            quota: isBusiness ? "UNLIMITED" : 300,
            currentUsage: 0,
            isUnlimited: isBusiness,
            canAcceptBooking: true,
            status: "ACTIVE",
            businessId: restBiz.id,
            plan: isBusiness ? "business" : "professional",
            isLifetimeFree: restBiz.lifetime_free === true,
            periodStart: new Date().toISOString(),
            periodEnd: new Date().toISOString(),
            daysActive: 1,
            daysRemaining: 30,
            totalCycleDays: 30,
          },
          isRedirect: (restBiz.slug || "").toLowerCase() !== cleanSlug,
          canonicalSlug: restBiz.slug || cleanSlug,
        },
        {
          headers: {
            "Cache-Control": "public, max-age=10, s-maxage=60, stale-while-revalidate=120",
          },
        }
      );
    }

    return NextResponse.json(
      {
        error: "NOT_FOUND",
        message: "We couldn't find this booking page. Please check the address or contact the business.",
      },
      { status: 404 }
    );
  }

  try {
    // If user accesses /book/demo or /book/sample, route directly to real flagship portal: demo-salon
    let searchSlug = cleanSlug;
    let isRedirect = false;
    if (searchSlug === "demo" || searchSlug === "sample") {
      searchSlug = "demo-salon";
      isRedirect = true;
    }

    // 1. Fetch Business from Firestore by current canonical slug
    const busQuery = await db
      .collection("businesses")
      .where("slug", "==", searchSlug)
      .where("is_active", "==", true)
      .limit(1)
      .get();

    let busDoc = busQuery.empty ? null : busQuery.docs[0];
    let canonicalSlug = searchSlug;

    // 2. If not found by canonical slug, check if this is an older alias in previous_slugs
    if (!busDoc) {
      const prevQuery = await db
        .collection("businesses")
        .where("previous_slugs", "array-contains", searchSlug)
        .where("is_active", "==", true)
        .limit(1)
        .get();

      if (!prevQuery.empty) {
        busDoc = prevQuery.docs[0];
        isRedirect = true;
        canonicalSlug = busDoc.data().slug || searchSlug;
      }
    }

    if (!busDoc) {
      const restBiz = await findBusinessBySlugRest(searchSlug);
      if (restBiz) {
        const enforcement = await verifyPostTrialDeductionAndEnforcePause({
          db,
          businessId: restBiz.id,
          syncWithRazorpay: true,
        });
        if (enforcement.paused || String(restBiz.publicBookingStatus || "").toUpperCase() === "PAUSED") {
          return NextResponse.json(
            {
              error: "BOOKINGS_PAUSED",
              heading: "Bookings Temporarily Unavailable",
              message:
                "This business's booking service is temporarily paused. Please contact the business directly.",
              isPaused: true,
              reason: enforcement.pauseReason || restBiz.publicBookingPauseReason || "RENEWAL_PENDING",
            },
            { status: 403 }
          );
        }
        let services: any[] = [];
        try {
          const allServices = await fetchCollectionRest("services");
          services = allServices.filter(
            (s: any) => s.business_id === restBiz.id && s.is_active !== false
          );
        } catch (e) {}

        if (!services.length) {
          services = getStarterServicesForBusiness(restBiz.id, restBiz.name || "VISROSLOT Partner");
        }

        const isBusiness =
          restBiz.lifetime_free === true ||
          (restBiz.plan || "").toLowerCase().includes("business") ||
          (restBiz.plan || "").toLowerCase().includes("999");

        return NextResponse.json(
          {
            business: sanitizePublicBusiness(restBiz),
            services,
            quotaCheck: {
              isQuotaReached: false,
              quota: isBusiness ? "UNLIMITED" : 300,
              currentUsage: 0,
              isUnlimited: isBusiness,
              canAcceptBooking: true,
              status: "ACTIVE",
              businessId: restBiz.id,
              plan: isBusiness ? "business" : "professional",
              isLifetimeFree: restBiz.lifetime_free === true,
              periodStart: new Date().toISOString(),
              periodEnd: new Date().toISOString(),
              daysActive: 1,
              daysRemaining: 30,
              totalCycleDays: 30,
            },
            isRedirect: (restBiz.slug || "").toLowerCase() !== searchSlug,
            canonicalSlug: restBiz.slug || searchSlug,
          },
          {
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
            },
          }
        );
      }

      if (searchSlug === "demo-salon") {
        return NextResponse.json(
          {
            business: sanitizePublicBusiness(DEFAULT_DEMO_SALON),
            services: DEFAULT_DEMO_SERVICES,
            quotaCheck: {
              isQuotaReached: false,
              quota: "UNLIMITED",
              currentUsage: 0,
              isUnlimited: true,
              canAcceptBooking: true,
              status: "ACTIVE",
              businessId: "2715CnLUsE7SU6ylo9EU",
              plan: "business",
              isLifetimeFree: true,
            },
            isRedirect,
            canonicalSlug: "demo-salon",
          },
          {
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
            },
          }
        );
      }

      return NextResponse.json(
        {
          error: "NOT_FOUND",
          message: "We couldn't find this booking page. Please check the address or contact the business.",
        },
        { status: 404 }
      );
    }

    const bData = busDoc.data();
    const isFounder =
      bData.owner_id === "vMZQTGlYSfM8adohQAZmSE3cNX02" ||
      (bData.owner_email || "").toLowerCase() === "rajkumar50036@gmail.com" ||
      bData.lifetime_free === true;

    // Execute Subscription Check, Services Query, and Quota Check in PARALLEL for maximum speed
    const pickBestSubDoc = (docs: any[]) => {
      if (!docs || !docs.length) return null;
      const sorted = [...docs].sort((a, b) => {
        const da = a.data() || {};
        const dbData = b.data() || {};
        const score = (x: any) => {
          const st = String(x.subscriptionStatus || x.status || "").toUpperCase();
          if (st === "ACTIVE") return 5;
          if (st === "TRIALING" || st === "TRIAL") return 4;
          if (
            (st === "CANCELLED" || st === "HALTED" || st === "EXPIRED") &&
            (x.trialEndAt || x.trial_end_at || x.paid_through_date || x.razorpay_subscription_id)
          ) {
            return 3;
          }
          if (st === "CANCELLED" || st === "HALTED" || st === "EXPIRED") return 2;
          return 1;
        };
        return score(dbData) - score(da) || String(dbData.updated_at || dbData.created_at || "").localeCompare(String(da.updated_at || da.created_at || ""));
      });
      return sorted[0];
    };

    const subPromise = isFounder
      ? Promise.resolve({ isPaid: true, isTrial: false, isExpired: false, withinActiveTrial: false, subData: null })
      : Promise.all([
          db.collection("subscriptions").where("business_id", "==", busDoc.id).get().catch(() => ({ docs: [] })),
          bData.owner_id
            ? db.collection("subscriptions").where("user_id", "==", bData.owner_id).get().catch(() => ({ docs: [] }))
            : Promise.resolve({ docs: [] }),
        ])
          .then(([subSnap, userSubSnap]) => {
            const seenIds = new Set<string>();
            const allDocs: any[] = [];
            for (const d of [...(subSnap.docs || []), ...(userSubSnap.docs || [])]) {
              if (!seenIds.has(d.id)) {
                seenIds.add(d.id);
                allDocs.push(d);
              }
            }
            const docToUse = pickBestSubDoc(allDocs);
            if (!docToUse) {
              const bTrialEnd = bData.trial_ends_at || bData.subscription_expires_at;
              const bInTrial = Boolean(bData.is_trial === true && bTrialEnd && new Date(bTrialEnd) > new Date());
              const bPaidActive = Boolean(
                bData.payment_verified === true &&
                  String(bData.subscription_status || "").toLowerCase() === "active" &&
                  (!bData.paid_through_date || new Date(bData.paid_through_date) > new Date())
              );
              return { isPaid: bPaidActive, isTrial: Boolean(bData.is_trial), isExpired: false, withinActiveTrial: bInTrial, subData: null };
            }
            const sData = docToUse.data();
            const sStatus = (sData.subscriptionStatus || sData.status || "").toUpperCase();
            const now = new Date();
            const trialEndStr = sData.trialEndAt || sData.trial_end_at || sData.trial_ends_at || bData.trial_ends_at || sData.expires_at;
            const isTrial = Boolean(sStatus === "TRIALING" || sStatus === "TRIAL" || (sStatus !== "ACTIVE" && (sData.is_trial === true || bData.is_trial === true)));
            const withinActiveTrial = Boolean(isTrial && sStatus !== "ACTIVE" && trialEndStr && new Date(trialEndStr) > now);
            const paidUntilStr = sData.paidThrough || sData.paid_through_date || sData.expires_at;
            const isPaidActive = Boolean(
              (sStatus === "ACTIVE" || sStatus === "AUTHENTICATED" || (!isTrial && sStatus === "CANCELLED")) &&
                (!paidUntilStr || new Date(paidUntilStr) >= now)
            );
            const isExpired =
              !withinActiveTrial &&
              !isPaidActive &&
              (sStatus === "EXPIRED" ||
                (isTrial && trialEndStr && new Date(trialEndStr) < now) ||
                (!isTrial && paidUntilStr && new Date(paidUntilStr) < now));

            return {
              isPaid: isPaidActive,
              isTrial,
              isExpired,
              withinActiveTrial,
              subData: sData,
            };
          })
          .catch(() => ({ isPaid: true, isTrial: false, isExpired: false, withinActiveTrial: false, subData: null }));

    const srvPromise = db
      .collection("services")
      .where("business_id", "==", busDoc.id)
      .where("is_active", "==", true)
      .get()
      .then((srvQuery: any) =>
        srvQuery.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }))
      )
      .catch(() => []);

    const isBusiness =
      isFounder ||
      bData.lifetime_free === true ||
      bData.is_unlimited === true ||
      (bData.plan || "").toLowerCase().includes("business") ||
      (bData.plan || "").toLowerCase().includes("999");

    const quotaPromise = isFounder || bData.lifetime_free
      ? Promise.resolve({
          isQuotaReached: false,
          quota: "UNLIMITED",
          currentUsage: 0,
          isUnlimited: true,
          canAcceptBooking: true,
          status: "ACTIVE" as const,
          businessId: busDoc.id,
          plan: "business" as const,
          isLifetimeFree: true,
          periodStart: new Date().toISOString(),
          periodEnd: new Date().toISOString(),
          daysActive: 1,
          daysRemaining: "LIFETIME" as const,
          totalCycleDays: "LIFETIME" as const,
        })
      : checkBusinessBookingQuota(db, busDoc.id).catch(() => ({
          isQuotaReached: false,
          quota: isBusiness ? "UNLIMITED" : 300,
          currentUsage: 0,
          isUnlimited: isBusiness,
          canAcceptBooking: true,
          status: "ACTIVE" as const,
          businessId: busDoc.id,
          plan: isBusiness ? "business" : "professional" as const,
          isLifetimeFree: false,
          periodStart: new Date().toISOString(),
          periodEnd: new Date().toISOString(),
          daysActive: 1,
          daysRemaining: 30,
          totalCycleDays: 30,
        }));

    const [subResult, services, quotaCheck] = await Promise.all([
      subPromise,
      srvPromise,
      quotaPromise,
    ]);

    const now = new Date();
    const inActiveTrialWindow = Boolean(
      subResult.withinActiveTrial ||
        (!isFounder &&
          !bData.lifetime_free &&
          (bData.is_trial === true || subResult.isTrial) &&
          (bData.trial_ends_at || subResult.subData?.trialEndAt || subResult.subData?.trial_end_at) &&
          new Date(
            bData.trial_ends_at || subResult.subData?.trialEndAt || subResult.subData?.trial_end_at
          ) > now)
    );

    let isBusExpired =
      !isFounder &&
      !bData.lifetime_free &&
      !inActiveTrialWindow &&
      !subResult.isPaid &&
      (subResult.isExpired ||
        (quotaCheck as any)?.isExpired === true ||
        (bData.subscription_expires_at && new Date(bData.subscription_expires_at) < now) ||
        (bData.subscription_status || "").toLowerCase() === "expired");

    // RULE 1: NEVER pause during the 7-day trial window or when paid; self-heal stale PAUSED flags
    const isManuallyPaused =
      String(bData.publicBookingStatus || "").toUpperCase() === "PAUSED" &&
      String(bData.publicBookingPauseReason || "").toUpperCase() === "MANUALLY_PAUSED";
    let isExplicitlyPaused =
      !isFounder &&
      !bData.lifetime_free &&
      !inActiveTrialWindow &&
      (isManuallyPaused ||
        (!subResult.isPaid &&
          (bData.publicBookingStatus === "PAUSED" ||
            (bData.subscription_status || "").toLowerCase() === "halted" ||
            (bData.subscription_status || "").toLowerCase() === "cancelled" ||
            (bData.subscription_status || "").toLowerCase() === "payment_failed")));

    const starterQuotaHit = Boolean((quotaCheck as any)?.isQuotaReached === true && (quotaCheck as any)?.canAcceptBooking === false);

    if ((inActiveTrialWindow || subResult.isPaid) && !starterQuotaHit && bData.publicBookingStatus === "PAUSED" && !isManuallyPaused) {
      // Self-heal stale PAUSED flag whenever trial or paid subscription is verified active
      verifyPostTrialDeductionAndEnforcePause({
        db,
        businessId: busDoc.id,
        syncWithRazorpay: false,
      }).catch(() => {});
    } else if (!inActiveTrialWindow && !isManuallyPaused && !starterQuotaHit && (isExplicitlyPaused || isBusExpired || (quotaCheck as any)?.isPaused === true) && !isFounder && !bData.lifetime_free) {
      // Check Razorpay & payment records and unpause immediately if paid/renewed
      const checkRes = await verifyPostTrialDeductionAndEnforcePause({
        db,
        businessId: busDoc.id,
        syncWithRazorpay: true,
      }).catch(() => null);
      if (checkRes && !checkRes.paused && (checkRes.deducted || checkRes.status === "ACTIVE" || checkRes.status === "TRIALING")) {
        isExplicitlyPaused = false;
        isBusExpired = false;
      }
    }

    if (
      !inActiveTrialWindow &&
      (isExplicitlyPaused ||
        isBusExpired ||
        (quotaCheck as any)?.canAcceptBooking === false ||
        (quotaCheck as any)?.isPaused === true)
    ) {
      const pauseReason =
        (quotaCheck as any)?.publicBookingPauseReason ||
        bData.publicBookingPauseReason ||
        (isBusExpired ? "PLAN_EXPIRED" : "RENEWAL_PENDING");
      if (String(bData.publicBookingStatus || "").toUpperCase() !== "PAUSED") {
        db.collection("businesses")
          .doc(busDoc.id)
          .set(
            {
              publicBookingStatus: "PAUSED",
              publicBookingPauseReason: pauseReason,
              booking_quota_reached: Boolean((quotaCheck as any)?.isQuotaReached),
              updated_at: new Date().toISOString(),
            },
            { merge: true }
          )
          .catch(() => {});
      }
      return NextResponse.json(
        {
          error: "BOOKINGS_PAUSED",
          heading: "Bookings Temporarily Unavailable",
          message:
            (quotaCheck as any)?.upgradeMessage ||
            "This business's booking service is temporarily paused. Please contact the business directly.",
          isPaused: true,
          isExpired: isBusExpired,
          reason: pauseReason,
        },
        { status: 403 }
      );
    }

    // RULE 2: Backend payment & trial verification before unlocking the public booking link
    let hasBackendVerifiedPayment = Boolean(
      subResult.isPaid ||
        bData.payment_verified === true ||
        bData.paymentVerified === true ||
        bData.plan === "test-access"
    );

    if (!hasBackendVerifiedPayment && !inActiveTrialWindow && !isFounder && !bData.lifetime_free) {
      const latestVerifiedPay = await findLatestVerifiedCommercialPayment(db, {
        businessId: busDoc.id,
        userId: bData.owner_id || null,
      }).catch(() => null);

      if (latestVerifiedPay?.created_at) {
        const cycleDays =
          String(latestVerifiedPay.billing_period || latestVerifiedPay.billing_cycle || "").toLowerCase() === "yearly"
            ? 365
            : 30;
        const payTime = new Date(latestVerifiedPay.created_at).getTime();
        if (Number.isFinite(payTime) && payTime + cycleDays * 86400 * 1000 > Date.now()) {
          hasBackendVerifiedPayment = true;
          const nextValidIso = new Date(payTime + cycleDays * 86400 * 1000).toISOString();
          db.collection("businesses")
            .doc(busDoc.id)
            .set(
              {
                payment_verified: true,
                paymentVerified: true,
                sharing_link_unlocked: true,
                sharingLinkUnlocked: true,
                subscription_status: "active",
                subscriptionStatus: "ACTIVE",
                publicBookingStatus: "ACTIVE",
                publicBookingPauseReason: null,
                paid_through_date: nextValidIso,
                subscription_expires_at: nextValidIso,
                updated_at: new Date().toISOString(),
              },
              { merge: true }
            )
            .catch(() => {});
        }
      }
    }

    const isTrialActive = subResult.isTrial && !(quotaCheck as any)?.isQuotaReached && !isBusExpired;
    if (!hasBackendVerifiedPayment && !inActiveTrialWindow && !isTrialActive && !isFounder && !bData.lifetime_free) {
      return NextResponse.json(
        {
          error: "BOOKINGS_PAUSED",
          heading: "Bookings Temporarily Unavailable",
          message:
            "This business's booking service requires an active plan or trial. Please contact the business directly.",
          isInactive: true,
          isUnpaid: true,
          isPaused: true,
        },
        { status: 403 }
      );
    }

    const business = sanitizePublicBusiness({ ...bData, id: busDoc.id });
    let holidayDates: string[] = [];
    try {
      const holSnap = await db.collection("business_holidays").where("business_id", "==", busDoc.id).get();
      holidayDates = holSnap.docs
        .map((d: any) => String((d.data() as any)?.date || (d.data() as any)?.holiday_date || "").slice(0, 10))
        .filter(Boolean);
    } catch {}

    return NextResponse.json(
      {
        business,
        holidayDates,
        services,
        quotaCheck,
        isRedirect,
        canonicalSlug,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=10, s-maxage=60, stale-while-revalidate=120",
        },
      }
    );
  } catch (err: any) {
    if (isDemo) {
      return NextResponse.json(
        {
          business: sanitizePublicBusiness(DEFAULT_DEMO_SALON),
          services: DEFAULT_DEMO_SERVICES,
          quotaCheck: {
            isQuotaReached: false,
            quota: "UNLIMITED",
            currentUsage: 0,
            isUnlimited: true,
            canAcceptBooking: true,
            status: "ACTIVE",
            businessId: "2715CnLUsE7SU6ylo9EU",
            plan: "business",
            isLifetimeFree: true,
          },
          isRedirect: cleanSlug !== "demo-salon",
          canonicalSlug: "demo-salon",
        },
        {
          headers: {
            "Cache-Control": "public, max-age=10, s-maxage=60, stale-while-revalidate=120",
          },
        }
      );
    }
    try {
      const restBiz = await findBusinessBySlugRest(cleanSlug);
      if (restBiz) {
        if (
          restBiz.publicBookingStatus === "PAUSED" &&
          !restBiz.lifetime_free &&
          (restBiz.owner_email || "").toLowerCase() !== "rajkumar50036@gmail.com" &&
          !(restBiz.is_trial && restBiz.trial_ends_at && new Date(restBiz.trial_ends_at) > new Date())
        ) {
          return NextResponse.json(
            {
              error: "BOOKINGS_PAUSED",
              heading: "Bookings Temporarily Unavailable",
              message:
                "This business's booking service is temporarily paused. Please contact the business directly.",
              isPaused: true,
              reason: restBiz.publicBookingPauseReason || "RENEWAL_PENDING",
            },
            { status: 403 }
          );
        }
        let services: any[] = [];
        try {
          const allServices = await fetchCollectionRest("services");
          services = allServices.filter(
            (s: any) => s.business_id === restBiz.id && s.is_active !== false
          );
        } catch (e) {}

        if (!services.length) {
          services = getStarterServicesForBusiness(restBiz.id, restBiz.name || "VISROSLOT Partner");
        }

        const isBusiness =
          restBiz.lifetime_free === true ||
          (restBiz.plan || "").toLowerCase().includes("business") ||
          (restBiz.plan || "").toLowerCase().includes("999");

        return NextResponse.json(
          {
            business: sanitizePublicBusiness(restBiz),
            services,
            quotaCheck: {
              isQuotaReached: false,
              quota: isBusiness ? "UNLIMITED" : 300,
              currentUsage: 0,
              isUnlimited: isBusiness,
              canAcceptBooking: true,
              status: "ACTIVE",
              businessId: restBiz.id,
              plan: isBusiness ? "business" : "professional",
              isLifetimeFree: restBiz.lifetime_free === true,
              periodStart: new Date().toISOString(),
              periodEnd: new Date().toISOString(),
              daysActive: 1,
              daysRemaining: 30,
              totalCycleDays: 30,
            },
            isRedirect: (restBiz.slug || "").toLowerCase() !== cleanSlug,
            canonicalSlug: restBiz.slug || cleanSlug,
          },
          {
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
            },
          }
        );
      }
    } catch (restErr) {}

    return NextResponse.json(
      { error: "SERVER_ERROR", message: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
