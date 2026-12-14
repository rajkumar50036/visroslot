"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Compass, Edit3, Loader2, MapPin, Search, X } from "lucide-react";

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
  fallbackArea?: string | null;
  availableCities?: string[];
  onLocationChange: (loc: SelectedCustomerLocation) => void;
  onRadiusChange: (radiusKm: number | null) => void;
}

const LOCATION_STORAGE_KEY = "visroslot_discovery_location_v1";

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
  fallbackArea,
  availableCities = [],
  onLocationChange,
  onRadiusChange,
}: LocationPickerBarProps) {
  const [locationInput, setLocationInput] = useState(
    [location.area, location.city, location.postalCode].filter(Boolean).join(", ")
  );
  const [isEditing, setIsEditing] = useState(location.source === "none");
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [customRadiusInput, setCustomRadiusInput] = useState<string>(
    radiusKm && ![2, 5, 10, 20].includes(radiusKm) ? String(radiusKm) : ""
  );
  const [showCustomRadius, setShowCustomRadius] = useState(
    Boolean(radiusKm && ![2, 5, 10, 20].includes(radiusKm))
  );
  const gpsPromptedRef = useRef(false);

  const persistLocation = (nextLoc: SelectedCustomerLocation) => {
    try {
      if (nextLoc.source !== "none") {
        window.localStorage.setItem(
          LOCATION_STORAGE_KEY,
          JSON.stringify({ consent: true, location: nextLoc })
        );
      } else {
        window.localStorage.removeItem(LOCATION_STORAGE_KEY);
      }
    } catch {
      // Non-blocking
    }
  };

  const applyNewLocation = useCallback(
    (nextLoc: SelectedCustomerLocation) => {
      onLocationChange(nextLoc);
      persistLocation(nextLoc);
      if (nextLoc.source !== "none") {
        setIsEditing(false);
        setGeoError(null);
      }
    },
    [onLocationChange]
  );

  const handleUseCurrentLocation = useCallback(
    (autoRequested = false) => {
      setGeoError(null);
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        if (!autoRequested) {
          setGeoError(
            "GPS location is unavailable on this browser. Type your area, city, or PIN code below."
          );
        }
        return;
      }

      setGeoLoading(true);
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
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
            // Keep accurate GPS label without exposing raw numbers
          }

          setGeoLoading(false);
          setLocationInput(label === "Current GPS location" ? "" : label);
          applyNewLocation({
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
        () => {
          setGeoLoading(false);
          if (!autoRequested) {
            setGeoError(
              "Location permission was denied. Enter your area, city, or PIN code below to find stores."
            );
          } else {
            setGeoError(
              "Allow location access above or enter your area, city, or PIN code to search nearby stores."
            );
          }
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    },
    [applyNewLocation, onRadiusChange, radiusKm]
  );

  // Restore saved location or ask browser location permission once when opening discovery
  useEffect(() => {
    if (gpsPromptedRef.current) return;
    gpsPromptedRef.current = true;

    try {
      const raw = window.localStorage.getItem(LOCATION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.consent === true && parsed?.location?.source !== "none") {
          const savedLoc = parsed.location as SelectedCustomerLocation;
          // If saved location was GPS without fresh coords or manual, restore it cleanly
          if (savedLoc.lat !== null && savedLoc.lng !== null) {
            setLocationInput(savedLoc.label || "");
            setIsEditing(false);
            onLocationChange(savedLoc);
            return;
          }
        }
      }
    } catch {
      // Ignore invalid stored state
    }

    handleUseCurrentLocation(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleManualLocationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = locationInput.trim();

    if (!cleaned) {
      applyNewLocation({ label: "All Locations", lat: null, lng: null, source: "none" });
      return;
    }

    const isPurePin = /^\d{5,6}$/.test(cleaned);
    setGeoError(null);
    setGeoLoading(true);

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
          const lat = parseFloat(list[0].lat);
          const lng = parseFloat(list[0].lon);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            setGeoLoading(false);
            applyNewLocation({
              label: cleaned,
              area: isPurePin ? undefined : cleaned.split(",")[0]?.trim(),
              city: isPurePin ? undefined : cleaned.split(",").slice(-1)[0]?.trim(),
              postalCode: isPurePin ? cleaned : undefined,
              lat,
              lng,
              source: "manual",
            });
            if (radiusKm === null) onRadiusChange(10);
            return;
          }
        }
      }
    } catch {
      // Fallback cleanly to text matching if geocoder is offline
    }

    setGeoLoading(false);
    applyNewLocation({
      label: cleaned,
      area: isPurePin ? undefined : cleaned.split(",")[0]?.trim(),
      city: isPurePin ? undefined : cleaned.split(",").slice(-1)[0]?.trim(),
      postalCode: isPurePin ? cleaned : undefined,
      lat: null,
      lng: null,
      source: "manual",
    });
  };

  const handleCitySelect = async (cityName: string) => {
    setLocationInput(cityName);
    setGeoError(null);
    setGeoLoading(true);
    let lat: number | null = null;
    let lng: number | null = null;
    try {
      const geoRes = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(
          `${cityName}, India`
        )}`,
        { headers: { Accept: "application/json" } }
      );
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
      // Non-blocking
    }
    setGeoLoading(false);
    applyNewLocation({
      label: cityName,
      city: cityName,
      lat,
      lng,
      source: "manual",
    });
  };

  const handleSelectRadius = (nextRadius: number | null) => {
    setShowCustomRadius(false);
    onRadiusChange(nextRadius);
    if (nextRadius !== null && (location.lat === null || location.lng === null)) {
      handleUseCurrentLocation(false);
    }
  };

  const handleClearLocation = () => {
    setLocationInput("");
    setGeoError(null);
    setIsEditing(true);
    applyNewLocation({ label: "All Locations", lat: null, lng: null, source: "none" });
    onRadiusChange(null);
  };

  return (
    <section
      aria-label="Find Stores in Your Area"
      className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-5 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-[#202923] dark:text-[#F2F4F2]">
            Find Stores in Your Area
          </h2>
          <p className="text-xs sm:text-sm text-[#66736A] dark:text-[#A6B5AD]">
            Allow location access or enter your area, city, or PIN code to see nearby VISROSLOT stores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {location.source !== "none" && !isEditing && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="px-3.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#0E1513] hover:border-[#046A38] text-[#202923] dark:text-[#F2F4F2] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6]" />
              <span>Change Location</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleUseCurrentLocation(false)}
            disabled={geoLoading}
            className="px-4 py-2 rounded-xl border border-[#046A38]/30 bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] hover:bg-[#CBEBD7] dark:hover:bg-[#046A38]/40 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {geoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Compass className="w-3.5 h-3.5" />
            )}
            <span>{geoLoading ? "Detecting GPS..." : "Use My Exact GPS"}</span>
          </button>
        </div>
      </div>

      {/* Active location badge + quick registered city chips */}
      {(location.source !== "none" || fallbackArea || availableCities.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {location.source !== "none" && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/25 border border-[#C6E6D2] dark:border-[#046A38]/40 text-[#046A38] dark:text-[#9EF6B6] font-semibold">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>
                Your location: {location.label}
                {location.source === "gps" ? " (GPS)" : ""}
              </span>
              <button
                type="button"
                onClick={handleClearLocation}
                className="hover:text-[#034D2B] dark:hover:text-white cursor-pointer"
                aria-label="Clear selected area"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {availableCities.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#66736A] dark:text-[#A6B5AD]">
                Cities:
              </span>
              {availableCities.map((cityName) => {
                const isSelected = location.city?.toLowerCase() === cityName.toLowerCase();
                return (
                  <button
                    key={cityName}
                    type="button"
                    onClick={() => handleCitySelect(cityName)}
                    className={`px-3 py-1 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#046A38] text-white border-[#046A38]"
                        : "bg-[#F8FAF8] dark:bg-[#0E1513] border-[#D8DED8] dark:border-[#22322D] text-[#202923] dark:text-[#D5DDD7] hover:border-[#046A38]"
                    }`}
                  >
                    {cityName}
                  </button>
                );
              })}
            </div>
          )}

          {fallbackArea && location.source === "none" && (
            <button
              type="button"
              onClick={() => handleCitySelect(fallbackArea)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] text-[#202923] dark:text-[#D5DDD7] hover:border-[#046A38] text-xs cursor-pointer"
            >
              <span>Original store city:</span>
              <strong className="text-[#046A38] dark:text-[#9EF6B6]">{fallbackArea}</strong>
            </button>
          )}
        </div>
      )}

      {isEditing && (
        <form onSubmit={handleManualLocationSubmit} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <MapPin className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={locationInput}
              onChange={(e) => setLocationInput(e.target.value)}
              placeholder="Enter area, city, or PIN code (e.g. Keesara, Hyderabad)"
              aria-label="Area, city, or PIN code"
              className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] text-[#202923] dark:text-[#F2F4F2] focus:outline-none focus:border-[#046A38]"
            />
          </div>
          <button
            type="submit"
            disabled={geoLoading}
            className="px-5 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search Location</span>
          </button>
        </form>
      )}

      {geoError && (
        <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 rounded-lg">
          {geoError}
        </p>
      )}

      {/* Distance radius chips */}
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
              onClick={() => handleSelectRadius(preset.value)}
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
            if (location.lat === null || location.lng === null) {
              handleUseCurrentLocation(false);
            }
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
