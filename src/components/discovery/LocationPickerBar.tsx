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

type GeoPermissionState = "granted" | "denied" | "prompt" | "unsupported";

interface GeoDiagnosticsState {
  isSecureContext: boolean;
  geolocationAvailable: boolean;
  permissionState: GeoPermissionState;
  requestStatus: "idle" | "requesting" | "fallback_requesting" | "succeeded" | "failed";
  successCallbackFired: boolean;
  errorCode: number | null;
  errorMessage: string | null;
  timeoutMs: number;
  initiatedByClick: boolean;
}

const GEO_PRIMARY_TIMEOUT_MS = 10000;
const GEO_FALLBACK_TIMEOUT_MS = 10000;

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

async function queryBrowserGeoPermission(): Promise<GeoPermissionState> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return "unsupported";
  }
  try {
    const perm = await navigator.permissions.query({ name: "geolocation" as PermissionName });
    if (perm.state === "granted" || perm.state === "denied" || perm.state === "prompt") {
      return perm.state;
    }
  } catch {
    // Permissions API unavailable or unsupported for geolocation
  }
  return "unsupported";
}

export function LocationPickerBar({
  location,
  radiusKm,
  fromSlug,
  onLocationChange,
  onRadiusChange,
}: LocationPickerBarProps) {
  const [geoLoading, setGeoLoading] = useState(false);
  const [browserPermState, setBrowserPermState] = useState<GeoPermissionState>("unsupported");
  const [statusMode, setStatusMode] = useState<LocationStatusMode>(
    location.source === "gps" ? "detected" : "prompt"
  );
  const [showSettingsHelp, setShowSettingsHelp] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<GeoDiagnosticsState>(() => ({
    isSecureContext: typeof window !== "undefined" ? Boolean(window.isSecureContext) : false,
    geolocationAvailable: typeof navigator !== "undefined" && Boolean(navigator.geolocation),
    permissionState: "unsupported",
    requestStatus: "idle",
    successCallbackFired: false,
    errorCode: null,
    errorMessage: null,
    timeoutMs: GEO_PRIMARY_TIMEOUT_MS,
    initiatedByClick: false,
  }));

  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Passively observe Permissions API & dev/debug diagnostic flag without calling geolocation on render
  useEffect(() => {
    let active = true;
    let permObj: PermissionStatus | null = null;

    if (location.source === "gps") {
      setStatusMode("detected");
    }

    const isDevOrDebug =
      process.env.NODE_ENV !== "production" ||
      (typeof window !== "undefined" && window.location.search.includes("debugGeo=1"));
    setShowDiagnostics(isDevOrDebug);

    setDiagnostics((prev) => ({
      ...prev,
      isSecureContext: typeof window !== "undefined" ? Boolean(window.isSecureContext) : false,
      geolocationAvailable: typeof navigator !== "undefined" && Boolean(navigator.geolocation),
    }));

    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" as PermissionName })
        .then((perm) => {
          if (!active) return;
          permObj = perm;
          const st: GeoPermissionState =
            perm.state === "granted" || perm.state === "denied" || perm.state === "prompt"
              ? perm.state
              : "unsupported";
          setBrowserPermState(st);
          setDiagnostics((prev) => ({ ...prev, permissionState: st }));

          perm.onchange = () => {
            if (!active) return;
            const nextState: GeoPermissionState =
              perm.state === "granted" || perm.state === "denied" || perm.state === "prompt"
                ? perm.state
                : "unsupported";
            setBrowserPermState(nextState);
            setDiagnostics((prev) => ({ ...prev, permissionState: nextState }));
            if (nextState === "denied") {
              setStatusMode("permission_denied");
            }
          };
        })
        .catch(() => {
          if (active) setBrowserPermState("unsupported");
        });
    }

    return () => {
      active = false;
      if (permObj) permObj.onchange = null;
    };
  }, [location.source]);

  const handleSuccessPosition = useCallback(
    async (pos: GeolocationPosition, initiatedByClick: boolean) => {
      const latRaw = pos?.coords?.latitude;
      const lngRaw = pos?.coords?.longitude;
      const secureContext = typeof window !== "undefined" ? Boolean(window.isSecureContext) : false;

      if (!isValidCoords(latRaw, lngRaw)) {
        console.error("[VISROSLOT Geo] Invalid coordinates returned in successCallback", {
          isSecureContext: secureContext,
          geolocationAvailable: true,
          initiatedByClick,
        });
        inFlightRef.current = false;
        if (!mountedRef.current) return;
        setGeoLoading(false);
        setDiagnostics((prev) => ({
          ...prev,
          requestStatus: "failed",
          successCallbackFired: false,
          errorCode: 2,
          errorMessage: "Received invalid coordinates from device geolocation.",
        }));
        onLocationChange({ label: "", lat: null, lng: null, source: "none" });
        setStatusMode("position_unavailable");
        return;
      }

      const lat = Number(latRaw.toFixed(6));
      const lng = Number(lngRaw.toFixed(6));

      console.info("[VISROSLOT Geo] Coordinates detected", {
        isSecureContext: secureContext,
        geolocationAvailable: true,
        permissionState: browserPermState,
        initiatedByClick,
        accuracyMeters: Math.round(pos.coords.accuracy || 0),
        requestStatus: "succeeded",
      });

      const latestPerm = await queryBrowserGeoPermission();
      const resolvedPerm: GeoPermissionState =
        latestPerm === "unsupported" ? browserPermState : latestPerm;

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
              "Area name could not be resolved right now. Your coordinates are retained and nearby distances are calculated accurately.";
          }
        } else {
          reverseGeocodeNotice =
            "Area name could not be resolved right now. Your coordinates are retained and nearby distances are calculated accurately.";
        }
      } catch {
        reverseGeocodeNotice =
          "Area name could not be resolved right now. Your coordinates are retained and nearby distances are calculated accurately.";
      }

      inFlightRef.current = false;
      if (!mountedRef.current) return;

      setBrowserPermState(resolvedPerm);
      setDiagnostics((prev) => ({
        ...prev,
        isSecureContext: secureContext,
        geolocationAvailable: true,
        permissionState: resolvedPerm,
        requestStatus: "succeeded",
        successCallbackFired: true,
        errorCode: null,
        errorMessage: null,
        initiatedByClick,
      }));
      setGeoLoading(false);
      setStatusMode("detected");
      setShowSettingsHelp(false);

      // Retain valid coordinates unconditionally even if reverse geocoding failed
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
    },
    [browserPermState, onLocationChange]
  );

  const handleFinalGeoError = useCallback(
    async (err: GeolocationPositionError, initiatedByClick: boolean, timeoutMs: number) => {
      const secureContext = typeof window !== "undefined" ? Boolean(window.isSecureContext) : false;
      const latestPerm = await queryBrowserGeoPermission();
      const effectivePerm: GeoPermissionState =
        latestPerm !== "unsupported" ? latestPerm : browserPermState;

      console.error("[VISROSLOT Geo] Geolocation request failed", {
        isSecureContext: secureContext,
        geolocationAvailable: typeof navigator !== "undefined" && Boolean(navigator.geolocation),
        permissionState: effectivePerm,
        errorCode: err?.code ?? null,
        errorMessage: err?.message || "Unknown geolocation error",
        timeoutMs,
        initiatedByClick,
      });

      inFlightRef.current = false;
      if (!mountedRef.current) return;

      setGeoLoading(false);
      setBrowserPermState(effectivePerm);
      setDiagnostics({
        isSecureContext: secureContext,
        geolocationAvailable: typeof navigator !== "undefined" && Boolean(navigator.geolocation),
        permissionState: effectivePerm,
        requestStatus: "failed",
        successCallbackFired: false,
        errorCode: typeof err?.code === "number" ? err.code : null,
        errorMessage: err?.message || "Unknown geolocation error",
        timeoutMs,
        initiatedByClick,
      });

      // Never fall back to assumed, IP, or original business location
      onLocationChange({ label: "", lat: null, lng: null, source: "none" });

      if (err?.code === 1) {
        if (effectivePerm === "granted") {
          // Chrome permission is granted ("Allow" or "Only this time"), so OS/Windows Location Services is unavailable/blocking
          setStatusMode("windows_unavailable");
          setShowSettingsHelp(true);
        } else {
          setStatusMode("permission_denied");
        }
      } else if (err?.code === 2) {
        setStatusMode("position_unavailable");
        setShowSettingsHelp(true);
      } else if (err?.code === 3) {
        setStatusMode("timeout");
      } else {
        setStatusMode("unknown");
      }
    },
    [browserPermState, onLocationChange]
  );

  /**
   * Synchronously invokes navigator.geolocation.getCurrentPosition directly inside click handler
   * so Chrome "Only this time" user-activation is preserved.
   */
  const requestDeviceGps = useCallback(() => {
    if (inFlightRef.current) return;

    const secureContext = typeof window !== "undefined" ? Boolean(window.isSecureContext) : false;
    const geoAvailable = typeof navigator !== "undefined" && Boolean(navigator.geolocation);

    if (!geoAvailable) {
      setDiagnostics({
        isSecureContext: secureContext,
        geolocationAvailable: false,
        permissionState: browserPermState,
        requestStatus: "failed",
        successCallbackFired: false,
        errorCode: 2,
        errorMessage: "navigator.geolocation is unavailable in this browser.",
        timeoutMs: GEO_PRIMARY_TIMEOUT_MS,
        initiatedByClick: true,
      });
      setStatusMode("position_unavailable");
      return;
    }

    inFlightRef.current = true;
    setGeoLoading(true);
    setShowSettingsHelp(false);
    setDiagnostics({
      isSecureContext: secureContext,
      geolocationAvailable: true,
      permissionState: browserPermState,
      requestStatus: "requesting",
      successCallbackFired: false,
      errorCode: null,
      errorMessage: null,
      timeoutMs: GEO_PRIMARY_TIMEOUT_MS,
      initiatedByClick: true,
    });

    console.info("[VISROSLOT Geo] Starting geolocation request", {
      isSecureContext: secureContext,
      geolocationAvailable: true,
      permissionState: browserPermState,
      timeoutMs: GEO_PRIMARY_TIMEOUT_MS,
      initiatedByClick: true,
    });

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void handleSuccessPosition(pos, true);
      },
      (err1) => {
        console.warn("[VISROSLOT Geo] Primary high-accuracy attempt error", {
          errorCode: err1?.code,
          errorMessage: err1?.message,
          permissionState: browserPermState,
        });

        // Retry once with standard/cached Wi-Fi positioning on timeout or unavailable
        if (err1?.code === 2 || err1?.code === 3) {
          if (mountedRef.current) {
            setDiagnostics((prev) => ({
              ...prev,
              requestStatus: "fallback_requesting",
              errorCode: err1.code,
              errorMessage: err1.message,
              timeoutMs: GEO_FALLBACK_TIMEOUT_MS,
            }));
          }

          navigator.geolocation.getCurrentPosition(
            (pos2) => {
              void handleSuccessPosition(pos2, true);
            },
            (err2) => {
              void handleFinalGeoError(err2, true, GEO_FALLBACK_TIMEOUT_MS);
            },
            {
              enableHighAccuracy: false,
              timeout: GEO_FALLBACK_TIMEOUT_MS,
              maximumAge: 60000,
            }
          );
          return;
        }

        void handleFinalGeoError(err1, true, GEO_PRIMARY_TIMEOUT_MS);
      },
      {
        enableHighAccuracy: true,
        timeout: GEO_PRIMARY_TIMEOUT_MS,
        maximumAge: 30000,
      }
    );
  }, [browserPermState, handleFinalGeoError, handleSuccessPosition]);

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
            onClick={requestDeviceGps}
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
          codeLabel: "Code 1 — Permission denied",
          heading: "Location access is required",
          description:
            "Location access is required to discover stores near you. Please allow location access and try again.",
          showWindowsSteps: false,
        };
      case "windows_unavailable":
      case "position_unavailable":
        return {
          codeLabel:
            diagnostics.errorCode === 1
              ? "Code 1 — System location disabled"
              : "Code 2 — Position unavailable",
          heading: "Unable to detect your location",
          description:
            "Unable to detect your current location. Please check your device location settings and try again.",
          showWindowsSteps: true,
        };
      case "timeout":
        return {
          codeLabel: "Code 3 — Request timed out",
          heading: "Location detection timed out",
          description: "Location detection is taking longer than expected. Try again.",
          showWindowsSteps: false,
        };
      case "not_now":
        return {
          codeLabel: null,
          heading: "Location access is required",
          description:
            "Location access is required to discover stores near you. Please allow location access and try again.",
          showWindowsSteps: false,
        };
      default:
        return {
          codeLabel: diagnostics.errorCode ? `Code ${diagnostics.errorCode}` : "Unknown error",
          heading: "Unable to detect location",
          description: "Unable to detect your current location. Please check your device location settings and try again.",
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
            {errorCopy.codeLabel && (
              <div className="inline-block px-2.5 py-0.5 rounded-full bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] font-mono text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
                {errorCopy.codeLabel}
              </div>
            )}
            <h2 className="font-display text-2xl font-bold text-[#202923] dark:text-white">
              {errorCopy.heading}
            </h2>
            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
              {errorCopy.description}
            </p>
            {diagnostics.errorMessage && statusMode !== "not_now" && (
              <p className="text-xs text-[#66736A] dark:text-[#A6B5AD] font-mono break-words">
                Browser detail: {diagnostics.errorMessage}
              </p>
            )}
            {browserPermState === "granted" && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] text-xs font-medium mt-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Browser site permission is already enabled</span>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={requestDeviceGps}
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
                    Check Windows 11 Location Services:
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
                    How to enable location access in Chrome:
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-[#66736A] dark:text-[#A6B5AD]">
                    <li>
                      <strong>Chrome / Desktop:</strong> Click the tune/lock icon left of{" "}
                      <code>visroslot.com</code> in the address bar → set <strong>Location</strong> to{" "}
                      <strong>Allow</strong>.
                    </li>
                    <li>
                      <strong>Windows 11:</strong> Verify Windows{" "}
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
              onClick={() => setStatusMode("not_now")}
              disabled={geoLoading}
              className="w-full sm:w-auto px-6 py-3 rounded-full border border-[#D8DED8] dark:border-[#22322D] hover:bg-[#F8FAF8] dark:hover:bg-[#1B2A26] text-[#66736A] dark:text-[#A6B5AD] text-sm font-medium cursor-pointer"
            >
              Not Now
            </button>
          </div>
        </>
      )}

      {showDiagnostics && (
        <div className="p-3.5 rounded-2xl bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] text-left font-mono text-[11px] text-[#202923] dark:text-[#D5DDD7] space-y-1">
          <div className="font-semibold text-[#046A38] dark:text-[#9EF6B6]">
            Location Diagnostics
          </div>
          <div>Secure context: {String(diagnostics.isSecureContext)}</div>
          <div>Geolocation API: {diagnostics.geolocationAvailable ? "available" : "unavailable"}</div>
          <div>Permission state: {diagnostics.permissionState}</div>
          <div>Request status: {diagnostics.requestStatus}</div>
          <div>Error code: {diagnostics.errorCode ?? "none"}</div>
          <div>Error message: {diagnostics.errorMessage ?? "none"}</div>
        </div>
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
