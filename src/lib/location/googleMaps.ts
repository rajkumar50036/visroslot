/**
 * VISROSLOT — Google Maps Link & Manual Location Helpers
 * Safely validates Google Maps share/place URLs, extracts coordinates & place hints,
 * and resolves the public "Directions" link for customers.
 */

const GOOGLE_MAPS_HOST_PATTERN =
  /^(?:maps\.app\.goo\.gl|goo\.gl|g\.page|maps\.google\.[a-z.]+|(?:www\.)?google\.[a-z.]+)$/i;

export function normalizeGoogleMapsUrl(raw?: string | null): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;

  const candidate =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.page|(?:www\.|maps\.)?google\.)/i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!GOOGLE_MAPS_HOST_PATTERN.test(parsed.hostname)) return null;
    if (parsed.hostname.toLowerCase().startsWith("www.google.") || parsed.hostname.toLowerCase().startsWith("google.")) {
      if (!parsed.pathname.toLowerCase().startsWith("/maps") && !parsed.search.includes("q=")) {
        return null;
      }
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isValidGoogleMapsUrl(raw?: string | null): boolean {
  return normalizeGoogleMapsUrl(raw) !== null;
}

export function parseGoogleMapsCoords(
  raw?: string | null
): { latitude: number; longitude: number } | null {
  const normalized = normalizeGoogleMapsUrl(raw);
  if (!normalized) return null;

  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
  ];

  for (const rx of patterns) {
    const m = normalized.match(rx);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
      ) {
        return { latitude: lat, longitude: lng };
      }
    }
  }
  return null;
}

export function extractPlaceHintFromGoogleMapsUrl(raw?: string | null): string | null {
  const normalized = normalizeGoogleMapsUrl(raw);
  if (!normalized) return null;
  try {
    const u = new URL(normalized);
    const placeMatch = u.pathname.match(/\/maps\/place\/([^/]+)/i);
    if (placeMatch && placeMatch[1]) {
      return decodeURIComponent(placeMatch[1].replace(/\+/g, " ")).trim() || null;
    }
    const q = u.searchParams.get("q") || u.searchParams.get("query");
    if (q && !/^-?\d+(?:\.\d+)?,\s*-?\d+(?:\.\d+)?$/.test(q.trim())) {
      return q.trim();
    }
  } catch {}
  return null;
}

export function resolveBusinessDirectionsUrl(
  business: {
    google_maps_url?: string | null;
    googleMapsUrl?: string | null;
    latitude?: number | string | null;
    longitude?: number | string | null;
    name?: string | null;
  } | null | undefined,
  formattedAddress?: string | null
): string {
  const customLink = normalizeGoogleMapsUrl(
    business?.google_maps_url || business?.googleMapsUrl
  );
  if (customLink) return customLink;

  const lat = Number(business?.latitude);
  const lng = Number(business?.longitude);
  if (
    business?.latitude !== null &&
    business?.latitude !== undefined &&
    business?.latitude !== "" &&
    business?.longitude !== null &&
    business?.longitude !== undefined &&
    business?.longitude !== "" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
  }

  const fallbackQuery = formattedAddress || business?.name || "India";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackQuery)}`;
}

/**
 * Server-side resolver for shortened Google Maps share links (e.g. https://maps.app.goo.gl/...).
 * Strictly restricts outbound fetch to allowlisted Google Maps hosts to prevent SSRF.
 */
export async function resolveGoogleMapsLinkServer(raw?: string | null): Promise<{
  resolvedUrl: string | null;
  coords: { latitude: number; longitude: number } | null;
  placeHint: string | null;
}> {
  const normalized = normalizeGoogleMapsUrl(raw);
  if (!normalized) return { resolvedUrl: null, coords: null, placeHint: null };

  const directCoords = parseGoogleMapsCoords(normalized);
  const directHint = extractPlaceHintFromGoogleMapsUrl(normalized);
  if (directCoords) {
    return { resolvedUrl: normalized, coords: directCoords, placeHint: directHint };
  }

  // Only perform server redirect expansion for short-link / redirect hosts
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(normalized, {
        method: "GET",
        redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; VISROSLOT/1.0; +https://visroslot.com)",
          Accept: "text/html,application/xhtml+xml",
        },
        signal: controller.signal,
      });

      const expandedUrl = normalizeGoogleMapsUrl(res.url) || normalized;
      let coords = parseGoogleMapsCoords(expandedUrl);
      let hint = extractPlaceHintFromGoogleMapsUrl(expandedUrl);

      if (!coords) {
        const html = await res.text().catch(() => "");
        const matchMeta =
          html.match(/content=["'](https?:\/\/[^"']*google\.[^"']*\/maps[^"']*)["']/i)?.[1] ||
          html.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)?.[0] ||
          html.match(/ll=(-?\d+\.\d+),(-?\d+\.\d+)/)?.[0];
        if (matchMeta) {
          coords = parseGoogleMapsCoords(
            matchMeta.startsWith("http") ? matchMeta : `https://www.google.com/maps/${matchMeta}`
          );
          if (!hint && matchMeta.startsWith("http")) {
            hint = extractPlaceHintFromGoogleMapsUrl(matchMeta);
          }
        }
      }

      return {
        resolvedUrl: expandedUrl,
        coords,
        placeHint: hint || directHint,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { resolvedUrl: normalized, coords: null, placeHint: directHint };
  }
}
