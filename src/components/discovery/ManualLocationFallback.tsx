"use client";

import React, { useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Home,
  Loader2,
  MapPin,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import type { PlaceCandidateSuggestion } from "@/lib/discovery/geo";
import type { SelectedCustomerLocation } from "./LocationPickerBar";

export type FallbackMethodTab = "area" | "residential" | "building";

interface ManualLocationFallbackProps {
  initialTab?: FallbackMethodTab;
  onSelectLocation: (loc: SelectedCustomerLocation) => void;
  onCancel?: () => void;
}

export function ManualLocationFallback({
  initialTab = "area",
  onSelectLocation,
  onCancel,
}: ManualLocationFallbackProps) {
  const [tab, setTab] = useState<FallbackMethodTab>(initialTab);

  // Method 2: Area / PIN Search state
  const [areaInput, setAreaInput] = useState("");
  const [areaSuggestions, setAreaSuggestions] = useState<PlaceCandidateSuggestion[]>([]);
  const [areaSearching, setAreaSearching] = useState(false);
  const [areaError, setAreaError] = useState<string | null>(null);
  const [ambiguousNotice, setAmbiguousNotice] = useState(false);

  // Method 3: Private Residential Address state (ephemeral — never persisted or logged)
  const [resForm, setResForm] = useState({
    houseFlat: "",
    building: "",
    street: "",
    area: "",
    landmark: "",
    postalCode: "",
    city: "",
    district: "",
    state: "",
    country: "India",
  });
  const [resLoading, setResLoading] = useState(false);
  const [resError, setResError] = useState<string | null>(null);
  const [resConfirmation, setResConfirmation] = useState<{
    resolvedCoords: boolean;
    formattedAddress: string;
    area?: string;
    city?: string;
    district?: string;
    state?: string;
    postalCode?: string;
    country?: string;
    latitude: number | null;
    longitude: number | null;
  } | null>(null);

  // Method 4: Building / Residency Autocomplete (Final Fallback)
  const [bldgInput, setBldgInput] = useState("");
  const [bldgSuggestions, setBldgSuggestions] = useState<PlaceCandidateSuggestion[]>([]);
  const [bldgSearching, setBldgSearching] = useState(false);
  const [bldgError, setBldgError] = useState<string | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<PlaceCandidateSuggestion | null>(null);

  // Debounced autocomplete for Method 2 (Area / PIN)
  useEffect(() => {
    if (tab !== "area") return;
    const q = areaInput.trim();
    if (q.length < 2) {
      setAreaSuggestions([]);
      setAmbiguousNotice(false);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      setAreaSearching(true);
      setAreaError(null);
      try {
        const res = await authFetch(
          `/api/discover/place-search?mode=area&q=${encodeURIComponent(q)}`,
          { cache: "no-store" }
        );
        const data = await res.json().catch(() => null);
        if (!active) return;
        setAreaSuggestions(Array.isArray(data?.suggestions) ? data.suggestions : []);
      } catch {
        if (active) setAreaSuggestions([]);
      } finally {
        if (active) setAreaSearching(false);
      }
    }, 320);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [areaInput, tab]);

  // Debounced autocomplete for Method 4 (Building / Residency, >= 3 chars)
  useEffect(() => {
    if (tab !== "building" || selectedBuilding) return;
    const q = bldgInput.trim();
    if (q.length < 3) {
      setBldgSuggestions([]);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      setBldgSearching(true);
      setBldgError(null);
      try {
        const res = await authFetch(
          `/api/discover/place-search?mode=building&q=${encodeURIComponent(q)}`,
          { cache: "no-store" }
        );
        const data = await res.json().catch(() => null);
        if (!active) return;
        setBldgSuggestions(Array.isArray(data?.suggestions) ? data.suggestions : []);
      } catch {
        if (active) setBldgSuggestions([]);
      } finally {
        if (active) setBldgSearching(false);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [bldgInput, tab, selectedBuilding]);

  const applySuggestion = (item: PlaceCandidateSuggestion, source: "area_search" | "building_select") => {
    onSelectLocation({
      label: item.formattedAddress || item.name,
      area: item.area || (source === "area_search" ? item.name : undefined),
      city: item.city,
      district: item.district,
      state: item.state,
      postalCode: item.postalCode,
      country: item.country || "India",
      lat: item.latitude,
      lng: item.longitude,
      source,
      placeId: item.placeId,
      formattedAddress: item.formattedAddress,
      addressLoading: false,
      reverseGeocodeNotice:
        item.latitude === null || item.longitude === null
          ? "Coordinates unavailable for this selection — showing area/PIN matches without distance estimates."
          : undefined,
    });
  };

  const handleSubmitAreaSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = areaInput.trim();
    if (q.length < 2) {
      setAreaError("Please enter an area, city, or 6-digit PIN code.");
      return;
    }
    setAreaError(null);
    setAmbiguousNotice(false);

    if (areaSuggestions.length === 1) {
      applySuggestion(areaSuggestions[0], "area_search");
      return;
    }
    if (areaSuggestions.length > 1) {
      // Never silently choose one when multiple areas match
      setAmbiguousNotice(true);
      return;
    }

    setAreaSearching(true);
    try {
      const res = await authFetch(
        `/api/discover/place-search?mode=area&q=${encodeURIComponent(q)}`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => null);
      const hits: PlaceCandidateSuggestion[] = Array.isArray(data?.suggestions)
        ? data.suggestions
        : [];
      if (hits.length === 1) {
        applySuggestion(hits[0], "area_search");
        return;
      }
      if (hits.length > 1) {
        setAreaSuggestions(hits);
        setAmbiguousNotice(true);
        return;
      }

      // Direct area/PIN matching without inventing coordinates when external geocoder returns 0 hits
      const isPin = /^\d{6}$/.test(q);
      onSelectLocation({
        label: isPin ? `PIN ${q}` : q,
        area: isPin ? undefined : q,
        postalCode: isPin ? q : undefined,
        lat: null,
        lng: null,
        source: "area_search",
        addressLoading: false,
        reverseGeocodeNotice:
          "Coordinates unavailable for this search — showing stores matching your entered area or PIN without fabricated distance.",
      });
    } finally {
      setAreaSearching(false);
    }
  };

  const handleResolveResidential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resForm.area.trim() && !resForm.city.trim() && !resForm.postalCode.trim()) {
      setResError("Please enter at least your area, city, or 6-digit PIN code.");
      return;
    }
    setResLoading(true);
    setResError(null);
    try {
      const res = await authFetch("/api/discover/place-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(resForm),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.address) {
        setResError(data?.message || "Could not verify address right now. Please check your details.");
        return;
      }
      setResConfirmation(data.address);
    } catch {
      setResError("Unable to verify address right now. Please try again.");
    } finally {
      setResLoading(false);
    }
  };

  const handleConfirmResidential = () => {
    if (!resConfirmation) return;
    const publicDisplay =
      [resConfirmation.area, resConfirmation.city, resConfirmation.postalCode]
        .filter(Boolean)
        .join(", ") || "Selected address area";
    onSelectLocation({
      label: publicDisplay,
      area: resConfirmation.area,
      city: resConfirmation.city,
      district: resConfirmation.district,
      state: resConfirmation.state,
      postalCode: resConfirmation.postalCode,
      country: resConfirmation.country || "India",
      lat: resConfirmation.latitude,
      lng: resConfirmation.longitude,
      source: "residential",
      formattedAddress: resConfirmation.formattedAddress,
      addressLoading: false,
      reverseGeocodeNotice: resConfirmation.resolvedCoords
        ? undefined
        : "Exact building coordinates could not be resolved — showing stores matching your area and PIN without fabricated distances.",
    });
  };

  return (
    <div className="pt-3 border-t border-[#E8EDE9] dark:border-[#22322D] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs sm:text-sm font-bold text-[#202923] dark:text-[#F2F4F2]">
            Can&apos;t detect your location?
          </h3>
          <p className="text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
            Find businesses by entering your area, PIN code, residential address, or building name.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-[#66736A] hover:text-[#202923] inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        )}
      </div>

      {/* Method switcher */}
      <div className="flex flex-wrap gap-1.5 text-xs">
        <button
          type="button"
          onClick={() => setTab("area")}
          className={`px-3 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            tab === "area"
              ? "bg-[#046A38] text-white border-[#046A38]"
              : "bg-[#F8FAF8] dark:bg-[#0E1513] border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38]"
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          <span>Area or PIN Code</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("residential")}
          className={`px-3 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            tab === "residential"
              ? "bg-[#046A38] text-white border-[#046A38]"
              : "bg-[#F8FAF8] dark:bg-[#0E1513] border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38]"
          }`}
        >
          <Home className="w-3.5 h-3.5" />
          <span>Enter My Residential Address</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("building")}
          className={`px-3 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            tab === "building"
              ? "bg-[#046A38] text-white border-[#046A38]"
              : "bg-[#F8FAF8] dark:bg-[#0E1513] border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38]"
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Search Building / Residency</span>
        </button>
      </div>

      {/* METHOD 2: Area or PIN Code */}
      {tab === "area" && (
        <div className="space-y-2.5">
          <form onSubmit={handleSubmitAreaSearch} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <MapPin className="w-4 h-4 text-[#66736A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={areaInput}
                onChange={(e) => setAreaInput(e.target.value)}
                placeholder="Enter your area, city or PIN code"
                className="w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] focus:outline-none focus:border-[#046A38]"
              />
            </div>
            <button
              type="submit"
              disabled={areaSearching}
              className="px-4 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
            >
              {areaSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              <span>Search Stores</span>
            </button>
          </form>

          {areaError && <p className="text-xs text-rose-600 dark:text-rose-400">{areaError}</p>}

          {ambiguousNotice && areaSuggestions.length > 1 && (
            <p className="text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6]">
              Multiple matching areas found — select your exact location below:
            </p>
          )}

          {areaSuggestions.length > 0 && (
            <div className="rounded-xl border border-[#D8DED8] dark:border-[#22322D] bg-[#FAF9F6] dark:bg-[#0E1513] divide-y divide-[#E8EDE9] dark:divide-[#22322D] max-h-60 overflow-y-auto">
              {areaSuggestions.map((item) => (
                <button
                  key={item.placeId}
                  type="button"
                  onClick={() => applySuggestion(item, "area_search")}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[#DDF3E5]/50 dark:hover:bg-[#046A38]/20 transition-colors cursor-pointer space-y-0.5"
                >
                  <div className="text-xs font-semibold text-[#202923] dark:text-white flex items-center justify-between gap-2">
                    <span>{item.name}</span>
                    {item.postalCode && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#E8EDE9] dark:bg-[#141F1C]">
                        PIN {item.postalCode}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#66736A] dark:text-[#A6B5AD] truncate">
                    {item.formattedAddress}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* METHOD 3: Private Residential Address */}
      {tab === "residential" && (
        <div className="space-y-3">
          {!resConfirmation ? (
            <form onSubmit={handleResolveResidential} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  placeholder="House / Flat Number (optional)"
                  value={resForm.houseFlat}
                  onChange={(e) => setResForm({ ...resForm, houseFlat: e.target.value })}
                  className="px-3 py-2 text-xs rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D]"
                />
                <input
                  type="text"
                  placeholder="Apartment / Building / Residency"
                  value={resForm.building}
                  onChange={(e) => setResForm({ ...resForm, building: e.target.value })}
                  className="px-3 py-2 text-xs rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D]"
                />
                <input
                  type="text"
                  placeholder="Street / Road"
                  value={resForm.street}
                  onChange={(e) => setResForm({ ...resForm, street: e.target.value })}
                  className="px-3 py-2 text-xs rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D]"
                />
                <input
                  type="text"
                  required
                  placeholder="Area / Locality *"
                  value={resForm.area}
                  onChange={(e) => setResForm({ ...resForm, area: e.target.value })}
                  className="px-3 py-2 text-xs rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D]"
                />
                <input
                  type="text"
                  placeholder="Landmark (optional)"
                  value={resForm.landmark}
                  onChange={(e) => setResForm({ ...resForm, landmark: e.target.value })}
                  className="px-3 py-2 text-xs rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D]"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  placeholder="PIN Code *"
                  value={resForm.postalCode}
                  onChange={(e) =>
                    setResForm({ ...resForm, postalCode: e.target.value.replace(/\D/g, "").slice(0, 6) })
                  }
                  className="px-3 py-2 text-xs rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] font-mono"
                />
                <input
                  type="text"
                  required
                  placeholder="City *"
                  value={resForm.city}
                  onChange={(e) => setResForm({ ...resForm, city: e.target.value })}
                  className="px-3 py-2 text-xs rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D]"
                />
                <input
                  type="text"
                  placeholder="District"
                  value={resForm.district}
                  onChange={(e) => setResForm({ ...resForm, district: e.target.value })}
                  className="px-3 py-2 text-xs rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D]"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="State"
                    value={resForm.state}
                    onChange={(e) => setResForm({ ...resForm, state: e.target.value })}
                    className="w-1/2 px-3 py-2 text-xs rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D]"
                  />
                  <input
                    type="text"
                    placeholder="Country"
                    value={resForm.country}
                    onChange={(e) => setResForm({ ...resForm, country: e.target.value })}
                    className="w-1/2 px-3 py-2 text-xs rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D]"
                  />
                </div>
              </div>

              {resError && <p className="text-xs text-rose-600 dark:text-rose-400">{resError}</p>}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#66736A] dark:text-[#A6B5AD] inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#046A38]" />
                  <span>Private — never stored or shared with businesses</span>
                </span>
                <button
                  type="submit"
                  disabled={resLoading}
                  className="px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {resLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Home className="w-3.5 h-3.5" />}
                  <span>Find Stores Near My Address</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="p-3.5 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#C6E6D2] dark:border-[#046A38]/40 space-y-2.5">
              <div className="text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm your address to find nearby stores:</span>
              </div>
              <p className="text-xs text-[#202923] dark:text-white font-medium">
                {resConfirmation.formattedAddress}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmResidential}
                  className="px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm &amp; Search Nearby Stores
                </button>
                <button
                  type="button"
                  onClick={() => setResConfirmation(null)}
                  className="px-3.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] text-xs font-semibold cursor-pointer"
                >
                  Edit Address
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* METHOD 4: Google Maps-Style Building / Residency Autocomplete */}
      {tab === "building" && (
        <div className="space-y-2.5">
          {!selectedBuilding ? (
            <>
              <div className="relative">
                <Building2 className="w-4 h-4 text-[#66736A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={bldgInput}
                  onChange={(e) => setBldgInput(e.target.value)}
                  placeholder="Type apartment, residency or building (e.g. RR Residency, Moula Ali)"
                  className="w-full pl-9 pr-10 py-2.5 text-xs sm:text-sm rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] focus:outline-none focus:border-[#046A38]"
                />
                {bldgSearching && (
                  <Loader2 className="w-4 h-4 animate-spin text-[#046A38] absolute right-3 top-1/2 -translate-y-1/2" />
                )}
              </div>

              {bldgError && <p className="text-xs text-rose-600 dark:text-rose-400">{bldgError}</p>}

              {bldgInput.trim().length >= 3 && !bldgSearching && bldgSuggestions.length === 0 && (
                <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D] text-xs text-[#66736A] flex flex-wrap items-center justify-between gap-2">
                  <span>No matching building found in directory. You can enter your full address manually.</span>
                  <button
                    type="button"
                    onClick={() => setTab("residential")}
                    className="text-[#046A38] dark:text-[#9EF6B6] font-semibold hover:underline cursor-pointer"
                  >
                    Enter Residential Address →
                  </button>
                </div>
              )}

              {bldgSuggestions.length > 0 && (
                <div className="rounded-xl border border-[#D8DED8] dark:border-[#22322D] bg-[#FAF9F6] dark:bg-[#0E1513] divide-y divide-[#E8EDE9] dark:divide-[#22322D] max-h-72 overflow-y-auto">
                  {bldgSuggestions.map((b) => (
                    <button
                      key={b.placeId}
                      type="button"
                      onClick={() => setSelectedBuilding(b)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-[#DDF3E5]/50 dark:hover:bg-[#046A38]/20 transition-colors cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#202923] dark:text-white">{b.name}</span>
                        {b.postalCode && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#E8EDE9] dark:bg-[#141F1C]">
                            PIN: {b.postalCode}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#66736A] dark:text-[#A6B5AD] flex flex-wrap gap-x-2">
                        {b.street && <span>{b.street}</span>}
                        {b.area && <span>• {b.area}</span>}
                        {b.city && <span>• {b.city}</span>}
                        {b.district && b.district !== b.city && <span>• {b.district}</span>}
                        {b.state && <span>• {b.state}</span>}
                        {b.country && <span>• {b.country}</span>}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="p-3.5 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#C6E6D2] dark:border-[#046A38]/40 space-y-2.5">
              <div className="text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Selected Building / Residency:</span>
              </div>
              <div className="text-xs text-[#202923] dark:text-white font-semibold">
                {selectedBuilding.name}
              </div>
              <div className="text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
                {selectedBuilding.formattedAddress}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => applySuggestion(selectedBuilding, "building_select")}
                  className="px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm &amp; Find Nearby Stores
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBuilding(null)}
                  className="px-3.5 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] text-xs font-semibold cursor-pointer"
                >
                  Change Selection
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBuilding(null);
                    setTab("residential");
                  }}
                  className="px-3 py-2 text-xs text-[#046A38] dark:text-[#9EF6B6] font-semibold hover:underline cursor-pointer"
                >
                  Enter Manually Instead
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
