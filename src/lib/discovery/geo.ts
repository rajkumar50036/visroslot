import { parseGoogleMapsCoords, resolveBusinessDirectionsUrl } from "@/lib/location/googleMaps";

export interface CategoryMeta {
  slug: string;
  label: string;
  keywords: string[];
}

export const DISCOVERY_CATEGORIES: CategoryMeta[] = [
  { slug: "all", label: "All Services", keywords: [] },
  { slug: "salon", label: "Salon & Hair", keywords: ["salon", "hair", "haircut", "styling", "keratin", "parlour", "parlor"] },
  { slug: "barbershop", label: "Barbershop", keywords: ["barber", "barbershop", "beard", "shave", "grooming"] },
  { slug: "spa", label: "Spa & Wellness", keywords: ["spa", "massage", "wellness", "aromatherapy", "therapy"] },
  { slug: "beauty", label: "Beauty & Aesthetics", keywords: ["beauty", "aesthetics", "facial", "makeup", "nail", "skin", "bridal"] },
  { slug: "dental", label: "Dental Clinic", keywords: ["dental", "dentist", "orthodontic", "teeth", "cleaning"] },
  { slug: "clinic", label: "Clinic & Healthcare", keywords: ["clinic", "doctor", "medical", "physio", "derma", "consultation", "health"] },
  { slug: "fitness", label: "Fitness & Gym", keywords: ["fitness", "gym", "yoga", "pilates", "trainer", "workout"] },
  { slug: "consulting", label: "Consulting & Advisory", keywords: ["consultant", "advisory", "legal", "tax", "finance", "career"] },
  { slug: "coaching", label: "Tutor & Coaching", keywords: ["tutor", "coaching", "tuition", "classes", "mentoring", "music"] },
];

export function isValidCoordinatePair(lat: unknown, lng: unknown): boolean {
  if (lat === null || lat === undefined || lat === "" || lng === null || lng === undefined || lng === "") {
    return false;
  }
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return false;
  if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) return false;
  // Reject uninitialized (0, 0) null-island coordinates
  if (Math.abs(latNum) < 0.0001 && Math.abs(lngNum) < 0.0001) return false;
  // Reject swapped Indian/Asian lat-lng pairs where latitude looks like ~68..98°E and longitude looks like ~6..38°N
  if (latNum > 65 && lngNum >= 5 && lngNum <= 40) return false;
  return true;
}

export interface StoreCoordinateAssessment {
  coords: { latitude: number; longitude: number } | null;
  coordinatesVerified: boolean;
  validationStatus: string;
}

/**
 * Validates saved store coordinates strictly without fabricating coordinates from incomplete text.
 * Rejects invalid/swapped pairs and flags unverified address-only pins so inaccurate distances are never shown.
 */
export function assessStoreCoordinateIntegrity(
  business: Record<string, any> | null | undefined
): StoreCoordinateAssessment {
  if (!business) {
    return { coords: null, coordinatesVerified: false, validationStatus: "missing_business" };
  }

  const rawLat = business.latitude ?? business.location?.latitude;
  const rawLng = business.longitude ?? business.location?.longitude;
  const hasSavedNumeric = isValidCoordinatePair(rawLat, rawLng);
  const parsedMapPin = parseGoogleMapsCoords(business.google_maps_url || business.googleMapsUrl);
  const hasValidMapPin = Boolean(parsedMapPin && isValidCoordinatePair(parsedMapPin.latitude, parsedMapPin.longitude));

  const coords = hasSavedNumeric
    ? { latitude: Number(rawLat), longitude: Number(rawLng) }
    : hasValidMapPin && parsedMapPin
    ? parsedMapPin
    : null;

  if (!coords) {
    return {
      coords: null,
      coordinatesVerified: false,
      validationStatus: "missing_or_invalid_coordinates",
    };
  }

  if (business.coordinate_verified === false) {
    return {
      coords,
      coordinatesVerified: false,
      validationStatus: "explicitly_unverified_needs_owner_pin",
    };
  }

  const src = String(business.coordinate_source || "").toLowerCase();
  const addrTokens = String(business.address || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const cleanPostal = String(business.postal_code || business.pincode || "").trim();
  const hasFullIndianPin = /^\d{6}$/.test(cleanPostal);

  if (src === "address_geocode" || src === "unverified_address") {
    if (src === "address_geocode" && hasFullIndianPin && addrTokens.length >= 2 && Boolean(business.city)) {
      return {
        coords,
        coordinatesVerified: true,
        validationStatus: "verified_indian_pin_geocode",
      };
    }
    return {
      coords,
      coordinatesVerified: false,
      validationStatus: "address_geocode_unverified",
    };
  }

  if (business.coordinate_verified === true || hasValidMapPin) {
    return {
      coords,
      coordinatesVerified: true,
      validationStatus: hasValidMapPin ? "verified_google_maps_pin" : "verified_owner_coordinates",
    };
  }

  // Legacy records without coordinate_verified flag: require a multi-word street address or PIN code
  const hasPostal = Boolean(cleanPostal);
  if (addrTokens.length < 2 && !hasPostal) {
    return {
      coords,
      coordinatesVerified: false,
      validationStatus: "incomplete_address_unverified",
    };
  }

  return {
    coords,
    coordinatesVerified: true,
    validationStatus: "legacy_coordinates_validated",
  };
}

export function resolveBusinessCoordinates(
  business: Record<string, any> | null | undefined
): { latitude: number; longitude: number } | null {
  if (!business) return null;
  const rawLat = business.latitude ?? business.location?.latitude;
  const rawLng = business.longitude ?? business.location?.longitude;
  if (isValidCoordinatePair(rawLat, rawLng)) {
    return { latitude: Number(rawLat), longitude: Number(rawLng) };
  }
  const parsed = parseGoogleMapsCoords(business.google_maps_url || business.googleMapsUrl);
  if (parsed && isValidCoordinatePair(parsed.latitude, parsed.longitude)) {
    return parsed;
  }
  return null;
}

const GEOCODE_CACHE_KEY = "__visroslot_geocode_cache_v1__";

function getGeocodeCache(): Map<string, { latitude: number; longitude: number } | null> {
  const g = globalThis as any;
  if (!g[GEOCODE_CACHE_KEY]) {
    g[GEOCODE_CACHE_KEY] = new Map<string, { latitude: number; longitude: number } | null>();
  }
  return g[GEOCODE_CACHE_KEY];
}

const NOMINATIM_USER_AGENT = "VISROSLOT-Booking-Platform/1.0 (+https://visroslot.com)";
const NOMINATIM_MIN_INTERVAL_MS = 1100;
const REVERSE_CACHE_KEY = "__visroslot_reverse_geocode_cache_v2__";
const REVERSE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface ReverseGeocodeResult {
  resolved: boolean;
  provider?: "nominatim" | "photon" | "cache";
  label: string;
  area?: string;
  city?: string;
  district?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

function getEdgeKvBinding(): {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
} | null {
  try {
    const cfCtx = (globalThis as any)[Symbol.for("__cloudflare-context__")];
    const kv = cfCtx?.env?.RATE_LIMIT_KV || (globalThis as any).RATE_LIMIT_KV;
    if (kv && typeof kv.get === "function" && typeof kv.put === "function") {
      return kv;
    }
  } catch {
    // Running outside Cloudflare Workers runtime
  }
  return null;
}

function cleanAddrStr(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (lower === "undefined" || lower === "null") return undefined;
  return trimmed;
}

function buildReverseGeocodeSummary(fields: {
  area?: string;
  city?: string;
  district?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  provider: "nominatim" | "photon";
}): ReverseGeocodeResult {
  const area = cleanAddrStr(fields.area);
  const city = cleanAddrStr(fields.city);
  const district = cleanAddrStr(fields.district);
  const state = cleanAddrStr(fields.state);
  const postalCode = cleanAddrStr(fields.postalCode);
  const country = cleanAddrStr(fields.country);

  const labelParts = [area, city || district, postalCode ? `PIN ${postalCode}` : undefined].filter(
    (p, idx, arr): p is string =>
      Boolean(p) && arr.findIndex((x) => x?.toLowerCase() === p?.toLowerCase()) === idx
  );

  const resolved = Boolean(area || city || district || state || postalCode);
  const label =
    labelParts.length > 0
      ? labelParts.slice(0, 2).join(", ")
      : state || (postalCode ? `PIN ${postalCode}` : "Detected location");

  return {
    resolved,
    provider: fields.provider,
    label,
    ...(area ? { area } : {}),
    ...(city ? { city } : {}),
    ...(district ? { district } : {}),
    ...(state ? { state } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(country ? { country } : {}),
  };
}

function getNominatimScheduler(): {
  nextAllowedAt: number;
  tail: Promise<unknown>;
} {
  const g = globalThis as any;
  if (!g.__visroslot_nominatim_scheduler__) {
    g.__visroslot_nominatim_scheduler__ = {
      nextAllowedAt: 0,
      tail: Promise.resolve(),
    };
  }
  return g.__visroslot_nominatim_scheduler__;
}

/**
 * Serializes live OpenStreetMap Nominatim calls to stay safely below 1 request/second
 * per https://operations.osmfoundation.org/policies/nominatim/.
 */
async function scheduleNominatimRequest<T>(task: () => Promise<T>): Promise<T> {
  const scheduler = getNominatimScheduler();
  const run = scheduler.tail.then(async () => {
    const now = Date.now();
    const waitMs = Math.max(0, scheduler.nextAllowedAt - now);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    scheduler.nextAllowedAt = Date.now() + NOMINATIM_MIN_INTERVAL_MS;
    return task();
  });
  scheduler.tail = run.catch(() => null);
  return run;
}

function getReverseGeocodeCache(): Map<string, { expiresAt: number; value: ReverseGeocodeResult }> {
  const g = globalThis as any;
  if (!g[REVERSE_CACHE_KEY]) {
    g[REVERSE_CACHE_KEY] = new Map<string, { expiresAt: number; value: ReverseGeocodeResult }>();
  }
  return g[REVERSE_CACHE_KEY];
}

async function fetchPhotonReverseFallback(lat: number, lng: number): Promise<ReverseGeocodeResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(
      `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": NOMINATIM_USER_AGENT,
        },
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    const props = json?.features?.[0]?.properties;
    if (!props || typeof props !== "object") return null;

    const result = buildReverseGeocodeSummary({
      area: props.district || props.locality || props.suburb || props.name,
      city: props.city || props.town || props.village,
      district: props.county,
      state: props.state,
      postalCode: props.postcode,
      country: props.country,
      provider: "photon",
    });
    return result.resolved ? result : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Converts customer latitude/longitude into PIN code, area, city, district & state via backend Nominatim
 * with KV/in-memory caching and compliant Photon OSM fallback when Nominatim rate-limits or errors.
 */
export async function reverseGeocodeCoordinatesServer(
  lat: number,
  lng: number
): Promise<ReverseGeocodeResult> {
  const fallback: ReverseGeocodeResult = { resolved: false, label: "Detected location" };
  if (!isValidCoordinatePair(lat, lng)) return fallback;

  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cache = getReverseGeocodeCache();
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, provider: "cache" };
  }

  const kv = getEdgeKvBinding();
  const kvKey = `rg:v2:${key}`;
  if (kv) {
    try {
      const rawKv = await kv.get(kvKey);
      if (rawKv) {
        const parsed = JSON.parse(rawKv) as ReverseGeocodeResult;
        if (parsed && parsed.resolved) {
          cache.set(key, { expiresAt: Date.now() + REVERSE_CACHE_TTL_MS, value: parsed });
          return { ...parsed, provider: "cache" };
        }
      }
    } catch {
      // Ignore KV cache parse miss
    }
  }

  let resolvedResult: ReverseGeocodeResult | null = null;

  try {
    resolvedResult = await scheduleNominatimRequest(async (): Promise<ReverseGeocodeResult | null> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${encodeURIComponent(
            lat
          )}&lon=${encodeURIComponent(lng)}`,
          {
            headers: {
              Accept: "application/json",
              "User-Agent": NOMINATIM_USER_AGENT,
            },
            signal: controller.signal,
          }
        );
        if (!res.ok) return null;
        const json = await res.json().catch(() => null);
        const addr = json?.address;
        if (!addr || typeof addr !== "object") return null;

        const summary = buildReverseGeocodeSummary({
          area:
            addr.suburb ||
            addr.neighbourhood ||
            addr.quarter ||
            addr.residential ||
            addr.hamlet ||
            addr.locality ||
            addr.subdistrict ||
            addr.city_district ||
            addr.road,
          city: addr.city || addr.town || addr.village || addr.municipality || addr.state_district,
          district: addr.state_district || addr.county || addr.subdistrict,
          state: addr.state,
          postalCode: addr.postcode,
          country: addr.country,
          provider: "nominatim",
        });
        return summary.resolved ? summary : null;
      } finally {
        clearTimeout(timer);
      }
    });
  } catch {
    resolvedResult = null;
  }

  if (!resolvedResult) {
    resolvedResult = await fetchPhotonReverseFallback(lat, lng);
  }

  if (resolvedResult && resolvedResult.resolved) {
    cache.set(key, { expiresAt: Date.now() + REVERSE_CACHE_TTL_MS, value: resolvedResult });
    if (kv) {
      kv.put(kvKey, JSON.stringify(resolvedResult), { expirationTtl: 86400 }).catch(() => {});
    }
    return resolvedResult;
  }

  return fallback;
}

async function fetchNominatimOnce(
  query: string,
  countryCode = "in"
): Promise<{ latitude: number; longitude: number } | null> {
  try {
    return await scheduleNominatimRequest(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const ccParam = countryCode ? `&countrycodes=${encodeURIComponent(countryCode)}` : "";
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1${ccParam}&q=${encodeURIComponent(query)}`,
          {
            headers: {
              Accept: "application/json",
              "User-Agent": NOMINATIM_USER_AGENT,
            },
            signal: controller.signal,
          }
        );
        if (!res.ok) return null;
        const list = await res.json().catch(() => null);
        if (Array.isArray(list) && list[0]) {
          const lat = parseFloat(list[0].lat);
          const lng = parseFloat(list[0].lon);
          if (isValidCoordinatePair(lat, lng)) {
            return { latitude: lat, longitude: lng };
          }
        }
      } finally {
        clearTimeout(timer);
      }
      return null;
    });
  } catch {
    // Non-blocking fallback
  }
  return null;
}

/**
 * Resolves coordinates from saved latitude/longitude/Google Maps URL first,
 * and falls back cleanly to India-scoped geocoding when full address/PIN/city exist.
 */
export async function resolveOrGeocodeBusinessCoordinates(
  business: Record<string, any> | null | undefined
): Promise<{ latitude: number; longitude: number } | null> {
  const direct = resolveBusinessCoordinates(business);
  if (direct) return direct;
  if (!business) return null;

  const postal = String(business.postal_code || business.pincode || "").trim();
  const fullParts = [business.address, business.city, business.state, postal, "India"]
    .map((p) => String(p || "").trim())
    .filter(Boolean);
  if (fullParts.length <= 1) return null;

  const cacheKey = `${String(business.id || "")}:${fullParts.join("|").toLowerCase()}`;
  const cache = getGeocodeCache();
  if (cache.has(cacheKey)) {
    return cache.get(cacheKey) ?? null;
  }

  let found = await fetchNominatimOnce(fullParts.join(", "), "in");
  if (!found && postal && business.city) {
    found = await fetchNominatimOnce([postal, business.city, business.state, "India"].filter(Boolean).join(", "), "in");
  }
  if (!found && /^\d{6}$/.test(postal)) {
    found = await fetchNominatimOnce(`${postal}, India`, "in");
  }
  if (!found && (business.city || business.address)) {
    const cityFallback = [business.address, business.city, "India"]
      .map((p) => String(p || "").trim())
      .filter(Boolean)
      .join(", ");
    found = await fetchNominatimOnce(cityFallback, "in");
  }
  if (!found && business.city) {
    found = await fetchNominatimOnce([business.city, business.state, "India"].filter(Boolean).join(", "), "in");
  }

  cache.set(cacheKey, found);
  return found;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function formatBusinessFullAddress(business: Record<string, any>): string {
  const parts = [
    business.address || business.location?.address,
    business.area || business.location?.area,
    business.landmark,
    business.city || business.location?.city,
    business.district || business.location?.district,
    business.state || business.location?.state,
    business.postal_code || business.pincode || business.location?.postalCode,
  ]
    .map((p) => String(p || "").trim())
    .filter(Boolean);

  // Deduplicate adjacent identical segments (case-insensitive)
  const deduped: string[] = [];
  for (const part of parts) {
    if (!deduped.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
      deduped.push(part);
    }
  }
  return deduped.join(", ");
}

export function normalizeCategorySlug(raw?: string | null): string {
  const val = String(raw || "").trim().toLowerCase();
  if (!val || val === "all" || val === "all services") return "all";
  for (const cat of DISCOVERY_CATEGORIES) {
    if (cat.slug === "all") continue;
    if (cat.slug === val || cat.label.toLowerCase() === val) return cat.slug;
  }
  for (const cat of DISCOVERY_CATEGORIES) {
    if (cat.slug === "all") continue;
    if (cat.keywords.some((kw) => val.includes(kw))) return cat.slug;
  }
  return val.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "other";
}

export function getCategoryLabel(slugOrRaw?: string | null): string {
  const slug = normalizeCategorySlug(slugOrRaw);
  const found = DISCOVERY_CATEGORIES.find((c) => c.slug === slug);
  if (found) return found.label;
  return String(slugOrRaw || "Services").trim() || "Services";
}

export function buildSearchableCategories(
  businessCategory: string,
  services: Array<{ name?: string; category?: string }>
): string[] {
  const set = new Set<string>();
  const primary = normalizeCategorySlug(businessCategory);
  if (primary && primary !== "all") set.add(primary);
  for (const s of services) {
    if (s.category) {
      const sSlug = normalizeCategorySlug(s.category);
      if (sSlug && sSlug !== "all") set.add(sSlug);
    }
    if (s.name) {
      const inferred = normalizeCategorySlug(s.name);
      if (inferred && inferred !== "all" && inferred !== s.name.toLowerCase()) {
        set.add(inferred);
      }
    }
  }
  return Array.from(set);
}

export function businessMatchesCategoryFilter(
  business: Record<string, any>,
  services: Array<Record<string, any>>,
  filterCategory?: string | null
): boolean {
  const slug = normalizeCategorySlug(filterCategory);
  if (!slug || slug === "all") return true;

  const meta = DISCOVERY_CATEGORIES.find((c) => c.slug === slug);
  const bizSlug = normalizeCategorySlug(business.category);
  if (bizSlug === slug) return true;

  const indexedCats: string[] = Array.isArray(business.searchable_service_categories)
    ? business.searchable_service_categories.map((c: string) => normalizeCategorySlug(c))
    : [];
  if (indexedCats.includes(slug)) return true;

  if (meta) {
    const haystack = [
      business.category,
      business.name,
      business.description,
      ...services.map((s) => `${s.name || ""} ${s.category || ""} ${s.description || ""}`),
    ]
      .join(" ")
      .toLowerCase();
    return meta.keywords.some((kw) => haystack.includes(kw));
  }

  return String(business.category || "").toLowerCase().includes(slug);
}

export function normalizeServiceComparisonKey(serviceName: string): string {
  return String(serviceName || "")
    .toLowerCase()
    .replace(/\b(classic|basic|standard|premium|deluxe|regular|express|luxury)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function buildDirectionsUrlForBusiness(business: Record<string, any>): string {
  const coords = resolveBusinessCoordinates(business);
  const formatted = formatBusinessFullAddress(business);
  return resolveBusinessDirectionsUrl(
    {
      google_maps_url: business.google_maps_url,
      googleMapsUrl: business.googleMapsUrl,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      name: business.name,
    },
    formatted || undefined
  );
}

export interface PlaceCandidateSuggestion {
  placeId: string;
  provider: "photon" | "nominatim" | "cache";
  name: string;
  street?: string;
  area?: string;
  landmark?: string;
  postalCode?: string;
  city?: string;
  district?: string;
  state?: string;
  country?: string;
  formattedAddress: string;
  latitude: number | null;
  longitude: number | null;
}

const PLACE_SEARCH_CACHE_KEY = "__visroslot_place_search_cache_v1__";

function getPlaceSearchCache(): Map<string, { expiresAt: number; value: PlaceCandidateSuggestion[] }> {
  const g = globalThis as any;
  if (!g[PLACE_SEARCH_CACHE_KEY]) {
    g[PLACE_SEARCH_CACHE_KEY] = new Map<string, { expiresAt: number; value: PlaceCandidateSuggestion[] }>();
  }
  return g[PLACE_SEARCH_CACHE_KEY];
}

function buildFormattedSuggestionAddress(parts: Array<string | undefined>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const clean = cleanAddrStr(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.join(", ");
}

function mapPhotonFeature(feature: any, index: number): PlaceCandidateSuggestion | null {
  const props = feature?.properties;
  const coords = feature?.geometry?.coordinates;
  if (!props || !Array.isArray(coords) || coords.length < 2) return null;
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!isValidCoordinatePair(lat, lng)) return null;

  const street = cleanAddrStr(
    [props.housenumber, props.street].filter(Boolean).join(" ") || props.street
  );
  const area = cleanAddrStr(props.district || props.locality || props.suburb);
  const city = cleanAddrStr(props.city || props.town || props.village);
  const district = cleanAddrStr(props.county);
  const state = cleanAddrStr(props.state);
  const postalCode = cleanAddrStr(props.postcode);
  const country = cleanAddrStr(props.country) || "India";
  const name = cleanAddrStr(props.name) || street || area || city || "Location";

  const formattedAddress = buildFormattedSuggestionAddress([
    name,
    street,
    area,
    city,
    district && district.toLowerCase() !== city?.toLowerCase() ? district : undefined,
    state,
    postalCode,
    country,
  ]);

  return {
    placeId: `ph:${props.osm_type || "n"}:${props.osm_id || index}:${lat.toFixed(5)},${lng.toFixed(5)}`,
    provider: "photon",
    name,
    ...(street ? { street } : {}),
    ...(area ? { area } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(city ? { city } : {}),
    ...(district ? { district } : {}),
    ...(state ? { state } : {}),
    country,
    formattedAddress,
    latitude: lat,
    longitude: lng,
  };
}

function mapNominatimPlace(item: any, index: number): PlaceCandidateSuggestion | null {
  const lat = parseFloat(item?.lat);
  const lng = parseFloat(item?.lon);
  if (!isValidCoordinatePair(lat, lng)) return null;
  const addr = item?.address || {};

  const street = cleanAddrStr(
    [addr.house_number, addr.road].filter(Boolean).join(" ") || addr.road
  );
  const area = cleanAddrStr(
    addr.suburb || addr.neighbourhood || addr.quarter || addr.residential || addr.locality || addr.hamlet
  );
  const city = cleanAddrStr(addr.city || addr.town || addr.village || addr.municipality);
  const district = cleanAddrStr(addr.state_district || addr.county);
  const state = cleanAddrStr(addr.state);
  const postalCode = cleanAddrStr(addr.postcode);
  const country = cleanAddrStr(addr.country) || "India";
  const buildingName = cleanAddrStr(item?.name || addr.building || addr.amenity || addr.shop);
  const name = buildingName || street || area || city || cleanAddrStr(item?.display_name?.split(",")?.[0]) || "Location";

  const formattedAddress = buildFormattedSuggestionAddress([
    name,
    street,
    area,
    city,
    district && district.toLowerCase() !== city?.toLowerCase() ? district : undefined,
    state,
    postalCode,
    country,
  ]);

  return {
    placeId: `nom:${item?.place_id || index}:${lat.toFixed(5)},${lng.toFixed(5)}`,
    provider: "nominatim",
    name,
    ...(street ? { street } : {}),
    ...(area ? { area } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(city ? { city } : {}),
    ...(district ? { district } : {}),
    ...(state ? { state } : {}),
    country,
    formattedAddress,
    latitude: lat,
    longitude: lng,
  };
}

function deduplicatePlaceSuggestions(items: PlaceCandidateSuggestion[]): PlaceCandidateSuggestion[] {
  const seen = new Set<string>();
  const out: PlaceCandidateSuggestion[] = [];
  for (const item of items) {
    const coordBucket =
      item.latitude !== null && item.longitude !== null
        ? `${item.latitude.toFixed(3)},${item.longitude.toFixed(3)}`
        : "noc";
    const key = `${item.name.toLowerCase()}|${(item.postalCode || item.city || "").toLowerCase()}|${coordBucket}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= 8) break;
  }
  return out;
}

async function queryPhotonPlaces(query: string, limit = 8): Promise<PlaceCandidateSuggestion[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    // Scope search gently with India bounding box without excluding all-India matches
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=${limit}&bbox=68.1,6.5,97.4,35.6`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": NOMINATIM_USER_AGENT,
        },
        signal: controller.signal,
      }
    );
    if (!res.ok) return [];
    const json = await res.json().catch(() => null);
    const features = Array.isArray(json?.features) ? json.features : [];
    return features
      .map((f: any, idx: number) => mapPhotonFeature(f, idx))
      .filter((x: PlaceCandidateSuggestion | null): x is PlaceCandidateSuggestion => Boolean(x));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function queryNominatimPlaces(
  query: string,
  options?: { postalCode?: string; countryCode?: string; limit?: number }
): Promise<PlaceCandidateSuggestion[]> {
  const limit = options?.limit ?? 8;
  const cc = options?.countryCode ?? "in";
  try {
    return await scheduleNominatimRequest(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const params = new URLSearchParams({
          format: "jsonv2",
          addressdetails: "1",
          limit: String(limit),
          ...(cc ? { countrycodes: cc } : {}),
        });
        if (options?.postalCode) {
          params.set("postalcode", options.postalCode);
        } else {
          params.set("q", query);
        }
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?${params.toString()}`,
          {
            headers: {
              Accept: "application/json",
              "User-Agent": NOMINATIM_USER_AGENT,
            },
            signal: controller.signal,
          }
        );
        if (!res.ok) return [];
        const list = await res.json().catch(() => null);
        if (!Array.isArray(list)) return [];
        return list
          .map((item: any, idx: number) => mapNominatimPlace(item, idx))
          .filter((x: PlaceCandidateSuggestion | null): x is PlaceCandidateSuggestion => Boolean(x));
      } finally {
        clearTimeout(timer);
      }
    });
  } catch {
    return [];
  }
}

/**
 * Autocomplete and place search for VISROSLOT Area / PIN / Building fallbacks (cached cleanly for public queries).
 */
export async function searchPlacesAutocompleteServer(
  rawQuery: string,
  mode: "area" | "building" = "area"
): Promise<PlaceCandidateSuggestion[]> {
  const q = String(rawQuery || "").trim().slice(0, 140);
  if (q.length < 2) return [];

  const cacheKey = `${mode}:${q.toLowerCase()}`;
  const cache = getPlaceSearchCache();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value.map((s) => ({ ...s, provider: "cache" }));
  }

  const kv = getEdgeKvBinding();
  const kvKey = `ps:v1:${cacheKey}`;
  if (kv) {
    try {
      const rawKv = await kv.get(kvKey);
      if (rawKv) {
        const parsed = JSON.parse(rawKv) as PlaceCandidateSuggestion[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          cache.set(cacheKey, { expiresAt: Date.now() + REVERSE_CACHE_TTL_MS, value: parsed });
          return parsed.map((s) => ({ ...s, provider: "cache" }));
        }
      }
    } catch {
      // Ignore cache miss
    }
  }

  const isPinQuery = /^\d{6}$/.test(q);
  let collected: PlaceCandidateSuggestion[] = [];

  if (isPinQuery) {
    const nomPin = await queryNominatimPlaces(q, { postalCode: q, countryCode: "in", limit: 6 });
    collected.push(...nomPin);
    if (collected.length === 0) {
      collected.push(...(await queryPhotonPlaces(q, 6)));
    }
  } else {
    const photonHits = await queryPhotonPlaces(q, 8);
    collected.push(...photonHits);
    if (collected.length < 3 || mode === "area") {
      const nomHits = await queryNominatimPlaces(q, { countryCode: "in", limit: 6 });
      collected.push(...nomHits);
    }
  }

  const finalResults = deduplicatePlaceSuggestions(collected);
  if (finalResults.length > 0) {
    cache.set(cacheKey, { expiresAt: Date.now() + REVERSE_CACHE_TTL_MS, value: finalResults });
    if (kv) {
      kv.put(kvKey, JSON.stringify(finalResults), { expirationTtl: 86400 }).catch(() => {});
    }
  }
  return finalResults;
}

/**
 * Ephemeral private residential address resolver — never writes customer residential details to KV cache or logs.
 */
export async function resolvePrivateResidentialAddressServer(fields: {
  houseFlat?: string;
  building?: string;
  street?: string;
  area?: string;
  landmark?: string;
  postalCode?: string;
  city?: string;
  district?: string;
  state?: string;
  country?: string;
}): Promise<{
  resolvedCoords: boolean;
  formattedAddress: string;
  area?: string;
  city?: string;
  district?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  latitude: number | null;
  longitude: number | null;
}> {
  const houseFlat = cleanAddrStr(fields.houseFlat);
  const building = cleanAddrStr(fields.building);
  const street = cleanAddrStr(fields.street);
  const area = cleanAddrStr(fields.area);
  const landmark = cleanAddrStr(fields.landmark);
  const postalCode = cleanAddrStr(fields.postalCode);
  const city = cleanAddrStr(fields.city);
  const district = cleanAddrStr(fields.district);
  const state = cleanAddrStr(fields.state);
  const country = cleanAddrStr(fields.country) || "India";

  const formattedAddress = buildFormattedSuggestionAddress([
    houseFlat,
    building,
    street,
    area,
    landmark,
    city,
    district && district.toLowerCase() !== city?.toLowerCase() ? district : undefined,
    state,
    postalCode,
    country,
  ]);

  const queryLevels = [
    [building, street, area, city, district, state, postalCode, country].filter(Boolean).join(", "),
    [area, city, district, state, postalCode, country].filter(Boolean).join(", "),
    [postalCode, city, country].filter(Boolean).join(", "),
  ].filter((q) => q.length >= 3);

  let foundCoords: { latitude: number; longitude: number } | null = null;
  let resolvedMeta: PlaceCandidateSuggestion | null = null;

  for (const levelQuery of queryLevels) {
    const hits = await queryNominatimPlaces(levelQuery, { countryCode: country.toLowerCase() === "india" ? "in" : "", limit: 1 });
    if (hits[0] && hits[0].latitude !== null && hits[0].longitude !== null) {
      foundCoords = { latitude: hits[0].latitude, longitude: hits[0].longitude };
      resolvedMeta = hits[0];
      break;
    }
    const photonHits = await queryPhotonPlaces(levelQuery, 2);
    if (photonHits[0] && photonHits[0].latitude !== null && photonHits[0].longitude !== null) {
      foundCoords = { latitude: photonHits[0].latitude, longitude: photonHits[0].longitude };
      resolvedMeta = photonHits[0];
      break;
    }
  }

  return {
    resolvedCoords: Boolean(foundCoords),
    formattedAddress: formattedAddress || resolvedMeta?.formattedAddress || "Selected address",
    area: area || resolvedMeta?.area,
    city: city || resolvedMeta?.city,
    district: district || resolvedMeta?.district,
    state: state || resolvedMeta?.state,
    postalCode: postalCode || resolvedMeta?.postalCode,
    country: country || resolvedMeta?.country,
    latitude: foundCoords?.latitude ?? null,
    longitude: foundCoords?.longitude ?? null,
  };
}
