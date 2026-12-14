"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Compass,
  Loader2,
  MapPin,
  MapPinOff,
  RefreshCw,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";

export interface SelectedCustomerLocation {
  label: string;
  area?: string;
  city?: string;
  postalCode?: string;
  lat: number | null;
  lng: number | null;
  source: "gps" | "none";
  reverseGeocodeNotice?: string;
}

interface LocationPickerBarProps {
  location: SelectedCustomerLocation;
  radiusKm: number | null;
  fromSlug?: string;
  onLocationChange: (loc: SelectedCustomerLocation) => void;
  onRadiusChange: (radiusKm: number | null) => void;
}

type LocationStatusMode =
  | "prompt"
  | "permission_denied"
  | "windows_unavailable"
  | "position_unavailable"
  | "timeout"
  | "unknown"
  | "not_now"
  | "detected";

const RADIUS_PRESETS = [
  { label: "Smart Nearby", value: null },
  { label: "Within 3 km", value: 3 },
  { label: "Within 5 km", value: 5 },
  { label: "Within 10 km", value: 10 },
];

function isValidCoords(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

async function queryBrowserGeoPermission(): Promise<"granted" | "denied" | "prompt" | "unknown"> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return "unknown";
  }
  try {
    const perm = await navigator.permissions.query({ name: "geolocation" as PermissionName });
    if (perm.state === "granted" || perm.state === "denied" || perm.state === "prompt") {
      return perm.state;
    }
  } catch {
    // Permissions API not supported cleanly in some WebViews/Safari
  }
  return "unknown";
}

function getCurrentPositionPromise(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export function LocationPickerBar({
  location,
  radiusKm,
  fromSlug,
  onLocationChange,
  onRadiusChange,
}: LocationPickerBarProps) {
  const [geoLoading, setGeoLoading] = useState(false);
  const [browserPermState, setBrowserPermState] = useState<
    "granted" | "denied" | "prompt" | "unknown"
  >("unknown");
  const [statusMode, setStatusMode] = useState<LocationStatusMode>(
    location.source === "gps" ? "detected" : "prompt"
  );
  const [showSettingsHelp, setShowSettingsHelp] = useState(false);
  const inFlightRef = useRef(false);

  // Passively observe browser site-permission state without calling getCurrentPosition() on mount
  useEffect(() => {
    let active = true;
    let permObj: PermissionStatus | null = null;

    if (location.source === "gps") {
      setStatusMode("detected");
    }

    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" as PermissionName })
        .then((perm) => {
          if (!active) return;
          permObj = perm;
          setBrowserPermState(perm.state);
          perm.onchange = () => {
            if (!active) return;
            setBrowserPermState(perm.state);
            if (perm.state === "denied") {
              setStatusMode("permission_denied");
            } else if (perm.state === "granted" && statusMode === "permission_denied") {
              setStatusMode("prompt");
            }
          };
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      if (permObj) permObj.onchange = null;
    };
  }, [location.source, statusMode]);

  const requestDeviceGps = useCallback(async () => {
    if (inFlightRef.current) return;

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatusMode("position_unavailable");
      return;
    }

    inFlightRef.current = true;
    setGeoLoading(true);
    setShowSettingsHelp(false);

    try {
      const latestPermBefore = await queryBrowserGeoPermission();
      setBrowserPermState(latestPermBefore);

      let position: GeolocationPosition | null = null;
      let lastError: GeolocationPositionError | null = null;

      try {
        position = await getCurrentPositionPromise({
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 30000,
        });
      } catch (err1: any) {
        lastError = err1 as GeolocationPositionError;
        const permDuring = await queryBrowserGeoPermission();
        setBrowserPermState(permDuring);

        console.warn("[VISROSLOT Geolocation Attempt 1]", {
          code: err1?.code,
          message: err1?.message,
          browserPermission: permDuring,
        });

        // Try standard Wi-Fi / network accuracy if high-accuracy failed or timed out,
        // OR if browser permission is already granted (to test Windows non-GNSS fallback)
        const shouldTryStandardFallback =
          err1?.code === 2 ||
          err1?.code === 3 ||
          (err1?.code === 1 && permDuring === "granted");

        if (shouldTryStandardFallback) {
          try {
            position = await getCurrentPositionPromise({
              enableHighAccuracy: false,
              timeout: 10000,
              maximumAge: 60000,
            });
            lastError = null;
          } catch (err2: any) {
            lastError = err2 as GeolocationPositionError;
            console.warn("[VISROSLOT Geolocation Attempt 2 Fallback]", {
              code: err2?.code,
              message: err2?.message,
              browserPermission: permDuring,
            });
          }
        }
      }

      if (position && isValidCoords(position.coords.latitude, position.coords.longitude)) {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));

        let label = "Current location";
        let area: string | undefined;
        let city: string | undefined;
        let postalCode: string | undefined;
        let reverseGeocodeNotice: string | undefined;

        try {
          const revRes = await authFetch("/api/discover/reverse-geocode", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lat, lng }),
          });
          if (revRes.ok) {
            const revJson = await revRes.json();
            area = revJson?.area || undefined;
            city = revJson?.city || undefined;
            postalCode = revJson?.postalCode || undefined;
            if (revJson?.label && revJson.label !== "Current location") {
              label = revJson.label;
            } else {
              reverseGeocodeNotice =
                "Area name could not be resolved right now. Your coordinates are active for nearby distance matching.";
            }
          } else {
            reverseGeocodeNotice =
              "Area name could not be resolved right now. Your coordinates are active for nearby distance matching.";
          }
        } catch {
          reverseGeocodeNotice =
            "Area name could not be resolved right now. Your coordinates are active for nearby distance matching.";
        }

        // Retain valid coordinates unconditionally even if reverse geocoding failed
        setStatusMode("detected");
        setBrowserPermState("granted");
        onLocationChange({
          label,
          area,
          city,
          postalCode,
          lat,
          lng,
          source: "gps",
          reverseGeocodeNotice,
        });
        return;
      }

      // No valid position returned -> never invent or assume coordinates
      onLocationChange({ label: "", lat: null, lng: null, source: "none" });
      const latestPermAfter = await queryBrowserGeoPermission();
      setBrowserPermState(latestPermAfter);

      const errCode = lastError?.code;
      console.error("[VISROSLOT Geolocation Classification]", {
        code: errCode ?? "INVALID_COORDS",
        message: lastError?.message || "Invalid coordinates returned",
        browserPermission: latestPermAfter,
      });

      if (errCode === 1) {
        if (latestPermAfter === "granted") {
          // Chrome permission is Allow, so Windows / OS Location Services is blocking location access
          setStatusMode("windows_unavailable");
          setShowSettingsHelp(true);
        } else {
          setStatusMode("permission_denied");
        }
      } else if (errCode === 2 || (!errCode && position)) {
        setStatusMode("position_unavailable");
        setShowSettingsHelp(true);
      } else if (errCode === 3) {
        setStatusMode("timeout");
      } else {
        setStatusMode("unknown");
      }
    } finally {
      inFlightRef.current = false;
      setGeoLoading(false);
    }
  }, [onLocationChange]);

  // Compact active bar once valid customer coordinates are detected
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
            onClick={() => void requestDeviceGps()}
            disabled={geoLoading}
            className="px-3.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38] text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {geoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{geoLoading ? "Detecting..." : "Refresh Location"}</span>
          </button>
        </div>

        {location.reverseGeocodeNotice && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-800/40 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{location.reverseGeocodeNotice}</span>
          </div>
        )}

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

  const isErrorState =
    statusMode === "permission_denied" ||
    statusMode === "windows_unavailable" ||
    statusMode === "position_unavailable" ||
    statusMode === "timeout" ||
    statusMode === "unknown" ||
    statusMode === "not_now";

  const errorCopy = (() => {
    switch (statusMode) {
      case "permission_denied":
        return {
          heading: "Location permission is blocked",
          description:
            "Location permission is blocked. Allow location access for VISROSLOT in your browser settings.",
          showWindowsSteps: false,
        };
      case "windows_unavailable":
      case "position_unavailable":
        return {
          heading: "Device location unavailable",
          description:
            "Your device could not detect your current location. Check Windows location services and try again.",
          showWindowsSteps: true,
        };
      case "timeout":
        return {
          heading: "Location detection timed out",
          description: "Location detection is taking longer than expected. Please try again.",
          showWindowsSteps: false,
        };
      case "not_now":
        return {
          heading: "Location is required for nearby stores",
          description: "Turn on location access to discover businesses near you.",
          showWindowsSteps: false,
        };
      default:
        return {
          heading: "Couldn't detect your location",
          description: "We couldn't detect your location. Please try again.",
          showWindowsSteps: false,
        };
    }
  })();

  // Google-style permission / classified error card
  return (
    <section
      aria-label="Turn On Your Location"
      className="max-w-lg mx-auto my-8 sm:my-12 rounded-3xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-7 sm:p-9 shadow-sm text-center space-y-5"
    >
      <div className="w-14 h-14 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center mx-auto border border-[#C6E6D2] dark:border-[#046A38]/40">
        {geoLoading ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : isErrorState ? (
          <MapPinOff className="w-6 h-6" />
        ) : (
          <Compass className="w-6 h-6" />
        )}
      </div>

      {isErrorState ? (
        <>
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-[#202923] dark:text-white">
              {errorCopy.heading}
            </h2>
            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
              {errorCopy.description}
            </p>
            {browserPermState === "granted" && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] text-xs font-medium mt-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Browser site permission is already allowed</span>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void requestDeviceGps()}
              disabled={geoLoading}
              className="w-full sm:w-auto px-6 py-3 rounded-full bg-[#046A38] hover:bg-[#034D2B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
            >
              {geoLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>{geoLoading ? "Detecting location..." : "Try Again"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSettingsHelp((v) => !v)}
              className="w-full sm:w-auto px-5 py-3 rounded-full border border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38] text-[#202923] dark:text-[#F2F4F2] text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6]" />
              <span>Location Help</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showSettingsHelp ? "rotate-180" : ""}`}
              />
            </button>
          </div>

          {showSettingsHelp && (
            <div className="p-4 rounded-2xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D] text-left text-xs text-[#202923] dark:text-[#D5DDD7] space-y-2.5">
              {errorCopy.showWindowsSteps || browserPermState === "granted" ? (
                <>
                  <p className="font-semibold text-[#046A38] dark:text-[#9EF6B6]">
                    Check Windows 11 Location Services (your browser permission is already on):
                  </p>
                  <ol className="list-decimal pl-4 space-y-1 text-[#66736A] dark:text-[#A6B5AD]">
                    <li>
                      Open Windows <strong>Settings</strong> → <strong>Privacy &amp; security</strong> →{" "}
                      <strong>Location</strong>.
                    </li>
                    <li>
                      Turn <strong>ON</strong> <strong>Location services</strong>.
                    </li>
                    <li>
                      Turn <strong>ON</strong> <strong>Let desktop apps access your location</strong>.
                    </li>
                    <li>
                      Return to VISROSLOT and click <strong>Try Again</strong>.
                    </li>
                  </ol>
                </>
              ) : (
                <>
                  <p className="font-semibold text-[#046A38] dark:text-[#9EF6B6]">
                    How to enable location access in your browser:
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-[#66736A] dark:text-[#A6B5AD]">
                    <li>
                      <strong>Chrome / Desktop:</strong> Click the tune/lock icon left of{" "}
                      <code>visroslot.com</code> in the address bar → set <strong>Location</strong> to{" "}
                      <strong>Allow</strong>.
                    </li>
                    <li>
                      <strong>Windows 11:</strong> Also verify Windows{" "}
                      <strong>Settings → Privacy &amp; security → Location → Location services</strong> is{" "}
                      <strong>ON</strong>.
                    </li>
                    <li>
                      Return here and click <strong>Try Again</strong>.
                    </li>
                  </ul>
                </>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-[#202923] dark:text-white">
              Turn On Your Location
            </h2>
            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
              Allow location access to discover matching businesses near you.
            </p>
            {browserPermState === "granted" && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] text-xs font-medium mt-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Browser location permission is already enabled</span>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void requestDeviceGps()}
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
              onClick={() => setStatusMode("not_now")}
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
