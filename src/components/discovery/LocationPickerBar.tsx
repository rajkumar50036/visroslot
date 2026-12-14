"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronDown,
  Compass,
  Loader2,
  MapPin,
  MapPinOff,
  RefreshCw,
  Settings,
  ShieldCheck,
} from "lucide-react";

export interface SelectedCustomerLocation {
  label: string;
  area?: string;
  city?: string;
  postalCode?: string;
  lat: number | null;
  lng: number | null;
  source: "gps" | "none";
}

interface LocationPickerBarProps {
  location: SelectedCustomerLocation;
  radiusKm: number | null;
  fromSlug?: string;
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
  fromSlug,
  onLocationChange,
  onRadiusChange,
}: LocationPickerBarProps) {
  const [geoLoading, setGeoLoading] = useState(false);
  const [statusMode, setStatusMode] = useState<"prompt" | "denied" | "error" | "detected">(
    location.source === "gps" ? "detected" : "prompt"
  );
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [showSettingsHelp, setShowSettingsHelp] = useState(false);
  const checkedPermissionRef = useRef(false);

  const requestDeviceGps = useCallback(() => {
    setErrorDetail(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatusMode("error");
      setErrorDetail(
        "Location services are unavailable in this browser. Location access is required for automatic nearby discovery."
      );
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
              label = parts.join(", ");
            } else if (postalCode) {
              label = `PIN ${postalCode}`;
            }
          }
        } catch {
          // Keep non-precise display label cleanly
        }

        setGeoLoading(false);
        setStatusMode("detected");
        setShowSettingsHelp(false);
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
        // Never fall back to assumed, IP, or original business location
        onLocationChange({ label: "", lat: null, lng: null, source: "none" });
        if (err?.code === 1) {
          setStatusMode("denied");
        } else {
          setStatusMode("error");
          setErrorDetail(
            err?.code === 3
              ? "Location detection timed out. Please try again with location services turned on."
              : "Location services are currently unavailable. Location access is required for automatic nearby discovery."
          );
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }, [onLocationChange, onRadiusChange, radiusKm]);

  // Only auto-detect without click if permission was ALREADY granted by the customer earlier
  useEffect(() => {
    if (checkedPermissionRef.current) return;
    checkedPermissionRef.current = true;
    if (location.source === "gps") {
      setStatusMode("detected");
      return;
    }
    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" as PermissionName })
        .then((perm) => {
          if (perm.state === "granted") {
            requestDeviceGps();
          }
        })
        .catch(() => {});
    }
  }, [location.source, requestDeviceGps]);

  // Compact active bar once customer's location is detected
  if (location.source === "gps") {
    return (
      <section
        aria-label="Detected Customer Location"
        className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-4 sm:p-5 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/30 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[#202923] dark:text-[#F2F4F2]">
                Near {location.label}
              </div>
              <div className="text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
                Showing closest registered VISROSLOT stores around your detected location
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={requestDeviceGps}
            disabled={geoLoading}
            className="px-3.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38] text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {geoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Refresh Location</span>
          </button>
        </div>

        {/* Distance filter pills */}
        <div className="flex flex-wrap items-center gap-2 text-xs pt-2 border-t border-[#E8EDE9] dark:border-[#22322D]">
          <span className="font-mono text-[11px] uppercase tracking-wider text-[#66736A] dark:text-[#A6B5AD] mr-1">
            Distance:
          </span>
          {RADIUS_PRESETS.map((preset) => {
            const active = radiusKm === preset.value;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => onRadiusChange(preset.value)}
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
        </div>
      </section>
    );
  }

  // Google-style permission / denied / error card
  return (
    <section
      aria-label="Turn on your location"
      className="max-w-lg mx-auto my-8 sm:my-12 rounded-3xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-7 sm:p-9 shadow-sm text-center space-y-5"
    >
      <div className="w-14 h-14 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center mx-auto border border-[#C6E6D2] dark:border-[#046A38]/40">
        {geoLoading ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : statusMode === "denied" || statusMode === "error" ? (
          <MapPinOff className="w-6 h-6" />
        ) : (
          <Compass className="w-6 h-6" />
        )}
      </div>

      {statusMode === "denied" ? (
        <>
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-[#202923] dark:text-white">
              Location is turned off
            </h2>
            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
              Turn on location access to discover businesses near you.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={requestDeviceGps}
              disabled={geoLoading}
              className="w-full sm:w-auto px-6 py-3 rounded-full bg-[#046A38] hover:bg-[#034D2B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try Again</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSettingsHelp((v) => !v)}
              className="w-full sm:w-auto px-5 py-3 rounded-full border border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38] text-[#202923] dark:text-[#F2F4F2] text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6]" />
              <span>Open Location Settings</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showSettingsHelp ? "rotate-180" : ""}`}
              />
            </button>
          </div>

          {showSettingsHelp && (
            <div className="p-4 rounded-2xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D] text-left text-xs text-[#202923] dark:text-[#D5DDD7] space-y-2">
              <p className="font-semibold text-[#046A38] dark:text-[#9EF6B6]">
                How to enable location access:
              </p>
              <ul className="list-disc pl-4 space-y-1 text-[#66736A] dark:text-[#A6B5AD]">
                <li>
                  <strong>Desktop browser:</strong> Click the site settings / tune icon left of{" "}
                  <code>visroslot.com</code> in the address bar → set <strong>Location</strong> to{" "}
                  <strong>Allow</strong>.
                </li>
                <li>
                  <strong>Mobile (Android / iPhone):</strong> Open device <strong>Settings → Location</strong> (or Site settings in your browser) and allow location access for your browser.
                </li>
                <li>Return here and tap <strong>Try Again</strong>.</li>
              </ul>
            </div>
          )}
        </>
      ) : statusMode === "error" ? (
        <>
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-[#202923] dark:text-white">
              Unable to detect your location
            </h2>
            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
              {errorDetail ||
                "Location access is required for automatic nearby discovery. Please check your device location services and try again."}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={requestDeviceGps}
              disabled={geoLoading}
              className="w-full sm:w-auto px-6 py-3 rounded-full bg-[#046A38] hover:bg-[#034D2B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try Again</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-[#202923] dark:text-white">
              Turn on your location
            </h2>
            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
              Allow VISROSLOT to detect your current location and find businesses offering the same service near you.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={requestDeviceGps}
              disabled={geoLoading}
              className="w-full sm:w-auto px-7 py-3 rounded-full bg-[#046A38] hover:bg-[#034D2B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
            >
              {geoLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <MapPin className="w-4 h-4" />
              )}
              <span>{geoLoading ? "Detecting location..." : "Turn On Location"}</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusMode("denied")}
              disabled={geoLoading}
              className="w-full sm:w-auto px-6 py-3 rounded-full border border-[#D8DED8] dark:border-[#22322D] hover:bg-[#F8FAF8] dark:hover:bg-[#1B2A26] text-[#66736A] dark:text-[#A6B5AD] text-sm font-medium cursor-pointer"
            >
              Not Now
            </button>
          </div>
        </>
      )}

      <div className="pt-2 border-t border-[#E8EDE9] dark:border-[#22322D] flex flex-col items-center gap-2 text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
        <div className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6] shrink-0" />
          <span>Your exact GPS coordinates are never shared publicly or with businesses</span>
        </div>
        {fromSlug && (
          <Link
            href={`/book/${fromSlug}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] hover:underline pt-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to original booking page</span>
          </Link>
        )}
      </div>
    </section>
  );
}
