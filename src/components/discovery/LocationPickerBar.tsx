"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  Loader2,
  MapPin,
  MapPinOff,
  RefreshCw,
  Search,
  Settings,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import { ManualLocationFallback } from "./ManualLocationFallback";

export interface SelectedCustomerLocation {
  label: string;
  area?: string;
  city?: string;
  district?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  lat: number | null;
  lng: number | null;
  accuracyMeters?: number;
  detectedAtMs?: number;
  clickStartedAtMs?: number;
  coordsElapsedMs?: number;
  addressElapsedMs?: number;
  addressLoading?: boolean;
  source: "gps" | "area_search" | "none";
  reverseGeocodeNotice?: string;
}

interface LocationPickerBarProps {
  location: SelectedCustomerLocation;
  radiusKm: number | null;
  fromSlug?: string;
  openFallbackNonce?: number;
  searchedPinCode?: string | null;
  searchedAreaLabel?: string | null;
  onClearSearch?: () => void;
  onLocationChange: React.Dispatch<React.SetStateAction<SelectedCustomerLocation>>;
  onRadiusChange: (radiusKm: number | null) => void;
  onDetectingChange?: (detecting: boolean) => void;
}

type LocationStatusMode =
  | "prompt"
  | "detecting"
  | "permission_denied"
  | "windows_unavailable"
  | "position_unavailable"
  | "timeout"
  | "unsupported"
  | "unknown"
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
  coordsMs?: number | null;
  addressMs?: number | null;
  accuracyMeters?: number | null;
  detectedTimestampIso?: string | null;
  debugLat?: number | null;
  debugLng?: number | null;
}

const GEO_GRANTED_FLAG_KEY = "visroslot_geo_granted_v1";
const LIVE_HIGH_ACCURACY_TIMEOUT_MS = 10000;
const FALLBACK_STANDARD_TIMEOUT_MS = 8000;

const RADIUS_PRESETS = [
  { label: "Smart Nearby", value: null },
  { label: "Within 3 km", value: 3 },
  { label: "Within 5 km", value: 5 },
  { label: "Within 10 km", value: 10 },
];

function readGrantedFlag(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(GEO_GRANTED_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

function writeGrantedFlag(granted: boolean): void {
  try {
    if (typeof window === "undefined") return;
    if (granted) {
      window.localStorage.setItem(GEO_GRANTED_FLAG_KEY, "1");
    } else {
      window.localStorage.removeItem(GEO_GRANTED_FLAG_KEY);
    }
  } catch {
    // Ignore storage quota/privacy restrictions cleanly
  }
}

function isValidCoords(lat: number, lng: number): boolean {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001)
  ) {
    return false;
  }
  if (lat > 65 && lng >= 5 && lng <= 40) return false;
  return true;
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
    // Permissions API unsupported for geolocation in this browser
  }
  return "unsupported";
}

function cleanStr(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const t = val.trim();
  if (!t) return undefined;
  const low = t.toLowerCase();
  if (low === "undefined" || low === "null") return undefined;
  return t;
}

export function LocationPickerBar({
  location,
  radiusKm,
  openFallbackNonce,
  searchedPinCode,
  searchedAreaLabel,
  onClearSearch,
  onLocationChange,
  onRadiusChange,
  onDetectingChange,
}: LocationPickerBarProps) {
  const [geoLoading, setGeoLoading] = useState(false);
  const [browserPermState, setBrowserPermState] = useState<GeoPermissionState>("unsupported");
  const [statusMode, setStatusMode] = useState<LocationStatusMode>(
    location.source === "gps" ? "detected" : "prompt"
  );
  const [showSettingsHelp, setShowSettingsHelp] = useState(false);
  const [showManualFallback, setShowManualFallback] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<GeoDiagnosticsState>(() => ({
    isSecureContext: typeof window !== "undefined" ? Boolean(window.isSecureContext) : false,
    geolocationAvailable: typeof navigator !== "undefined" && Boolean(navigator.geolocation),
    permissionState: "unsupported",
    requestStatus: "idle",
    successCallbackFired: false,
    errorCode: null,
    errorMessage: null,
    timeoutMs: LIVE_HIGH_ACCURACY_TIMEOUT_MS,
    initiatedByClick: false,
    coordsMs: null,
    addressMs: null,
    accuracyMeters: null,
    detectedTimestampIso: null,
    debugLat: null,
    debugLng: null,
  }));

  const inFlightRef = useRef(false);
  const requestSeqRef = useRef(0);
  const autoCheckedOnMountRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (openFallbackNonce && openFallbackNonce > 0) {
      setShowManualFallback(true);
    }
  }, [openFallbackNonce]);

  useEffect(() => {
    onDetectingChange?.(geoLoading);
  }, [geoLoading, onDetectingChange]);

  const resolveAddressInParallel = useCallback(
    async (lat: number, lng: number, requestSeq: number, startedAtMs: number) => {
      const addrStart = performance.now();
      try {
        const revRes = await authFetch("/api/discover/reverse-geocode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat, lng }),
        });

        const addressMs = Math.round(performance.now() - addrStart);
        if (!mountedRef.current || requestSeq !== requestSeqRef.current) return;

        if (revRes.ok) {
          const revJson = await revRes.json().catch(() => null);
          const area = cleanStr(revJson?.area);
          const city = cleanStr(revJson?.city);
          const district = cleanStr(revJson?.district);
          const state = cleanStr(revJson?.state);
          const postalCode = cleanStr(revJson?.postalCode);
          const country = cleanStr(revJson?.country);
          const resolvedLabel = cleanStr(revJson?.label) || "Detected location";
          const hasAnyField = Boolean(area || city || district || state || postalCode);

          console.info("[VISROSLOT Geo Perf] Address resolved", {
            addressMs,
            totalFromStartMs: Math.round(performance.now() - startedAtMs),
            provider: revJson?.provider || "unknown",
            resolved: hasAnyField,
          });

          setDiagnostics((prev) => ({ ...prev, addressMs }));
          onLocationChange((prev) => {
            if (prev.source !== "gps") return prev;
            return {
              ...prev,
              label: resolvedLabel,
              area,
              city,
              district,
              state,
              postalCode,
              country,
              addressElapsedMs: addressMs,
              addressLoading: false,
              reverseGeocodeNotice: hasAnyField
                ? undefined
                : "Exact area name could not be resolved right now. Distances use your current GPS coordinates.",
            };
          });
          return;
        }
      } catch {
        // Non-blocking fallback — never erase GPS coordinates
      }

      const failAddressMs = Math.round(performance.now() - addrStart);
      if (!mountedRef.current || requestSeq !== requestSeqRef.current) return;
      setDiagnostics((prev) => ({ ...prev, addressMs: failAddressMs }));
      onLocationChange((prev) =>
        prev.source === "gps"
          ? {
              ...prev,
              label: "Detected location",
              addressElapsedMs: failAddressMs,
              addressLoading: false,
              reverseGeocodeNotice:
                "Exact area name could not be resolved right now. Distances use your current GPS coordinates.",
            }
          : prev
      );
    },
    [onLocationChange]
  );

  const handleSuccessPosition = useCallback(
    async (
      pos: GeolocationPosition,
      startedAtMs: number,
      requestSeq: number,
      initiatedByClick: boolean
    ) => {
      const latRaw = pos?.coords?.latitude;
      const lngRaw = pos?.coords?.longitude;
      const secureContext = typeof window !== "undefined" ? Boolean(window.isSecureContext) : false;

      if (!isValidCoords(latRaw, lngRaw)) {
        inFlightRef.current = false;
        if (!mountedRef.current || requestSeq !== requestSeqRef.current) return;
        setGeoLoading(false);
        setDiagnostics((prev) => ({
          ...prev,
          requestStatus: "failed",
          successCallbackFired: false,
          errorCode: 2,
          errorMessage: "Received invalid coordinates from browser geolocation.",
        }));
        onLocationChange({ label: "", lat: null, lng: null, source: "none" });
        setStatusMode("position_unavailable");
        return;
      }

      const lat = Number(latRaw.toFixed(6));
      const lng = Number(lngRaw.toFixed(6));
      const accuracyMeters = Math.round(pos.coords.accuracy || 0);
      const coordsMs = Math.round(performance.now() - startedAtMs);
      const detectedTimestampIso = new Date(pos.timestamp || Date.now()).toISOString();

      // Remember that one-time location access succeeded (stores zero coordinates)
      writeGrantedFlag(true);

      inFlightRef.current = false;
      if (!mountedRef.current || requestSeq !== requestSeqRef.current) return;

      console.info("[VISROSLOT Geo Perf] Live GPS coordinates received", {
        coordsMs,
        accuracyMeters,
        initiatedByClick,
        timestamp: detectedTimestampIso,
        isSecureContext: secureContext,
      });

      setGeoLoading(false);
      setStatusMode("detected");
      setShowSettingsHelp(false);
      setDiagnostics((prev) => ({
        ...prev,
        isSecureContext: secureContext,
        geolocationAvailable: true,
        requestStatus: "succeeded",
        successCallbackFired: true,
        errorCode: null,
        errorMessage: null,
        coordsMs,
        accuracyMeters,
        detectedTimestampIso,
        debugLat: lat,
        debugLng: lng,
      }));

      // Trigger nearby store database search IMMEDIATELY alongside parallel reverse-geocoding
      onLocationChange({
        label: "Detected location",
        lat,
        lng,
        accuracyMeters,
        detectedAtMs: pos.timestamp || Date.now(),
        clickStartedAtMs: startedAtMs,
        coordsElapsedMs: coordsMs,
        addressLoading: true,
        source: "gps",
      });

      void resolveAddressInParallel(lat, lng, requestSeq, startedAtMs);

      void queryBrowserGeoPermission().then((perm) => {
        if (!mountedRef.current) return;
        const resolvedPerm = perm === "unsupported" ? browserPermState : perm;
        setBrowserPermState(resolvedPerm);
        setDiagnostics((prev) => ({ ...prev, permissionState: resolvedPerm }));
      });
    },
    [browserPermState, onLocationChange, resolveAddressInParallel]
  );

  const handleFinalGeoError = useCallback(
    async (err: GeolocationPositionError, timeoutMs: number, initiatedByClick: boolean) => {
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
        coordsMs: null,
        addressMs: null,
        accuracyMeters: null,
        detectedTimestampIso: null,
        debugLat: null,
        debugLng: null,
      });

      onLocationChange({ label: "", lat: null, lng: null, source: "none" });

      if (err?.code === 1) {
        if (effectivePerm === "granted") {
          setStatusMode("windows_unavailable");
          setShowSettingsHelp(true);
        } else {
          writeGrantedFlag(false);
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

  const triggerLocationRequest = useCallback(
    (initiatedByClick: boolean) => {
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
          errorCode: null,
          errorMessage: "Geolocation API unsupported in this browser.",
          timeoutMs: LIVE_HIGH_ACCURACY_TIMEOUT_MS,
          initiatedByClick,
        });
        setStatusMode("unsupported");
        return;
      }

      const startedAtMs = performance.now();
      const seq = ++requestSeqRef.current;
      inFlightRef.current = true;
      setGeoLoading(true);
      if (statusMode !== "detected") {
        setStatusMode("detecting");
      }
      setShowSettingsHelp(false);
      setDiagnostics({
        isSecureContext: secureContext,
        geolocationAvailable: true,
        permissionState: browserPermState,
        requestStatus: "requesting",
        successCallbackFired: false,
        errorCode: null,
        errorMessage: null,
        timeoutMs: LIVE_HIGH_ACCURACY_TIMEOUT_MS,
        initiatedByClick,
        coordsMs: null,
        addressMs: null,
        accuracyMeters: null,
        detectedTimestampIso: null,
        debugLat: null,
        debugLng: null,
      });

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          void handleSuccessPosition(pos, startedAtMs, seq, initiatedByClick);
        },
        (err1) => {
          console.warn("[VISROSLOT Geo] Live high-accuracy GPS attempt error", {
            errorCode: err1?.code,
            errorMessage: err1?.message,
            permissionState: browserPermState,
          });

          if (err1?.code === 2 || err1?.code === 3) {
            if (mountedRef.current) {
              setDiagnostics((prev) => ({
                ...prev,
                requestStatus: "fallback_requesting",
                errorCode: err1.code,
                errorMessage: err1.message,
                timeoutMs: FALLBACK_STANDARD_TIMEOUT_MS,
              }));
            }

            navigator.geolocation.getCurrentPosition(
              (pos2) => {
                void handleSuccessPosition(pos2, startedAtMs, seq, initiatedByClick);
              },
              (err2) => {
                void handleFinalGeoError(err2, FALLBACK_STANDARD_TIMEOUT_MS, initiatedByClick);
              },
              {
                enableHighAccuracy: false,
                timeout: FALLBACK_STANDARD_TIMEOUT_MS,
                maximumAge: 0,
              }
            );
            return;
          }

          void handleFinalGeoError(err1, LIVE_HIGH_ACCURACY_TIMEOUT_MS, initiatedByClick);
        },
        {
          enableHighAccuracy: true,
          timeout: LIVE_HIGH_ACCURACY_TIMEOUT_MS,
          maximumAge: 0,
        }
      );
    },
    [browserPermState, handleFinalGeoError, handleSuccessPosition, statusMode]
  );

  // Automatic one-time permission check on mount:
  // If already granted earlier, fetch fresh GPS automatically without showing any permission screen!
  useEffect(() => {
    let active = true;
    let permObj: PermissionStatus | null = null;

    const isDevOrDebug =
      process.env.NODE_ENV !== "production" ||
      (typeof window !== "undefined" && window.location.search.includes("debugGeo=1"));
    setShowDiagnostics(isDevOrDebug);

    setDiagnostics((prev) => ({
      ...prev,
      isSecureContext: typeof window !== "undefined" ? Boolean(window.isSecureContext) : false,
      geolocationAvailable: typeof navigator !== "undefined" && Boolean(navigator.geolocation),
    }));

    if (location.source === "gps") {
      setStatusMode("detected");
    }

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

          if (!autoCheckedOnMountRef.current && location.source === "none") {
            autoCheckedOnMountRef.current = true;
            if (st === "granted") {
              writeGrantedFlag(true);
              triggerLocationRequest(false);
            } else if (st === "denied") {
              writeGrantedFlag(false);
              setStatusMode("permission_denied");
            } else if (st === "unsupported" && readGrantedFlag()) {
              triggerLocationRequest(false);
            }
          }

          perm.onchange = () => {
            if (!active) return;
            const nextState: GeoPermissionState =
              perm.state === "granted" || perm.state === "denied" || perm.state === "prompt"
                ? perm.state
                : "unsupported";
            setBrowserPermState(nextState);
            setDiagnostics((prev) => ({ ...prev, permissionState: nextState }));
            if (nextState === "granted" && location.source === "none") {
              writeGrantedFlag(true);
              triggerLocationRequest(false);
            } else if (nextState === "denied") {
              writeGrantedFlag(false);
              setStatusMode("permission_denied");
            }
          };
        })
        .catch(() => {
          if (!active) return;
          setBrowserPermState("unsupported");
          // Never interpret unsupported Permissions API as denied; auto-retry only if previously granted
          if (!autoCheckedOnMountRef.current && location.source === "none" && readGrantedFlag()) {
            autoCheckedOnMountRef.current = true;
            triggerLocationRequest(false);
          }
        });
    } else if (!autoCheckedOnMountRef.current && location.source === "none" && readGrantedFlag()) {
      autoCheckedOnMountRef.current = true;
      triggerLocationRequest(false);
    }

    return () => {
      active = false;
      if (permObj) permObj.onchange = null;
    };
  }, [location.source, triggerLocationRequest]);

  // Unified inline bar (zero standalone/blocking permission page!)
  const hasSelectedLocation = location.source !== "none";
  const activePinOverride =
    searchedPinCode ||
    (location.source === "area_search" && location.postalCode && /^\d{6}$/.test(location.postalCode)
      ? location.postalCode
      : null);
  const activeAreaOverride = !activePinOverride ? searchedAreaLabel || null : null;
  const locationChips = hasSelectedLocation
    ? activePinOverride
      ? [{ label: "PIN Code", value: activePinOverride }]
      : activeAreaOverride
      ? [{ label: "Area / City", value: activeAreaOverride }]
      : [
          location.postalCode ? { label: "PIN Code", value: location.postalCode } : null,
          location.area ? { label: "Area", value: location.area } : null,
          location.city ? { label: "City", value: location.city } : null,
          location.district && location.district.toLowerCase() !== location.city?.toLowerCase()
            ? { label: "District", value: location.district }
            : null,
          location.state ? { label: "State", value: location.state } : null,
        ].filter((item): item is { label: string; value: string } => Boolean(item))
    : [];

  const isErrorState =
    statusMode === "permission_denied" ||
    statusMode === "windows_unavailable" ||
    statusMode === "position_unavailable" ||
    statusMode === "timeout" ||
    statusMode === "unsupported" ||
    statusMode === "unknown";

  const errorMessageText = (() => {
    switch (statusMode) {
      case "permission_denied":
        return "Location access is blocked. Allow location access for VISROSLOT in your browser settings.";
      case "windows_unavailable":
      case "position_unavailable":
        return "Your device could not determine your current location. Check your device location settings and try again.";
      case "timeout":
        return "Location detection is taking longer than expected. Please try again.";
      case "unsupported":
        return "Your browser does not support automatic location detection.";
      default:
        return "Your device could not determine your current location. Please try again.";
    }
  })();

  return (
    <section
      aria-label="Location Detection and Distance Filters"
      className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-4 sm:p-5 shadow-xs space-y-3"
    >
      {hasSelectedLocation ? (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/30 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center shrink-0 mt-0.5">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-[#046A38] dark:text-[#9EF6B6]">
                    {activePinOverride
                      ? `Showing PIN Code Stores: PIN ${activePinOverride}`
                      : activeAreaOverride
                      ? `Showing Stores For: ${activeAreaOverride}`
                      : `${
                          location.source === "gps"
                            ? "Your detected location:"
                            : "Selected manual location:"
                        } ${
                          location.area && location.city
                            ? `${location.area}, ${location.city}`
                            : location.label
                        }`}
                  </span>
                  {location.addressLoading && !activePinOverride && !activeAreaOverride && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Confirming your area &amp; PIN code...</span>
                    </span>
                  )}
                </div>

                {locationChips.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {locationChips.map((chip) => (
                      <span
                        key={chip.label}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D] text-[#202923] dark:text-[#F2F4F2]"
                      >
                        <span className="text-[#66736A] dark:text-[#A6B5AD]">{chip.label}:</span>
                        <span className="font-semibold">{chip.value}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-sm font-semibold text-[#202923] dark:text-[#F2F4F2]">
                    {location.addressLoading ? "Detecting area details..." : location.label}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(activePinOverride || activeAreaOverride) && location.source === "gps" && onClearSearch && (
                <button
                  type="button"
                  onClick={onClearSearch}
                  className="px-3.5 py-2 rounded-xl bg-[#DDF3E5]/60 dark:bg-[#046A38]/25 border border-[#C6E6D2] dark:border-[#046A38]/40 text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#DDF3E5]"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Use Live Location</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => triggerLocationRequest(true)}
                disabled={geoLoading}
                title="Refresh or switch to live GPS"
                className="px-3.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38] text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {geoLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{location.source === "gps" ? (geoLoading ? "Refreshing..." : "Refresh Location") : "Use Live GPS"}</span>
              </button>
              {location.source !== "gps" && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowManualFallback((v) => !v)}
                    className="px-3 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38] text-xs font-medium text-[#202923] dark:text-[#F2F4F2] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6]" />
                    <span>{showManualFallback ? "Hide Search" : "Change Area"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onLocationChange({ label: "", lat: null, lng: null, source: "none" });
                      setShowManualFallback(true);
                    }}
                    title="Clear selected area"
                    className="px-2.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] hover:border-rose-500 text-xs text-[#66736A] hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {location.reverseGeocodeNotice && !location.addressLoading && (
            <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-800/40 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{location.reverseGeocodeNotice}</span>
            </div>
          )}

          {showManualFallback && (
            <ManualLocationFallback
              onSelectLocation={(nextLoc) => {
                onLocationChange(nextLoc);
                setShowManualFallback(false);
              }}
              onCancel={() => setShowManualFallback(false)}
            />
          )}
        </>
      ) : geoLoading || statusMode === "detecting" ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#202923] dark:text-[#F2F4F2]">
            <Loader2 className="w-4 h-4 animate-spin text-[#046A38] dark:text-[#9EF6B6] shrink-0" />
            <span>Detecting your live location automatically...</span>
          </div>
          <button
            type="button"
            onClick={() => setShowManualFallback((v) => !v)}
            className="text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] hover:underline cursor-pointer"
          >
            Enter Area or PIN Instead
          </button>
        </div>
      ) : isErrorState ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 max-w-2xl">
              <div className="w-8 h-8 rounded-full bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                <MapPinOff className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-xs sm:text-sm font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  {errorMessageText}
                </div>
                {diagnostics.errorMessage && (
                  <div className="text-[11px] font-mono text-[#66736A] dark:text-[#A6B5AD]">
                    Detail: {diagnostics.errorMessage}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {statusMode !== "unsupported" && (
                <button
                  type="button"
                  onClick={() => triggerLocationRequest(true)}
                  disabled={geoLoading}
                  className="px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Location</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSettingsHelp((v) => !v)}
                className="px-3 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] text-xs font-medium text-[#202923] dark:text-[#F2F4F2] inline-flex items-center gap-1 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6]" />
                <span>Help</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showSettingsHelp ? "rotate-180" : ""}`}
                />
              </button>
            </div>
          </div>

          {showSettingsHelp && (
            <div className="p-3.5 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D] text-xs text-[#66736A] dark:text-[#A6B5AD] space-y-1">
              {statusMode === "windows_unavailable" || statusMode === "position_unavailable" ? (
                <>
                  <div className="font-semibold text-[#202923] dark:text-[#F2F4F2]">
                    Enable device location services:
                  </div>
                  <div>
                    On Windows 11: open <strong>Settings → Privacy &amp; security → Location</strong>, turn ON{" "}
                    <strong>Location services</strong> and <strong>Let desktop apps access your location</strong>, then click <strong>Retry Location</strong>.
                  </div>
                </>
              ) : (
                <>
                  <div className="font-semibold text-[#202923] dark:text-[#F2F4F2]">
                    Enable browser location permission:
                  </div>
                  <div>
                    Click the site-settings icon left of <code>visroslot.com</code> in Chrome’s address bar, set <strong>Location</strong> to <strong>Allow</strong>, then click <strong>Retry Location</strong>.
                  </div>
                </>
              )}
            </div>
          )}

          {/* Always provide Method 2, 3 & 4 fallbacks immediately whenever GPS fails */}
          <ManualLocationFallback
            onSelectLocation={(nextLoc) => {
              onLocationChange(nextLoc);
              setShowManualFallback(false);
            }}
          />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/30 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs sm:text-sm font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  Turn on location once to discover registered stores near you
                </div>
                <div className="text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
                  Once allowed, VISROSLOT automatically detects fresh GPS coordinates on future visits without asking again.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => triggerLocationRequest(true)}
                disabled={geoLoading}
                className="px-4 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Allow Location</span>
              </button>
              <button
                type="button"
                onClick={() => setShowManualFallback((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8E2DC] bg-white px-3.5 py-2 text-xs font-semibold text-[#1A2A22] hover:bg-[#F4F7F5] transition"
              >
                <span>Select Location Manually</span>
              </button>
            </div>
          </div>

          {showManualFallback && (
            <ManualLocationFallback
              onSelectLocation={(nextLoc) => {
                onLocationChange(nextLoc);
                setShowManualFallback(false);
              }}
              onCancel={() => setShowManualFallback(false)}
            />
          )}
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

      {showDiagnostics && (
        <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] font-mono text-[11px] text-[#202923] dark:text-[#D5DDD7] flex flex-wrap gap-x-4 gap-y-1">
          <span className="font-semibold text-[#046A38] dark:text-[#9EF6B6]">Location Diagnostics:</span>
          <span>Secure: {String(diagnostics.isSecureContext)}</span>
          <span>API: {diagnostics.geolocationAvailable ? "available" : "unavailable"}</span>
          <span>Permission: {diagnostics.permissionState}</span>
          <span>Status: {diagnostics.requestStatus}</span>
          {diagnostics.debugLat !== null && diagnostics.debugLat !== undefined && diagnostics.debugLng !== null && diagnostics.debugLng !== undefined && (
            <span>Coords: {diagnostics.debugLat}, {diagnostics.debugLng}</span>
          )}
          {diagnostics.detectedTimestampIso && (
            <span>Time: {diagnostics.detectedTimestampIso}</span>
          )}
          {diagnostics.coordsMs !== null && diagnostics.coordsMs !== undefined && (
            <span>GPS time: {diagnostics.coordsMs} ms</span>
          )}
          {diagnostics.addressMs !== null && diagnostics.addressMs !== undefined && (
            <span>Address time: {diagnostics.addressMs} ms</span>
          )}
        </div>
      )}
    </section>
  );
}
