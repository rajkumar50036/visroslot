"use client";

import React, { useEffect, useState } from "react";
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
  const [areaInput, setAreaInput] = useState(location.area || "");
  const [cityInput, setCityInput] = useState(location.city || "");
  const [postalInput, setPostalInput] = useState(location.postalCode || "");
  const [saveConsent, setSaveConsent] = useState(false);
  const [isEditing, setIsEditing] = useState(location.source === "none");

  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [customRadiusInput, setCustomRadiusInput] = useState<string>(
    radiusKm && ![2, 5, 10, 20].includes(radiusKm) ? String(radiusKm) : ""
  );
  const [showCustomRadius, setShowCustomRadius] = useState(
    Boolean(radiusKm && ![2, 5, 10, 20].includes(radiusKm))
  );

  // Restore consented location preference ONLY if user explicitly opted in earlier
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LOCATION_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.consent === true && parsed?.location) {
        setSaveConsent(true);
        const savedLoc = parsed.location as SelectedCustomerLocation;
        if (savedLoc.source !== "none") {
          setAreaInput(savedLoc.area || "");
          setCityInput(savedLoc.city || "");
          setPostalInput(savedLoc.postalCode || "");
          setIsEditing(false);
          onLocationChange(savedLoc);
        }
      }
    } catch {
      // Ignore invalid local storage state
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistIfConsented = (nextLoc: SelectedCustomerLocation, consented: boolean) => {
    try {
      if (consented && nextLoc.source !== "none") {
        // Never persist precise raw GPS coordinates if only city/area label suffices
        const toStore: SelectedCustomerLocation = {
          ...nextLoc,
          lat: nextLoc.source === "gps" ? null : nextLoc.lat,
          lng: nextLoc.source === "gps" ? null : nextLoc.lng,
        };
        window.localStorage.setItem(
          LOCATION_STORAGE_KEY,
          JSON.stringify({ consent: true, location: toStore })
        );
      } else {
        window.localStorage.removeItem(LOCATION_STORAGE_KEY);
      }
    } catch {
      // Non-blocking
    }
  };

  const applyNewLocation = (nextLoc: SelectedCustomerLocation) => {
    onLocationChange(nextLoc);
    persistIfConsented(nextLoc, saveConsent);
    if (nextLoc.source !== "none") {
      setIsEditing(false);
    }
  };

  // Requested ONLY on explicit click of "Use My Current Location" (never auto-triggered)
  const handleUseCurrentLocation = () => {
    setGeoError(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError(
        "Location access is unavailable on this browser. Please enter your area, city, or PIN code manually."
      );
      return;
    }

    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let label = "Current area";
        let area: string | undefined;
        let city: string | undefined;
        let postalCode: string | undefined;

        try {
          const revRes = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
              lat
            )}&lon=${encodeURIComponent(lng)}`,
            { headers: { Accept: "application/json" } }
          );
          if (revRes.ok) {
            const revJson = await revRes.json();
            area =
              revJson?.address?.suburb ||
              revJson?.address?.neighbourhood ||
              revJson?.address?.quarter ||
              undefined;
            city =
              revJson?.address?.city ||
              revJson?.address?.town ||
              revJson?.address?.state_district ||
              undefined;
            postalCode = revJson?.address?.postcode || undefined;
            const parts = [area, city].filter(Boolean);
            if (parts.length > 0) label = parts.join(", ");
          }
        } catch {
          // Keep approximate label without exposing raw GPS coordinates
        }

        setGeoLoading(false);
        setAreaInput(area || "");
        setCityInput(city || "");
        setPostalInput(postalCode || "");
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
        setGeoError(
          "Location permission was denied. You can search by area, city, or PIN code manually instead."
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
    );
  };

  const handleManualLocationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanArea = areaInput.trim();
    const cleanCity = cityInput.trim();
    const cleanPostal = postalInput.trim();

    if (!cleanArea && !cleanCity && !cleanPostal) {
      applyNewLocation({ label: "All Locations", lat: null, lng: null, source: "none" });
      return;
    }

    const labelParts = [cleanArea, cleanCity, cleanPostal].filter(Boolean);
    const label = labelParts.join(", ");
    setGeoError(null);
    setGeoLoading(true);

    try {
      const searchString = [cleanArea, cleanCity, cleanPostal, "India"]
        .filter(Boolean)
        .join(", ");
      const url = cleanPostal && !cleanArea && !cleanCity
        ? `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&postalcode=${encodeURIComponent(
            cleanPostal
          )}&country=India`
        : `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(
            searchString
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
              label,
              area: cleanArea || undefined,
              city: cleanCity || undefined,
              postalCode: cleanPostal || undefined,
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
      // Fallback cleanly to area/city/PIN text matching without coordinates
    }

    setGeoLoading(false);
    applyNewLocation({
      label,
      area: cleanArea || undefined,
      city: cleanCity || undefined,
      postalCode: cleanPostal || undefined,
      lat: null,
      lng: null,
      source: "manual",
    });
  };

  const handleClearLocation = () => {
    setAreaInput("");
    setCityInput("");
    setPostalInput("");
    setGeoError(null);
    setIsEditing(true);
    applyNewLocation({ label: "All Locations", lat: null, lng: null, source: "none" });
    onRadiusChange(null);
  };

  return (
    <section
      aria-label="Find Stores in Your Area"
      className="rounded-2xl bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] p-5 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#F2F4F2]">
            Find Stores in Your Area
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-[#A6B5AD]">
            Choose your area to discover businesses and services near you.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {location.source !== "none" && !isEditing && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#22322D] bg-white dark:bg-[#0E1513] hover:border-[#1D4ED8] text-slate-800 dark:text-[#F2F4F2] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#1D4ED8]" />
              <span>Change Location</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={geoLoading}
            className="px-4 py-2 rounded-xl border border-[#1D4ED8]/30 bg-blue-50 dark:bg-blue-950/30 text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {geoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Compass className="w-3.5 h-3.5" />
            )}
            <span>Use My Current Location</span>
          </button>
        </div>
      </div>

      {/* Active area pill + real VISROSLOT cities selector + optional fallback suggestion */}
      {(location.source !== "none" || fallbackArea || availableCities.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {location.source !== "none" && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-[#1D4ED8] dark:text-blue-300 font-semibold">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Searching in: {location.label}</span>
              <button
                type="button"
                onClick={handleClearLocation}
                className="hover:text-blue-900 dark:hover:text-white cursor-pointer"
                aria-label="Clear selected area"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {availableCities.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-[#A6B5AD]">
                Which city:
              </span>
              {availableCities.map((cityName) => {
                const isSelected =
                  location.city?.toLowerCase() === cityName.toLowerCase() &&
                  !location.area &&
                  !location.postalCode;
                return (
                  <button
                    key={cityName}
                    type="button"
                    onClick={() => {
                      setAreaInput("");
                      setCityInput(cityName);
                      setPostalInput("");
                      applyNewLocation({
                        label: cityName,
                        city: cityName,
                        lat: null,
                        lng: null,
                        source: "manual",
                      });
                    }}
                    className={`px-3 py-1 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#1D4ED8] text-white border-[#1D4ED8]"
                        : "bg-slate-50 dark:bg-[#0E1513] border-slate-200 dark:border-[#22322D] text-slate-700 dark:text-[#D5DDD7] hover:border-[#1D4ED8]"
                    }`}
                  >
                    {cityName}
                  </button>
                );
              })}
            </div>
          )}

          {fallbackArea &&
            location.source === "none" && (
              <button
                type="button"
                onClick={() => {
                  setCityInput(fallbackArea);
                  applyNewLocation({
                    label: fallbackArea,
                    city: fallbackArea,
                    lat: null,
                    lng: null,
                    source: "manual",
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] text-slate-700 dark:text-[#D5DDD7] hover:border-[#1D4ED8] text-xs cursor-pointer"
              >
                <span>Or try original store city:</span>
                <strong className="text-[#1D4ED8] dark:text-blue-400">{fallbackArea}</strong>
              </button>
            )}
        </div>
      )}

      {isEditing && (
        <form onSubmit={handleManualLocationSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative">
              <MapPin className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={areaInput}
                onChange={(e) => setAreaInput(e.target.value)}
                placeholder="Area / locality (e.g. Madhapur)"
                aria-label="Area or locality"
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] text-slate-900 dark:text-[#F2F4F2] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <input
              type="text"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              placeholder="City (e.g. Hyderabad)"
              aria-label="City"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] text-slate-900 dark:text-[#F2F4F2] focus:outline-none focus:border-[#1D4ED8]"
            />

            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={postalInput}
                onChange={(e) => setPostalInput(e.target.value)}
                placeholder="PIN code"
                aria-label="PIN code"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200 dark:border-[#22322D] text-slate-900 dark:text-[#F2F4F2] focus:outline-none focus:border-[#1D4ED8]"
              />
              <button
                type="submit"
                disabled={geoLoading}
                className="px-4 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Apply</span>
              </button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#A6B5AD] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={saveConsent}
              onChange={(e) => {
                const nextConsent = e.target.checked;
                setSaveConsent(nextConsent);
                persistIfConsented(location, nextConsent);
              }}
              className="rounded border-slate-300 text-[#1D4ED8] accent-[#1D4ED8]"
            />
            <span>Remember my preferred discovery area on this device</span>
          </label>
        </form>
      )}

      {geoError && (
        <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 rounded-lg">
          {geoError}
        </p>
      )}

      {/* Distance radius chips */}
      <div className="flex flex-wrap items-center gap-2 text-xs pt-1 border-t border-slate-100 dark:border-[#22322D]">
        <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#A6B5AD] mr-1">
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
                  ? "bg-[#1D4ED8] text-white border-[#1D4ED8]"
                  : "bg-slate-50 dark:bg-[#0E1513] text-slate-700 dark:text-[#D5DDD7] border-slate-200 dark:border-[#22322D] hover:border-[#1D4ED8]"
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
              ? "bg-[#1D4ED8] text-white border-[#1D4ED8]"
              : "bg-slate-50 dark:bg-[#0E1513] text-slate-700 dark:text-[#D5DDD7] border-slate-200 dark:border-[#22322D] hover:border-[#1D4ED8]"
          }`}
        >
          Custom radius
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
              className="w-16 px-2 py-1 rounded-lg border border-slate-200 dark:border-[#22322D] bg-white dark:bg-[#0E1513] text-xs font-mono text-center"
            />
            <span className="text-slate-500 dark:text-[#A6B5AD]">km</span>
          </div>
        )}
      </div>
    </section>
  );
}
