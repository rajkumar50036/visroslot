"use client";

import React, { useEffect, useState } from "react";
import { Loader2, MapPin, Search, X } from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import type { PlaceCandidateSuggestion } from "@/lib/discovery/geo";
import { getCitiesForState, INDIAN_STATE_NAMES } from "@/lib/location/indiaStatesCities";
import type { SelectedCustomerLocation } from "./LocationPickerBar";

interface ManualLocationFallbackProps {
  onSelectLocation: (loc: SelectedCustomerLocation) => void;
  onCancel?: () => void;
}

export function ManualLocationFallback({
  onSelectLocation,
  onCancel,
}: ManualLocationFallbackProps) {
  const [areaInput, setAreaInput] = useState("");
  const [selectedState, setSelectedState] = useState("");
  const [selectedCity, setSelectedCity] = useState("");
  const [areaSuggestions, setAreaSuggestions] = useState<PlaceCandidateSuggestion[]>([]);
  const [areaSearching, setAreaSearching] = useState(false);
  const [areaError, setAreaError] = useState<string | null>(null);
  const [ambiguousNotice, setAmbiguousNotice] = useState(false);
  const availableCities = getCitiesForState(selectedState);

  // Debounced live suggestions for Area / City / PIN Code
  useEffect(() => {
    const raw = areaInput.trim();
    if (raw.length < 2) {
      setAreaSuggestions([]);
      setAmbiguousNotice(false);
      return;
    }
    const q = [raw, selectedCity, selectedState].filter(Boolean).join(", ");
    let active = true;
    const timer = setTimeout(async () => {
      setAreaSearching(true);
      setAreaError(null);
      try {
        const res = await authFetch(
          `/api/discover/place-search?q=${encodeURIComponent(q)}`,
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
  }, [areaInput, selectedCity, selectedState]);

  const applySuggestion = (item: PlaceCandidateSuggestion) => {
    onSelectLocation({
      label: item.formattedAddress || item.name,
      area: item.area || item.name,
      city: item.city || selectedCity || undefined,
      district: item.district,
      state: item.state || selectedState || undefined,
      postalCode: item.postalCode,
      country: item.country || "India",
      lat: item.latitude,
      lng: item.longitude,
      source: "area_search",
      addressLoading: false,
      reverseGeocodeNotice:
        item.latitude === null || item.longitude === null
          ? "Coordinates unavailable for this selection — showing area/PIN matches without distance estimates."
          : undefined,
    });
  };

  const handleSubmitAreaSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = areaInput.trim();
    const hasManualCityOrState = Boolean(selectedCity || selectedState);
    if (raw.length < 2 && !hasManualCityOrState) {
      setAreaError("Enter an area/PIN code, or select your State and City.");
      return;
    }
    setAreaError(null);
    setAmbiguousNotice(false);

    if (raw.length >= 2 && areaSuggestions.length === 1) {
      applySuggestion(areaSuggestions[0]);
      return;
    }
    if (raw.length >= 2 && areaSuggestions.length > 1) {
      setAmbiguousNotice(true);
      return;
    }

    const q = [raw, selectedCity, selectedState].filter(Boolean).join(", ");
    setAreaSearching(true);
    try {
      const res = await authFetch(
        `/api/discover/place-search?q=${encodeURIComponent(q)}`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => null);
      const hits: PlaceCandidateSuggestion[] = Array.isArray(data?.suggestions)
        ? data.suggestions
        : [];
      if (raw.length >= 2 && hits.length === 1) {
        applySuggestion(hits[0]);
        return;
      }
      if (raw.length >= 2 && hits.length > 1) {
        setAreaSuggestions(hits);
        setAmbiguousNotice(true);
        return;
      }

      const isPin = /^\d{6}$/.test(raw);
      const pinMatch = raw.match(/\b(\d{6})\b/);
      const firstHit = hits[0];
      const fallbackLabel =
        isPin
          ? `PIN ${raw}`
          : [raw, selectedCity, selectedState].filter(Boolean).join(", ");
      onSelectLocation({
        label: fallbackLabel,
        area: raw && !isPin ? raw : undefined,
        city: selectedCity || firstHit?.city || undefined,
        state: selectedState || firstHit?.state || undefined,
        postalCode: isPin ? raw : pinMatch ? pinMatch[1] : undefined,
        country: "India",
        lat: !raw && firstHit ? firstHit.latitude : null,
        lng: !raw && firstHit ? firstHit.longitude : null,
        source: "area_search",
        addressLoading: false,
        reverseGeocodeNotice:
          !raw && firstHit && firstHit.latitude !== null && firstHit.longitude !== null
            ? undefined
            : "Showing stores matching your selected location without fabricated distance estimates.",
      });
    } finally {
      setAreaSearching(false);
    }
  };

  return (
    <div className="pt-3 border-t border-[#E8EDE9] dark:border-[#22322D] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs sm:text-sm font-bold text-[#202923] dark:text-[#F2F4F2]">
            Can&apos;t detect your location?
          </h3>
          <p className="text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
            Find businesses by entering your area or PIN code.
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

      <form onSubmit={handleSubmitAreaSearch} className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <select
            aria-label="Select State"
            value={selectedState}
            onChange={(e) => {
              setSelectedState(e.target.value);
              setSelectedCity("");
              setAreaError(null);
            }}
            className="w-full px-3 py-2.5 text-xs sm:text-sm rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] focus:outline-none focus:border-[#046A38]"
          >
            <option value="">Select State (Optional)</option>
            {INDIAN_STATE_NAMES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label="Select City"
            value={selectedCity}
            onChange={(e) => {
              setSelectedCity(e.target.value);
              setAreaError(null);
            }}
            disabled={!selectedState}
            className="w-full px-3 py-2.5 text-xs sm:text-sm rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#D8DED8] dark:border-[#22322D] focus:outline-none focus:border-[#046A38] disabled:opacity-60"
          >
            <option value="">
              {selectedState ? "Select City (Optional)" : "Select State first"}
            </option>
            {availableCities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <MapPin className="w-4 h-4 text-[#66736A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={areaInput}
              onChange={(e) => setAreaInput(e.target.value)}
              placeholder="Enter your area or PIN code (optional if State/City selected)"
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
        </div>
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
              onClick={() => applySuggestion(item)}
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
  );
}
