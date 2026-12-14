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
  return true;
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

async function fetchNominatimOnce(query: string): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "VISROSLOT-Discovery/1.0 (https://visroslot.com)",
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const list = await res.json().catch(() => null);
    if (Array.isArray(list) && list[0]) {
      const lat = parseFloat(list[0].lat);
      const lng = parseFloat(list[0].lon);
      if (isValidCoordinatePair(lat, lng)) {
        return { latitude: lat, longitude: lng };
      }
    }
  } catch {
    // Non-blocking fallback
  }
  return null;
}

/**
 * Resolves coordinates from saved latitude/longitude/Google Maps URL first,
 * and falls back cleanly to cached geocoding of the business's registered address & city.
 */
export async function resolveOrGeocodeBusinessCoordinates(
  business: Record<string, any> | null | undefined
): Promise<{ latitude: number; longitude: number } | null> {
  const direct = resolveBusinessCoordinates(business);
  if (direct) return direct;
  if (!business) return null;

  const fullParts = [business.address, business.city, business.state, "India"]
    .map((p) => String(p || "").trim())
    .filter(Boolean);
  if (fullParts.length <= 1) return null;

  const cacheKey = `${String(business.id || "")}:${fullParts.join("|").toLowerCase()}`;
  const cache = getGeocodeCache();
  if (cache.has(cacheKey)) {
    return cache.get(cacheKey) ?? null;
  }

  let found = await fetchNominatimOnce(fullParts.join(", "));
  if (!found && (business.city || business.address)) {
    const cityFallback = [business.address, business.city, "India"]
      .map((p) => String(p || "").trim())
      .filter(Boolean)
      .join(", ");
    found = await fetchNominatimOnce(cityFallback);
  }
  if (!found && business.city) {
    const cityOnly = [business.city, business.state, "India"]
      .map((p) => String(p || "").trim())
      .filter(Boolean)
      .join(", ");
    found = await fetchNominatimOnce(cityOnly);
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
    business.landmark,
    business.city || business.location?.city,
    business.state || business.location?.state,
    business.postal_code || business.location?.postalCode,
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
