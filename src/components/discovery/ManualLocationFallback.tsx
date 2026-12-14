"use client";

import React, { useEffect, useState } from "react";
import { Loader2, MapPin, Search, X } from "lucide-react";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import type { PlaceCandidateSuggestion } from "@/lib/discovery/geo";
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
  const [areaSuggestions, setAreaSuggestions] = useState<PlaceCandidateSuggestion[]>([]);
  const [areaSearching, setAreaSearching] = useState(false);
  const [areaError, setAreaError] = useState<string | null>(null);
  const [ambiguousNotice, setAmbiguousNotice] = useState(false);

  // Debounced live suggestions for Area / City / PIN Code
  useEffect(() => {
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
  }, [areaInput]);

  const applySuggestion = (item: PlaceCandidateSuggestion) => {
    onSelectLocation({
      label: item.formattedAddress || item.name,
      area: item.area || item.name,
      city: item.city,
      district: item.district,
      state: item.state,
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
    const q = areaInput.trim();
    if (q.length < 2) {
      setAreaError("Please enter your area, city, or 6-digit PIN code.");
      return;
    }
    setAreaError(null);
    setAmbiguousNotice(false);

    if (areaSuggestions.length === 1) {
      applySuggestion(areaSuggestions[0]);
      return;
    }
    if (areaSuggestions.length > 1) {
      setAmbiguousNotice(true);
      return;
    }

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
      if (hits.length === 1) {
        applySuggestion(hits[0]);
        return;
      }
      if (hits.length > 1) {
        setAreaSuggestions(hits);
        setAmbiguousNotice(true);
        return;
      }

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
