"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Compass, Loader2, MapPin, RefreshCw } from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";

export interface SelectedCustomerLocation {
  label: string;
  area?: string;
  city?: string;
  postalCode?: string;
  lat: number | null;
  lng: number | null;
  source: "gps" | "network" | "none";
}

interface LocationPickerBarProps {
  location: SelectedCustomerLocation;
  radiusKm: number | null;
  onLocationChange: (loc: SelectedCustomerLocation) => void;
  onRadiusChange: (radiusKm: number | null) => void;
}

const RADIUS_PRESETS = [
  { label: "Within 2 km", value: 2 },
  { label: "Within 5 km", value: 5 },
  { label: "Within 10 km", value: 10 },
  { label: "Within 20 km", value: 20 },
  { label: "Any distance", value: null },
];

export function LocationPickerBar({
  location,
  radiusKm,
  onLocationChange,
  onRadiusChange,
}: LocationPickerBarProps) {
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<"unknown" | "prompt" | "granted" | "denied">("unknown");
  const [customRadiusInput, setCustomRadiusInput] = useState<string>(
    radiusKm && ![2, 5, 10, 20].includes(radiusKm) ? String(radiusKm) : ""
  );
  const [showCustomRadius, setShowCustomRadius] = useState(
    Boolean(radiusKm && ![2, 5, 10, 20].includes(radiusKm))
  );
  const checkedOnMountRef = useRef(false);

  const fallbackToNetworkLocation = useCallback(
    async (blockedByBrowser: boolean) => {
      try {
        const res = await authFetch("/api/discover/edge-location", { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.available && typeof json.lat === "number" && typeof json.lng === "number") {
          setGeoNotice(
            blockedByBrowser
              ? "Browser GPS permission is blocked here — showing stores from your approximate network location. To get the browser location popup & exact GPS, allow Location in your browser URL bar or open VISROSLOT in Chrome."
              : "Using your approximate network location. Click Allow Location for exact GPS."
          );
          onLocationChange({
            label: json.label || "Network location",
            city: json.city,
            postalCode: json.postalCode,
            lat: json.lat,
            lng: json.lng,
            source: "network",
          });
          if (radiusKm === null) onRadiusChange(10);
          return true;
        }
      } catch {
        // Non-blocking
      }
      return false;
    },
    [onLocationChange, onRadiusChange, radiusKm]
  );

  // Invoked on direct user click ("Allow Location") or automatically when already granted
  const detectBrowserGps = useCallback(
    (fromUserClick: boolean) => {
      setGeoNotice(null);
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setPermissionState("denied");
        setGeoLoading(true);
        fallbackToNetworkLocation(true).finally(() => setGeoLoading(false));
        return;
      }

      setGeoLoading(true);
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          setPermissionState("granted");
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          let label = "Current GPS location";
          let area: string | undefined;
          let city: string | undefined;
          let postalCode: string | undefined;

          try {
            const revRes = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${encodeURIComponent(
                lat
              )}&lon=${encodeURIComponent(lng)}`,
              { headers: { Accept: "application/json" } }
            );
            if (revRes.ok) {
              const revJson = await revRes.json();
              const addr = revJson?.address || {};
              area =
                addr.suburb ||
                addr.neighbourhood ||
                addr.quarter ||
                addr.village ||
                addr.town ||
                addr.city_district ||
                undefined;
              city = addr.city || addr.town || addr.state_district || addr.county || undefined;
              postalCode = addr.postcode || undefined;
              const parts = [area, city].filter(
                (p, idx, arr) =>
                  Boolean(p) && arr.findIndex((x) => x?.toLowerCase() === p?.toLowerCase()) === idx
              );
              if (parts.length > 0) label = parts.join(", ");
            }
          } catch {
            // Keep clean GPS label without raw coords
          }

          setGeoLoading(false);
          setGeoNotice(null);
          onLocationChange({
            label,
            area,
            city,
            postalCode,
            lat,
            lng,
            source: "gps",
          });
          if (radiusKm === null) onRadiusChange(10);
        },
        async (err) => {
          if (err?.code === 1) {
            setPermissionState("denied");
          }
          const ok = await fallbackToNetworkLocation(err?.code === 1);
          setGeoLoading(false);
          if (!ok) {
            setGeoNotice(
              fromUserClick
                ? "Browser blocked location permission. Click the site settings icon beside the URL bar -> Location -> Allow (or open in Chrome)."
                : "Click Allow Location above so your browser prompts to enable location."
            );
          }
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    },
    [fallbackToNetworkLocation, onLocationChange, onRadiusChange, radiusKm]
  );

  // Check Permission API cleanly: auto-detect GPS when already granted; preserve user gesture for browser popup when "prompt"
  useEffect(() => {
    if (checkedOnMountRef.current) return;
    checkedOnMountRef.current = true;

    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" as PermissionName })
        .then((status) => {
          setPermissionState(status.state);
          if (status.state === "granted") {
            detectBrowserGps(false);
          } else if (status.state === "denied") {
            setGeoLoading(true);
            fallbackToNetworkLocation(true).finally(() => setGeoLoading(false));
          } else {
            // "prompt": wait cleanly or trigger if allowed by browser — calling on mount inside webviews may deny without gesture,
            // so try once; if browser allows unprompted popup it prompts immediately, otherwise falls back cleanly while keeping Allow button active.
            detectBrowserGps(false);
          }
        })
        .catch(() => {
          detectBrowserGps(false);
        });
    } else {
      detectBrowserGps(false);
    }
  }, [detectBrowserGps, fallbackToNetworkLocation]);

  const hasDetectedLocation = location.source === "gps" || location.source === "network";

  return (
    <section
      aria-label="Automatic Location"
      className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-5 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6] shrink-0" />
            <h2 className="font-display text-base sm:text-lg font-bold text-[#202923] dark:text-[#F2F4F2]">
              {location.source === "gps"
                ? `Detected location: ${location.label}`
                : location.source === "network"
                ? `Network location: ${location.label}`
                : geoLoading
                ? "Detecting your location..."
                : "Allow Location to Find Nearby Stores"}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#66736A] dark:text-[#A6B5AD]">
            {location.source === "gps"
              ? "Using your live GPS location to show VISROSLOT registered stores near you."
              : location.source === "network"
              ? "Approximate location detected automatically. Click Retry Browser GPS in Chrome to enable exact GPS."
              : "Click Allow Location to receive the browser permission popup and automatically detect stores near you."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => detectBrowserGps(true)}
          disabled={geoLoading}
          className="px-5 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60 shadow-xs"
        >
          {geoLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : hasDetectedLocation ? (
            <RefreshCw className="w-3.5 h-3.5" />
          ) : (
            <Compass className="w-3.5 h-3.5" />
          )}
          <span>
            {geoLoading
              ? "Detecting..."
              : permissionState === "denied"
              ? "Retry Browser GPS"
              : location.source === "gps"
              ? "Refresh GPS"
              : "Allow Location"}
          </span>
        </button>
      </div>

      {geoNotice && (
        <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 rounded-lg">
          {geoNotice}
        </p>
      )}

      {/* Distance filter chips */}
      <div className="flex flex-wrap items-center gap-2 text-xs pt-2 border-t border-[#E8EDE9] dark:border-[#22322D]">
        <span className="font-mono text-[11px] uppercase tracking-wider text-[#66736A] dark:text-[#A6B5AD] mr-1">
          Distance:
        </span>
        {RADIUS_PRESETS.map((preset) => {
          const active = !showCustomRadius && radiusKm === preset.value;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setShowCustomRadius(false);
                onRadiusChange(preset.value);
                if (!hasDetectedLocation) detectBrowserGps(true);
              }}
              className={`px-3 py-1.5 rounded-full border font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-[#046A38] text-white border-[#046A38]"
                  : "bg-[#F8FAF8] dark:bg-[#0E1513] text-[#202923] dark:text-[#D5DDD7] border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38]"
              }`}
            >
              {preset.label}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            setShowCustomRadius(true);
            const parsed = Number(customRadiusInput) || 15;
            setCustomRadiusInput(String(parsed));
            onRadiusChange(Math.min(100, Math.max(1, parsed)));
            if (!hasDetectedLocation) detectBrowserGps(true);
          }}
          className={`px-3 py-1.5 rounded-full border font-medium transition-colors cursor-pointer ${
            showCustomRadius
              ? "bg-[#046A38] text-white border-[#046A38]"
              : "bg-[#F8FAF8] dark:bg-[#0E1513] text-[#202923] dark:text-[#D5DDD7] border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38]"
          }`}
        >
          Custom
        </button>

        {showCustomRadius && (
          <div className="inline-flex items-center gap-1.5 ml-1">
            <input
              type="number"
              min={1}
              max={100}
              value={customRadiusInput}
              onChange={(e) => {
                const raw = e.target.value;
                setCustomRadiusInput(raw);
                const num = Number(raw);
                if (Number.isFinite(num) && num >= 1) {
                  onRadiusChange(Math.min(100, Math.round(num)));
                }
              }}
              className="w-16 px-2 py-1 rounded-lg border border-[#D8DED8] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#0E1513] text-xs font-mono text-center"
            />
            <span className="text-[#66736A] dark:text-[#A6B5AD]">km</span>
          </div>
        )}
      </div>
    </section>
  );
}
