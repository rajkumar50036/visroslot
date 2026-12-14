"use client";

import React, { useState } from "react";
import { Compass, Edit3, Loader2, MapPin, RefreshCw, Search, ShieldCheck, X } from "lucide-react";

export interface SelectedCustomerLocation {
  label: string;
  area?: string;
  city?: string;
  postalCode?: string;
  lat: number | null;
  lng: number | null;
  source: "gps" | "manual" | "none";
}

interface LocationPickerBarProps {
  location: SelectedCustomerLocation;
  radiusKm: number | null;
  onLocationChange: (loc: SelectedCustomerLocation) => void;
  onRadiusChange: (radiusKm: number | null) => void;
}

const RADIUS_PRESETS = [
  { label: "Within 3 km", value: 3 },
  { label: "Within 5 km", value: 5 },
  { label: "Within 10 km", value: 10 },
  { label: "Any distance", value: null },
];

export function LocationPickerBar({
  location,
  radiusKm,
  onLocationChange,
  onRadiusChange,
}: LocationPickerBarProps) {
  const [manualOpen, setManualOpen] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoRetryable, setGeoRetryable] = useState(false);

  const [customRadiusInput, setCustomRadiusInput] = useState<string>(
    radiusKm && ![3, 5, 10].includes(radiusKm) ? String(radiusKm) : ""
  );
  const [showCustomRadius, setShowCustomRadius] = useState(
    Boolean(radiusKm && ![3, 5, 10].includes(radiusKm))
  );

  // Requested ONLY when the customer explicitly clicks "Use My Current Location" or "Retry"
  const handleUseCurrentLocation = () => {
    setGeoError(null);
    setGeoRetryable(false);

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError("Location access is disabled. Enter your area manually to discover nearby stores.");
      setManualOpen(true);
      return;
    }

    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;

        let area: string | undefined;
        let city: string | undefined;
        let postalCode: string | undefined;
        let label = "Current area";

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
            if (parts.length > 0) {
              label = postalCode ? `${parts.join(", ")} - ${postalCode}` : parts.join(", ");
            } else if (postalCode) {
              label = `PIN ${postalCode}`;
            }
          }
        } catch {
          // Keep non-sensitive label without exposing precise GPS coordinates
        }

        setGeoLoading(false);
        setGeoError(null);
        setGeoRetryable(false);
        setManualOpen(false);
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
      (err) => {
        setGeoLoading(false);
        setManualOpen(true);
        if (err?.code === 1) {
          setGeoError(
            "Location access is disabled. Enter your area manually to discover nearby stores."
          );
          setGeoRetryable(false);
        } else {
          setGeoError(
            "Could not detect your GPS location right now. You can retry GPS or enter your area, city, or PIN code manually."
          );
          setGeoRetryable(true);
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleManualLocationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualInput.trim();
    if (!cleaned) return;

    const isPurePin = /^\d{5,6}$/.test(cleaned);
    setGeoError(null);
    setGeoRetryable(false);
    setGeoLoading(true);

    let lat: number | null = null;
    let lng: number | null = null;
    try {
      const url = isPurePin
        ? `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&postalcode=${encodeURIComponent(
            cleaned
          )}&country=India`
        : `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(
            `${cleaned}, India`
          )}`;

      const geoRes = await fetch(url, { headers: { Accept: "application/json" } });
      if (geoRes.ok) {
        const list = await geoRes.json();
        if (Array.isArray(list) && list[0]) {
          const parsedLat = parseFloat(list[0].lat);
          const parsedLng = parseFloat(list[0].lon);
          if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
            lat = parsedLat;
            lng = parsedLng;
          }
        }
      }
    } catch {
      // Fallback cleanly to locality/city/PIN text matching without inventing distances
    }

    const parts = cleaned.split(",").map((p) => p.trim()).filter(Boolean);
    setGeoLoading(false);
    setManualOpen(false);
    onLocationChange({
      label: cleaned,
      area: isPurePin ? undefined : parts[0],
      city: isPurePin ? undefined : parts[parts.length - 1],
      postalCode: isPurePin ? cleaned : undefined,
      lat,
      lng,
      source: "manual",
    });
    if (lat !== null && lng !== null && radiusKm === null) {
      onRadiusChange(10);
    }
  };

  const handleClearLocation = () => {
    setManualInput("");
    setGeoError(null);
    setGeoRetryable(false);
    setManualOpen(false);
    onLocationChange({ label: "", lat: null, lng: null, source: "none" });
    onRadiusChange(null);
  };

  return (
    <section
      aria-label="Find Stores Near You"
      className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-5 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6] shrink-0" />
            <h2 className="font-display text-lg font-bold text-[#202923] dark:text-[#F2F4F2]">
              {location.source !== "none"
                ? `Detected area: ${location.label}`
                : "Find Stores Near You"}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#66736A] dark:text-[#A6B5AD]">
            {location.source !== "none"
              ? "Confirm your area below or change your discovery location anytime."
              : "Allow location access to discover businesses offering your preferred service near you."}
          </p>
        </div>

        {/* Two Explicit Choices: 1. Use My Current Location | 2. Enter Location Manually */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={geoLoading}
            className="px-4 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
          >
            {geoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Compass className="w-3.5 h-3.5" />
            )}
            <span>{geoLoading ? "Detecting location..." : "Use My Current Location"}</span>
          </button>

          <button
            type="button"
            onClick={() => setManualOpen((v) => !v)}
            className="px-4 py-2.5 rounded-xl border border-[#D8DED8] dark:border-[#22322D] bg-[#F8FAF8] dark:bg-[#0E1513] hover:border-[#046A38] text-[#202923] dark:text-[#F2F4F2] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6]" />
            <span>{location.source !== "none" ? "Change Location" : "Enter Location Manually"}</span>
          </button>
        </div>
      </div>

      {/* Confirmation pill when a location is active */}
      {location.source !== "none" && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/25 border border-[#C6E6D2] dark:border-[#046A38]/40 text-[#046A38] dark:text-[#9EF6B6] font-semibold">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>
              {location.source === "gps" ? "GPS location:" : "Selected area:"} {location.label}
            </span>
            <button
              type="button"
              onClick={handleClearLocation}
              className="hover:text-[#034D2B] dark:hover:text-white cursor-pointer"
              aria-label="Clear location"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="inline-flex items-center gap-1 text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6]" />
            <span>Coordinates are never shared with businesses or stored without consent</span>
          </span>
        </div>
      )}

      {/* Privacy notice before location is selected */}
      {location.source === "none" && !geoError && (
        <p className="text-[11px] text-[#66736A] dark:text-[#A6B5AD] inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6] shrink-0" />
          <span>
            Location is requested only when you tap &quot;Use My Current Location&quot; and is used solely to find nearby stores.
          </span>
        </p>
      )}

      {/* Denied / Unavailable GPS Message + Retry */}
      {geoError && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span>{geoError}</span>
          {geoRetryable && (
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/50 font-semibold hover:bg-amber-200 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Manual Location Form */}
      {manualOpen && (
        <form onSubmit={handleManualLocationSubmit} className="flex flex-col sm:flex-row gap-2 pt-1">
          <div className="relative flex-1">
            <MapPin className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Enter area, locality, city, or PIN code (e.g. Madhapur, Hyderabad)"
              aria-label="Enter area manually"
              className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] text-[#202923] dark:text-[#F2F4F2] focus:outline-none focus:border-[#046A38]"
            />
          </div>
          <button
            type="submit"
            disabled={geoLoading}
            className="px-5 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Find Stores</span>
          </button>
        </form>
      )}

      {/* Distance preferences: 3 km, 5 km, 10 km, Any distance */}
      {location.source !== "none" && (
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
      )}
    </section>
  );
}
