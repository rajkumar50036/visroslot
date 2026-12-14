import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { findNextConfirmedSlotAndStatusForBusiness } from "@/lib/booking/slotAvailability";
import {
  assessStoreCoordinateIntegrity,
  buildDirectionsUrlForBusiness,
  businessMatchesCategoryFilter,
  formatBusinessFullAddress,
  haversineDistanceKm,
  isValidCoordinatePair,
  normalizeCategorySlug,
  normalizeServiceComparisonKey,
} from "@/lib/discovery/geo";
import {
  BusinessVerificationStatus,
  DiscoveryPriceComparisonGroup,
  DiscoveryServiceHighlight,
  DiscoveryStoreCardItem,
  PublicProfileStatus,
} from "@/types/database";

export type DiscoverySortMode = "recommended" | "nearest" | "price_low" | "rating_high";

export interface DiscoveryQueryParams {
  lat?: number | null;
  lng?: number | null;
  city?: string | null;
  area?: string | null;
  postalCode?: string | null;
  q?: string | null;
  category?: string | null;
  service?: string | null;
  radiusKm?: number | null;
  autoExpand?: boolean;
  sort?: DiscoverySortMode;
  verifiedOnly?: boolean;
  availableOnly?: boolean;
  maxPrice?: number | null;
  page?: number;
  limit?: number;
  excludeBusinessId?: string | null;
  excludeSlug?: string | null;
  requireCoordinates?: boolean;
}

export interface DiscoveryQueryResult {
  stores: DiscoveryStoreCardItem[];
  totalMatching: number;
  page: number;
  limit: number;
  hasMore: boolean;
  comparisons: DiscoveryPriceComparisonGroup[];
  availableCities: string[];
  availableServices: string[];
}

function isDemoOrInvalidBusiness(b: Record<string, any>): boolean {
  if (!b || typeof b !== "object") return true;
  if (!b.id || !b.name || !b.slug) return true;
  if (b.is_demo === true) return true;
  const slug = String(b.slug || "").trim().toLowerCase();
  if (b.id === "2715CnLUsE7SU6ylo9EU" || slug === "demo-salon") return true;
  return false;
}

function isSubscriptionEligible(b: Record<string, any>): boolean {
  if (b.lifetime_free === true) return true;
  const subStatus = String(b.subscription_status || b.subscriptionStatus || "").toLowerCase();
  if (["suspended", "cancelled", "halted", "expired", "inactive", "payment_pending"].includes(subStatus)) {
    return false;
  }
  if (b.is_trial === true && b.trial_ends_at) {
    const exp = new Date(b.trial_ends_at).getTime();
    if (Number.isFinite(exp) && exp < Date.now() && subStatus !== "active") {
      return false;
    }
  }
  return true;
}

function resolveStatuses(b: Record<string, any>): {
  verificationStatus: BusinessVerificationStatus;
  publicProfileStatus: PublicProfileStatus;
} {
  const rawVer = String(b.verification_status || "pending").toLowerCase();
  const verificationStatus: BusinessVerificationStatus =
    rawVer === "approved" || rawVer === "rejected" || rawVer === "suspended" ? rawVer : "pending";

  const rawPub = String(b.public_profile_status || "pending").toLowerCase();
  const publicProfileStatus: PublicProfileStatus =
    rawPub === "approved" || rawPub === "rejected" || rawPub === "suspended" ? rawPub : "pending";

  return { verificationStatus, publicProfileStatus };
}

function isBusinessEligibleForPublicDiscovery(b: Record<string, any>): boolean {
  if (isDemoOrInvalidBusiness(b)) return false;
  if (b.is_active === false) return false;
  if (String(b.publicBookingStatus || "ACTIVE").toUpperCase() === "PAUSED") return false;
  // Opt-out explicitly disables discovery; existing VISROSLOT businesses default to eligible
  if (b.discovery_enabled === false) return false;

  const { verificationStatus, publicProfileStatus } = resolveStatuses(b);
  if (verificationStatus === "suspended" || verificationStatus === "rejected") return false;
  // Only block if public_profile_status was explicitly set to pending/rejected/suspended
  if (
    b.public_profile_status !== undefined &&
    b.public_profile_status !== null &&
    publicProfileStatus !== "approved"
  ) {
    return false;
  }
  if (!isSubscriptionEligible(b)) return false;

  const fullAddress = formatBusinessFullAddress(b);
  if (fullAddress.length < 2) return false;

  return true;
}

function pickMatchedService(
  services: DiscoveryServiceHighlight[],
  q?: string | null,
  serviceFilter?: string | null
): DiscoveryServiceHighlight {
  const term = String(serviceFilter || q || "").trim().toLowerCase();
  if (term) {
    const exactOrPartial = services.find((s) => s.name.toLowerCase().includes(term));
    if (exactOrPartial) return exactOrPartial;
    const words = term.split(/\s+/).filter((w) => w.length >= 3);
    if (words.length > 0) {
      const byWord = services.find((s) =>
        words.some((w) => s.name.toLowerCase().includes(w))
      );
      if (byWord) return byWord;
    }
  }
  return [...services].sort((a, b) => a.price - b.price)[0];
}

function resolveCurrencySymbol(b: Record<string, any>, services: DiscoveryServiceHighlight[]): string {
  if (b.currency_symbol) return String(b.currency_symbol);
  const curr = String(services[0]?.currency || b.currency || "INR").toUpperCase();
  if (curr === "INR") return "₹";
  if (curr === "USD") return "$";
  if (curr === "EUR") return "€";
  if (curr === "GBP") return "£";
  return `${curr} `;
}

function computeRecommendationScore(item: {
  verified: boolean;
  distanceKm: number | null;
  averageRating: number | null;
  totalReviews: number;
  hasConfirmedSlot: boolean;
  price: number;
  minPriceInPool: number;
  maxPriceInPool: number;
  isOutsideSelectedLocality?: boolean;
  exactServiceMatch?: boolean;
}): number {
  let score = 0;

  // 0. Exact service & locality priority (Rule: same service -> same locality -> 3km -> 5km -> 10km -> nearby)
  if (item.exactServiceMatch) {
    score += 25;
  }
  if (item.isOutsideSelectedLocality === false) {
    score += 45;
  }

  // 1. Proximity tiers: <=3km -> <=5km -> <=10km -> other nearby areas
  if (item.distanceKm !== null) {
    if (item.distanceKm <= 3) score += 35;
    else if (item.distanceKm <= 5) score += 25;
    else if (item.distanceKm <= 10) score += 15;
    else score += 5;
    score += Math.max(0, 15 - item.distanceKm * 0.5);
  } else {
    score += 10;
  }

  // 2. Live bookable availability (0 or 22 points)
  if (item.hasConfirmedSlot) {
    score += 22;
  }

  // 3. Verified business status (0 or 18 points)
  if (item.verified) {
    score += 18;
  }

  // 4. Genuine rating & review confidence (0 - 18 points)
  if (item.averageRating !== null && item.totalReviews > 0) {
    const confidence = Math.min(1, item.totalReviews / 10);
    score += (item.averageRating / 5) * 14 + confidence * 4;
  }

  // 5. Price value factor (0 - 7 points; never dominates ranking alone)
  if (item.maxPriceInPool > item.minPriceInPool) {
    const ratio = (item.maxPriceInPool - item.price) / (item.maxPriceInPool - item.minPriceInPool);
    score += Math.max(0, Math.min(7, ratio * 7));
  }

  return score;
}

export async function queryEligibleStores(
  params: DiscoveryQueryParams
): Promise<DiscoveryQueryResult> {
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(24, Math.max(1, Number(params.limit) || 12));

  const { db, isConfigured } = getFirebaseAdmin();
  if (!db || !isConfigured) {
    return {
      stores: [],
      totalMatching: 0,
      page,
      limit,
      hasMore: false,
      comparisons: [],
      availableCities: [],
      availableServices: [],
    };
  }

  // Fetch core collections in parallel cleanly via Firestore REST
  const [businessesSnap, servicesSnap, reviewsSnap, subsSnap] = await Promise.all([
    db.collection("businesses").get().catch(() => ({ docs: [] })),
    db.collection("services").get().catch(() => ({ docs: [] })),
    db.collection("reviews").get().catch(() => ({ docs: [] })),
    db.collection("subscriptions").get().catch(() => ({ docs: [] })),
  ]);

  // Index subscription docs by business_id and user_id to exclude paused / expired stores consistently with /api/book/business
  const subsByBiz = new Map<string, Array<{ id: string; data: Record<string, any> }>>();
  const subsByUser = new Map<string, Array<{ id: string; data: Record<string, any> }>>();
  for (const sd of subsSnap.docs || []) {
    const sData = sd.data?.() || {};
    const entry = { id: sd.id, data: sData };
    if (sData.business_id) {
      const arr = subsByBiz.get(sData.business_id) || [];
      arr.push(entry);
      subsByBiz.set(sData.business_id, arr);
    }
    if (sData.user_id) {
      const arr = subsByUser.get(sData.user_id) || [];
      arr.push(entry);
      subsByUser.set(sData.user_id, arr);
    }
  }

  const isBusinessBookableNow = (b: Record<string, any>): boolean => {
    if (b.lifetime_free === true) return true;
    if (String(b.owner_email || "").toLowerCase() === "rajkumar50036@gmail.com") return true;

    const mergedMap = new Map<string, Record<string, any>>();
    for (const item of subsByBiz.get(b.id) || []) mergedMap.set(item.id, item.data);
    if (b.owner_id) {
      for (const item of subsByUser.get(b.owner_id) || []) mergedMap.set(item.id, item.data);
    }
    const allDocs = Array.from(mergedMap.values());
    if (allDocs.length === 0) {
      return isSubscriptionEligible(b);
    }

    const scoreSub = (x: Record<string, any>) => {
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

    allDocs.sort(
      (a, bDoc) =>
        scoreSub(bDoc) - scoreSub(a) ||
        String(bDoc.updated_at || bDoc.created_at || "").localeCompare(
          String(a.updated_at || a.created_at || "")
        )
    );
    const sData = allDocs[0];
    const sStatus = String(sData.subscriptionStatus || sData.status || "").toUpperCase();
    const now = new Date();
    const trialEndStr =
      sData.trialEndAt || sData.trial_end_at || sData.trial_ends_at || b.trial_ends_at || sData.expires_at;
    const isTrial = Boolean(
      sStatus === "TRIALING" ||
        sStatus === "TRIAL" ||
        (sStatus !== "ACTIVE" && (sData.is_trial === true || b.is_trial === true))
    );
    const withinActiveTrial = Boolean(
      isTrial && sStatus !== "ACTIVE" && trialEndStr && new Date(trialEndStr) > now
    );
    const paidUntilStr = sData.paidThrough || sData.paid_through_date || sData.expires_at;
    const isPaidActive = Boolean(
      (sStatus === "ACTIVE" || sStatus === "AUTHENTICATED" || (!isTrial && sStatus === "CANCELLED")) &&
        (!paidUntilStr || new Date(paidUntilStr) >= now)
    );
    const isExpired =
      !withinActiveTrial &&
      !isPaidActive &&
      (sStatus === "EXPIRED" ||
        sStatus === "HALTED" ||
        sStatus === "PAYMENT_PENDING" ||
        (isTrial && Boolean(trialEndStr) && new Date(trialEndStr) < now) ||
        (!isTrial && Boolean(paidUntilStr) && new Date(paidUntilStr) < now));

    return !isExpired && isSubscriptionEligible(b);
  };

  // Index active services per business
  const servicesByBiz = new Map<string, DiscoveryServiceHighlight[]>();
  for (const d of servicesSnap.docs || []) {
    const raw = d.data();
    if (!raw || raw.is_active === false || !raw.business_id || !raw.name) continue;
    const price = Number(raw.price);
    if (!Number.isFinite(price) || price < 0) continue;
    const list = servicesByBiz.get(raw.business_id) || [];
    list.push({
      id: d.id,
      name: String(raw.name).trim(),
      price,
      currency: String(raw.currency || "INR"),
      duration_minutes: Math.max(5, Number(raw.duration_minutes || raw.duration || 30)),
    });
    servicesByBiz.set(raw.business_id, list);
  }

  // Aggregate genuine PUBLISHED non-demo reviews per business
  const reviewsByBiz = new Map<string, { sum: number; count: number }>();
  for (const d of reviewsSnap.docs || []) {
    const r = d.data();
    if (!r || !r.business_id) continue;
    if (String(d.id || r.id || "").startsWith("rev-demo-")) continue;
    if (String(r.status || "").toUpperCase() !== "PUBLISHED") continue;
    const rating = Number(r.rating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) continue;
    const prev = reviewsByBiz.get(r.business_id) || { sum: 0, count: 0 };
    prev.sum += rating;
    prev.count += 1;
    reviewsByBiz.set(r.business_id, prev);
  }

  const hasCustomerCoords = isValidCoordinatePair(params.lat, params.lng);
  const refLat = hasCustomerCoords ? Number(params.lat) : null;
  const refLng = hasCustomerCoords ? Number(params.lng) : null;
  const radiusKm =
    params.radiusKm !== undefined && params.radiusKm !== null && Number(params.radiusKm) > 0
      ? Math.min(100, Number(params.radiusKm))
      : null;

  const excludeId = String(params.excludeBusinessId || "").trim();
  const excludeSlug = String(params.excludeSlug || "").trim().toLowerCase();
  const searchQuery = String(params.q || "").trim().toLowerCase();
  const cityQuery = String(params.city || "").trim().toLowerCase();
  const areaQuery = String(params.area || "").trim().toLowerCase();
  const postalQuery = String(params.postalCode || "").trim().toLowerCase();
  const serviceTerm = String(params.service || params.q || "").trim().toLowerCase();
  const categorySlug = normalizeCategorySlug(params.category);

  const seenBizIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const eligibleCitySet = new Map<string, string>();
  const eligibleServiceSet = new Map<string, string>();

  interface CandidateRecord {
    rawBiz: Record<string, any>;
    card: DiscoveryStoreCardItem;
    exactServiceMatch: boolean;
  }

  const candidates: CandidateRecord[] = [];

  for (const d of businessesSnap.docs || []) {
    const b = { id: d.id, ...d.data() };
    const slugLower = String(b.slug || "").trim().toLowerCase();

    if (excludeId && b.id === excludeId) continue;
    if (excludeSlug && slugLower === excludeSlug) continue;
    if (seenBizIds.has(b.id) || (slugLower && seenSlugs.has(slugLower))) continue;

    if (!isBusinessEligibleForPublicDiscovery(b)) continue;
    if (!isBusinessBookableNow(b)) continue;

    const bizServices = servicesByBiz.get(b.id) || [];
    if (bizServices.length === 0) continue;

    // Track real cities and services across all eligible VISROSLOT-registered businesses
    const rawCity = String(b.city || "").trim();
    if (rawCity) {
      const ck = rawCity.toLowerCase();
      if (!eligibleCitySet.has(ck)) eligibleCitySet.set(ck, rawCity);
    }
    for (const svc of bizServices) {
      const sk = svc.name.trim().toLowerCase();
      if (sk && !eligibleServiceSet.has(sk)) eligibleServiceSet.set(sk, svc.name.trim());
    }

    const coordCheck = assessStoreCoordinateIntegrity(b);
    const coords = coordCheck.coords;
    const coordinatesVerified = coordCheck.coordinatesVerified;

    // If a strict distance radius filter (e.g. Within 3 km / 5 km / 10 km) is requested without verified coordinates, exclude cleanly
    if (radiusKm !== null && (!hasCustomerCoords || !coords || !coordinatesVerified)) {
      continue;
    }
    if (params.requireCoordinates && (!coords || !coordinatesVerified)) {
      continue;
    }

    let distanceKm: number | null = null;
    let distanceUnavailableReason: string | null = null;
    if (hasCustomerCoords && refLat !== null && refLng !== null) {
      if (!coords || !coordinatesVerified) {
        distanceKm = null;
        distanceUnavailableReason = "Distance unavailable — store owner needs to verify GPS location";
      } else {
        distanceKm = haversineDistanceKm(refLat, refLng, coords.latitude, coords.longitude);
        if (radiusKm !== null && distanceKm > radiusKm) {
          continue;
        }
      }
    }

    console.info("[VISROSLOT Discovery Distance Audit]", {
      storeId: b.id,
      businessName: String(b.name || ""),
      registeredAddress: formatBusinessFullAddress(b),
      savedLatitude: coords?.latitude ?? null,
      savedLongitude: coords?.longitude ?? null,
      coordinateValidationStatus: coordCheck.validationStatus,
      coordinatesVerified,
      calculatedDistanceKm: distanceKm,
      distanceMethod: distanceKm !== null ? "haversine_straight_line" : "unavailable",
    });

    const fullAddrLower = formatBusinessFullAddress(b).toLowerCase();
    const bizPostalLower = String(b.postal_code || b.pincode || "").trim().toLowerCase();
    const bizCityLower = String(b.city || "").trim().toLowerCase();

    const hasLocalityTarget = Boolean(postalQuery || areaQuery || cityQuery);
    let isOutsideSelectedLocality = false;
    if (hasLocalityTarget) {
      const matchesPostal = postalQuery
        ? bizPostalLower === postalQuery || fullAddrLower.includes(postalQuery)
        : true;
      const matchesArea = areaQuery ? fullAddrLower.includes(areaQuery) : true;
      const matchesCity = cityQuery
        ? bizCityLower.includes(cityQuery) || fullAddrLower.includes(cityQuery)
        : true;

      const exactLocalityMatch = matchesPostal && matchesArea && matchesCity;
      if (!exactLocalityMatch) {
        if (hasCustomerCoords && distanceKm !== null) {
          // Nearby locality within selected radius (clearly labeled "Nearby area" on card)
          isOutsideSelectedLocality = true;
        } else if (cityQuery && matchesCity && (areaQuery || postalQuery)) {
          // Sub-area/PIN didn't match, but store is in the same city as a nearby area
          isOutsideSelectedLocality = true;
        } else {
          continue;
        }
      }
    }

    if (categorySlug !== "all" && !businessMatchesCategoryFilter(b, bizServices, categorySlug)) {
      continue;
    }

    if (searchQuery) {
      const searchable = [
        b.name,
        b.category,
        b.description,
        formatBusinessFullAddress(b),
        ...bizServices.map((s) => s.name),
      ]
        .join(" ")
        .toLowerCase();
      if (!searchable.includes(searchQuery)) continue;
    }

    const { verificationStatus, publicProfileStatus } = resolveStatuses(b);
    const verified = verificationStatus === "approved";
    if (params.verifiedOnly && !verified) continue;

    const matchedService = pickMatchedService(bizServices, params.q, params.service);
    const exactServiceMatch = Boolean(
      serviceTerm && matchedService.name.toLowerCase().includes(serviceTerm)
    );
    if (params.maxPrice && matchedService.price > params.maxPrice) continue;

    const reviewAgg = reviewsByBiz.get(b.id);
    const totalReviews = reviewAgg ? reviewAgg.count : 0;
    const averageRating =
      reviewAgg && reviewAgg.count > 0 ? Math.round((reviewAgg.sum / reviewAgg.count) * 10) / 10 : null;

    const photoUrl =
      (Array.isArray(b.store_photos) && b.store_photos.find((p: any) => typeof p === "string" && p.trim())) ||
      b.cover_image_url ||
      null;

    const currencySymbol = resolveCurrencySymbol(b, bizServices);
    const sortedServices = [...bizServices].sort((a, bSvc) => a.price - bSvc.price);

    seenBizIds.add(b.id);
    if (slugLower) seenSlugs.add(slugLower);

    candidates.push({
      rawBiz: b,
      exactServiceMatch,
      card: {
        id: b.id,
        name: String(b.name).trim(),
        slug: String(b.slug).trim(),
        category: String(b.category || "Service"),
        description: b.description || null,
        logoUrl: b.logo_url || null,
        photoUrl,
        verified,
        verificationStatus,
        publicProfileStatus,
        address: formatBusinessFullAddress(b),
        city: String(b.city || ""),
        state: b.state || null,
        postalCode: b.postal_code || null,
        latitude: coordinatesVerified && coords ? coords.latitude : null,
        longitude: coordinatesVerified && coords ? coords.longitude : null,
        coordinatesVerified,
        distanceKm,
        distanceUnavailableReason,
        isOutsideSelectedLocality,
        directionsUrl: buildDirectionsUrlForBusiness(b),
        matchedService,
        services: sortedServices,
        startingPrice: sortedServices[0].price,
        currencySymbol,
        averageRating,
        totalReviews,
        isOpenNow: null,
        hoursLabel: null,
        nextAvailableSlot: null,
      },
    });
  }

  const availableCities = Array.from(eligibleCitySet.values()).sort((a, b) => a.localeCompare(b));
  const availableServices = Array.from(eligibleServiceSet.values()).sort((a, b) => a.localeCompare(b));

  if (candidates.length === 0) {
    return {
      stores: [],
      totalMatching: 0,
      page,
      limit,
      hasMore: false,
      comparisons: [],
      availableCities,
      availableServices,
    };
  }

  const prices = candidates.map((c) => c.card.matchedService.price);
  const minPriceInPool = Math.min(...prices);
  const maxPriceInPool = Math.max(...prices);
  const sortMode: DiscoverySortMode = params.sort || "recommended";

  // Sort ALL eligible candidates by nearest Haversine distance / score BEFORE checking slots & hours
  // so newly registered nearby stores anywhere in India are never missed past arbitrary pool slices.
  candidates.sort((a, b) => {
    if (sortMode === "nearest") {
      const da = a.card.distanceKm ?? Number.MAX_SAFE_INTEGER;
      const dbDist = b.card.distanceKm ?? Number.MAX_SAFE_INTEGER;
      if (da !== dbDist) return da - dbDist;
    } else if (sortMode === "price_low") {
      if (a.card.matchedService.price !== b.card.matchedService.price) {
        return a.card.matchedService.price - b.card.matchedService.price;
      }
      const da = a.card.distanceKm ?? Number.MAX_SAFE_INTEGER;
      const dbDist = b.card.distanceKm ?? Number.MAX_SAFE_INTEGER;
      if (da !== dbDist) return da - dbDist;
    } else if (sortMode === "rating_high") {
      const ra = a.card.averageRating ?? -1;
      const rb = b.card.averageRating ?? -1;
      if (rb !== ra) return rb - ra;
      if (b.card.totalReviews !== a.card.totalReviews) {
        return b.card.totalReviews - a.card.totalReviews;
      }
    }

    const scoreA = computeRecommendationScore({
      verified: a.card.verified,
      distanceKm: a.card.distanceKm,
      averageRating: a.card.averageRating,
      totalReviews: a.card.totalReviews,
      hasConfirmedSlot: false,
      price: a.card.matchedService.price,
      minPriceInPool,
      maxPriceInPool,
      isOutsideSelectedLocality: a.card.isOutsideSelectedLocality,
      exactServiceMatch: a.exactServiceMatch,
    });
    const scoreB = computeRecommendationScore({
      verified: b.card.verified,
      distanceKm: b.card.distanceKm,
      averageRating: b.card.averageRating,
      totalReviews: b.card.totalReviews,
      hasConfirmedSlot: false,
      price: b.card.matchedService.price,
      minPriceInPool,
      maxPriceInPool,
      isOutsideSelectedLocality: b.card.isOutsideSelectedLocality,
      exactServiceMatch: b.exactServiceMatch,
    });
    return scoreB - scoreA;
  });

  // Progressive Indian radius tiers: <=10 km (covers 3km/5km/10km) -> <=25 km metro/mandal -> nationwide
  let effectiveCandidates = (() => {
    if (params.autoExpand && radiusKm === null && hasCustomerCoords) {
      const withinTenKm = candidates.filter(
        (c) => c.card.distanceKm !== null && c.card.distanceKm <= 10
      );
      if (withinTenKm.length > 0) return withinTenKm;

      const withinTwentyFiveKm = candidates.filter(
        (c) => c.card.distanceKm !== null && c.card.distanceKm <= 25
      );
      if (withinTwentyFiveKm.length > 0) return withinTwentyFiveKm;
    }
    return candidates;
  })();

  const startIdx = (page - 1) * limit;

  // Fetch live slot availability & working-hours open/closed status AFTER distance sorting
  const slotTargets = params.availableOnly
    ? effectiveCandidates.slice(0, 24)
    : effectiveCandidates.slice(startIdx, startIdx + limit);

  await Promise.all(
    slotTargets.map(async (entry) => {
      try {
        const res = await findNextConfirmedSlotAndStatusForBusiness(
          db,
          entry.rawBiz,
          entry.card.matchedService.duration_minutes,
          3
        );
        entry.card.nextAvailableSlot = res.nextAvailableSlot;
        entry.card.isOpenNow = res.isOpenNow;
        entry.card.hoursLabel = res.hoursLabel;
      } catch {
        entry.card.nextAvailableSlot = null;
        entry.card.isOpenNow = null;
        entry.card.hoursLabel = null;
      }
    })
  );

  if (params.availableOnly) {
    effectiveCandidates = effectiveCandidates.filter((c) => c.card.nextAvailableSlot !== null);
  }

  if (effectiveCandidates.length === 0) {
    return {
      stores: [],
      totalMatching: 0,
      page,
      limit,
      hasMore: false,
      comparisons: [],
      availableCities,
      availableServices,
    };
  }

  const totalMatching = effectiveCandidates.length;
  const paged = effectiveCandidates.slice(startIdx, startIdx + limit).map((c) => c.card);
  const hasMore = startIdx + paged.length < totalMatching;

  // Build transparent service price comparisons across eligible stores offering equivalent services
  const serviceGroups = new Map<
    string,
    { label: string; entries: DiscoveryPriceComparisonGroup["entries"] }
  >();

  for (const item of effectiveCandidates.slice(0, 30)) {
    for (const svc of item.card.services) {
      const key = normalizeServiceComparisonKey(svc.name);
      if (!key) continue;
      if (!serviceGroups.has(key)) {
        serviceGroups.set(key, { label: svc.name, entries: [] });
      }
      const grp = serviceGroups.get(key)!;
      if (!grp.entries.some((e) => e.businessId === item.card.id)) {
        grp.entries.push({
          businessId: item.card.id,
          businessName: item.card.name,
          slug: item.card.slug,
          serviceName: svc.name,
          price: svc.price,
          currencySymbol: item.card.currencySymbol,
          distanceKm: item.card.distanceKm,
          verified: item.card.verified,
          averageRating: item.card.averageRating,
          totalReviews: item.card.totalReviews,
        });
      }
    }
  }

  const comparisons: DiscoveryPriceComparisonGroup[] = [];
  for (const [serviceKey, grp] of Array.from(serviceGroups.entries())) {
    if (grp.entries.length < 2) continue;
    grp.entries.sort((a, b) => a.price - b.price);
    comparisons.push({
      serviceKey,
      serviceLabel: grp.label,
      entries: grp.entries.slice(0, 6),
    });
  }
  comparisons.sort((a, b) => b.entries.length - a.entries.length);

  return {
    stores: paged,
    totalMatching,
    page,
    limit,
    hasMore,
    comparisons: comparisons.slice(0, 4),
    availableCities,
    availableServices,
  };
}
