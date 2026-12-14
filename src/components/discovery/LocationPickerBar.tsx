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
  source: "gps" | "none";
  reverseGeocodeNotice?: string;
}

interface LocationPickerBarProps {
  location: SelectedCustomerLocation;
  radiusKm: number | null;
  fromSlug?: string;
  onLocationChange: React.Dispatch<React.SetStateAction<SelectedCustomerLocation>>;
  onRadiusChange: (radiusKm: number | null) => void;
}

type LocationStatusMode =
  | "prompt"
  | "permission_denied"
  | "windows_unavailable"
  | "position_unavailable"
  | "timeout"
  | "unsupported"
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
  coordsMs?: number | null;
  addressMs?: number | null;
  accuracyMeters?: number | null;
  detectedTimestampIso?: string | null;
  debugLat?: number | null;
  debugLng?: number | null;
}

const LIVE_HIGH_ACCURACY_TIMEOUT_MS = 10000;
const FALLBACK_STANDARD_TIMEOUT_MS = 8000;

const RADIUS_PRESETS = [
  { label: "Smart Nearby", value: null },
  { label: "Within 3 km", value: 3 },
  { label: "Within 5 km", value: 5 },
  { label: "Within 10 km", value: 10 },
];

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
  // Reject swapped Indian coordinates (e.g. lat ~78, lng ~17)
  if (lat > 65 && lng >= 5 && lng <= 40) return false;
  return true;
}

function quickDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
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
    // Permissions API unsupported for geolocation in some browsers/WebViews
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
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Passively observe Permissions API & debug flag without requesting geolocation on render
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
            totalFromClickMs: Math.round(performance.now() - startedAtMs),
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
                : "Exact area name could not be resolved right now. Distances use your current coordinates.",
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
                "Exact area name could not be resolved right now. Distances use your current coordinates.",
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
      isRefresh: boolean,
      usedHighAccuracy: boolean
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

      inFlightRef.current = false;
      if (!mountedRef.current || requestSeq !== requestSeqRef.current) return;

      const detectedTimestampIso = new Date(pos.timestamp || Date.now()).toISOString();

      console.info("[VISROSLOT Geo Perf] Live GPS coordinates received", {
        coordsMs,
        accuracyMeters,
        usedHighAccuracy,
        isRefresh,
        timestamp: detectedTimestampIso,
        isSecureContext: secureContext,
      });

      // Dispatch coordinates IMMEDIATELY so nearby store database search runs in parallel with reverse-geocoding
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

      // Kick off reverse geocoding + passive permission query simultaneously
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
    async (err: GeolocationPositionError, timeoutMs: number) => {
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
        initiatedByClick: true,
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
        initiatedByClick: true,
        coordsMs: null,
        addressMs: null,
      });

      onLocationChange({ label: "", lat: null, lng: null, source: "none" });

      if (err?.code === 1) {
        if (effectivePerm === "granted") {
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
   * Synchronously invokes navigator.geolocation.getCurrentPosition() on click
   * with enableHighAccuracy: true and maximumAge: 0 to obtain real live coordinates (no stale cache).
   */
  const triggerLocationRequest = useCallback(
    (isRefresh: boolean) => {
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
          initiatedByClick: true,
        });
        setStatusMode("unsupported");
        return;
      }

      const startedAtMs = performance.now();
      const seq = ++requestSeqRef.current;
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
        timeoutMs: LIVE_HIGH_ACCURACY_TIMEOUT_MS,
        initiatedByClick: true,
        coordsMs: null,
        addressMs: null,
        accuracyMeters: null,
        detectedTimestampIso: null,
        debugLat: null,
        debugLng: null,
      });

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          void handleSuccessPosition(pos, startedAtMs, seq, isRefresh, true);
        },
        (err1) => {
          console.warn("[VISROSLOT Geo] Live high-accuracy GPS attempt error", {
            errorCode: err1?.code,
            errorMessage: err1?.message,
            permissionState: browserPermState,
          });

          // Retry once with standard Wi-Fi positioning (still maximumAge: 0, no stale cache)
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
                void handleSuccessPosition(pos2, startedAtMs, seq, isRefresh, false);
              },
              (err2) => {
                void handleFinalGeoError(err2, FALLBACK_STANDARD_TIMEOUT_MS);
              },
              {
                enableHighAccuracy: false,
                timeout: FALLBACK_STANDARD_TIMEOUT_MS,
                maximumAge: 0,
              }
            );
            return;
          }

          void handleFinalGeoError(err1, LIVE_HIGH_ACCURACY_TIMEOUT_MS);
        },
        {
          enableHighAccuracy: true,
          timeout: LIVE_HIGH_ACCURACY_TIMEOUT_MS,
          maximumAge: 0,
        }
      );
    },
    [browserPermState, handleFinalGeoError, handleSuccessPosition]
  );

  // Compact active bar displaying structured resolved PIN, area, city, district, state
  if (location.source === "gps") {
    const locationChips = [
      location.postalCode ? { label: "PIN Code", value: location.postalCode } : null,
      location.area ? { label: "Area", value: location.area } : null,
      location.city ? { label: "City", value: location.city } : null,
      location.district && location.district.toLowerCase() !== location.city?.toLowerCase()
        ? { label: "District", value: location.district }
        : null,
      location.state ? { label: "State", value: location.state } : null,
    ].filter((item): item is { label: string; value: string } => Boolean(item));

    return (
      <section
        aria-label="Your Detected Location"
        className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-4 sm:p-5 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/30 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center shrink-0 mt-0.5">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-[#046A38] dark:text-[#9EF6B6]">
                  Your detected location: {location.area && location.city ? `${location.area}, ${location.city}` : location.label}
                </span>
                {typeof location.accuracyMeters === "number" && location.accuracyMeters > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] font-mono text-[10px] text-[#66736A] dark:text-[#A6B5AD]">
                    GPS ±{location.accuracyMeters} m
                  </span>
                )}
                {location.addressLoading && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Resolving area &amp; PIN code...</span>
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

          <button
            type="button"
            onClick={() => triggerLocationRequest(true)}
            disabled={geoLoading}
            title="Refresh detected location"
            className="px-3.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38] text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
          >
            {geoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{geoLoading ? "Refreshing..." : "Refresh Location"}</span>
          </button>
        </div>

        {typeof location.accuracyMeters === "number" && location.accuracyMeters > 1000 && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-800/40 text-[11px] text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                Poor GPS accuracy (±{location.accuracyMeters} m — approximate device position). Refresh outdoors or check Windows/device location services for exact distance.
              </span>
            </span>
            <button
              type="button"
              onClick={() => triggerLocationRequest(true)}
              className="font-semibold underline cursor-pointer"
            >
              Refresh Exact GPS
            </button>
          </div>
        )}

        {location.reverseGeocodeNotice && !location.addressLoading && (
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
            {diagnostics.accuracyMeters !== null && diagnostics.accuracyMeters !== undefined && (
              <span>Accuracy: ±{diagnostics.accuracyMeters} m</span>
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

  const isErrorState =
    statusMode === "permission_denied" ||
    statusMode === "windows_unavailable" ||
    statusMode === "position_unavailable" ||
    statusMode === "timeout" ||
    statusMode === "unsupported" ||
    statusMode === "unknown" ||
    statusMode === "not_now";

  const errorCopy = (() => {
    switch (statusMode) {
      case "permission_denied":
        return {
          codeLabel: "PERMISSION_DENIED (Code 1)",
          heading: "Location access is blocked",
          description:
            "Location access is blocked. Allow location access for VISROSLOT in your browser settings.",
          showWindowsSteps: false,
        };
      case "windows_unavailable":
      case "position_unavailable":
        return {
          codeLabel:
            diagnostics.errorCode === 1
              ? "SYSTEM_LOCATION_DISABLED (Code 1)"
              : "POSITION_UNAVAILABLE (Code 2)",
          heading: "Device location unavailable",
          description:
            "Your device could not determine your current location. Check your device location settings and try again.",
          showWindowsSteps: true,
        };
      case "timeout":
        return {
          codeLabel: "TIMEOUT (Code 3)",
          heading: "Location detection timed out",
          description: "Location detection is taking longer than expected. Please try again.",
          showWindowsSteps: false,
        };
      case "unsupported":
        return {
          codeLabel: "UNSUPPORTED",
          heading: "Browser location unsupported",
          description: "Your browser does not support automatic location detection.",
          showWindowsSteps: false,
        };
      case "not_now":
        return {
          codeLabel: null,
          heading: "Find Stores Near You",
          description:
            "Turn on your location to automatically discover businesses offering your preferred service nearby.",
          showWindowsSteps: false,
        };
      default:
        return {
          codeLabel: diagnostics.errorCode ? `Code ${diagnostics.errorCode}` : "ERROR",
          heading: "Unable to detect location",
          description:
            "Your device could not determine your current location. Check your device location settings and try again.",
          showWindowsSteps: false,
        };
    }
  })();

  // Clean permission / classified error card
  return (
    <section
      aria-label="Find Stores Near You"
      className="max-w-lg mx-auto my-8 sm:my-12 rounded-3xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-7 sm:p-9 shadow-sm text-center space-y-5"
    >
      <div className="w-14 h-14 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center mx-auto border border-[#C6E6D2] dark:border-[#046A38]/40">
        {geoLoading ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : isErrorState && statusMode !== "not_now" ? (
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
            {statusMode !== "unsupported" && (
              <button
                type="button"
                onClick={() => triggerLocationRequest(false)}
                disabled={geoLoading}
                className="w-full sm:w-auto px-6 py-3 rounded-full bg-[#046A38] hover:bg-[#034D2B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
              >
                {geoLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>
                  {geoLoading
                    ? "Detecting location..."
                    : statusMode === "not_now"
                    ? "Turn On Location"
                    : "Try Again"}
                </span>
              </button>
            )}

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
                    Check Windows 11 / Device Location Settings:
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
                      <strong>Chrome / Desktop:</strong> Click the site-settings icon left of{" "}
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
              Find Stores Near You
            </h2>
            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
              Turn on your location to automatically discover businesses offering your preferred service nearby.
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
              onClick={() => triggerLocationRequest(false)}
              disabled={geoLoading}
              className="w-full sm:w-auto px-7 py-3 rounded-full bg-[#046A38] hover:bg-[#034D2B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
            >
              {geoLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <MapPin className="w-4 h-4" />
              )}
              <span>{geoLoading ? "Detecting location..." : "Detect Live Location"}</span>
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
          {diagnostics.coordsMs !== null && diagnostics.coordsMs !== undefined && (
            <div>Coords time: {diagnostics.coordsMs} ms</div>
          )}
          {diagnostics.addressMs !== null && diagnostics.addressMs !== undefined && (
            <div>Address time: {diagnostics.addressMs} ms</div>
          )}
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
