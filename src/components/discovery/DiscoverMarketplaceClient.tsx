"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  ExternalLink,
  List,
  Loader2,
  Lock,
  Map as MapIcon,
  PlusCircle,
  Search,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { getFirebaseClient } from "@/lib/firebase/client";
import { authFetch, syncServerSessionCookie } from "@/lib/auth/clientAuthFetch";
import { DISCOVERY_CATEGORIES, getCategoryLabel } from "@/lib/discovery/geo";
import {
  DiscoveryPriceComparisonGroup,
  DiscoveryStoreCardItem,
} from "@/types/database";
import { LocationPickerBar, SelectedCustomerLocation } from "./LocationPickerBar";
import { StoreRecommendationCard } from "./StoreRecommendationCard";
import { SuggestStoreModal } from "./SuggestStoreModal";

interface DiscoverMarketplaceClientProps {
  initialCategory?: string;
}

function DiscoverMarketplaceInner({
  initialCategory = "all",
}: DiscoverMarketplaceClientProps) {
  const searchParams = useSearchParams();
  const fromSlug = searchParams.get("fromSlug") || "";
  const fromId = searchParams.get("fromId") || "";
  const initialServiceParam = searchParams.get("service") || "";
  const paramCategory = searchParams.get("category") || "";
  const fallbackArea = searchParams.get("fallbackArea") || "";

  const [authStatus, setAuthStatus] = useState<"checking" | "authenticated" | "unauthenticated">(
    "checking"
  );

  const [category, setCategory] = useState<string>(initialCategory || "all");
  const [searchInput, setSearchInput] = useState(initialServiceParam);
  const [activeQuery, setActiveQuery] = useState(initialServiceParam);
  const initializedFromParamsRef = useRef(false);

  const [location, setLocation] = useState<SelectedCustomerLocation>({
    label: "All Locations",
    lat: null,
    lng: null,
    source: "none",
  });
  const [radiusKm, setRadiusKm] = useState<number | null>(null);
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [sort, setSort] = useState<"recommended" | "nearest" | "price_low" | "rating_high">("recommended");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");

  const [stores, setStores] = useState<DiscoveryStoreCardItem[]>([]);
  const [comparisons, setComparisons] = useState<DiscoveryPriceComparisonGroup[]>([]);
  const [availableCities, setAvailableCities] = useState<string[]>([]);
  const [availableServices, setAvailableServices] = useState<string[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [focusedMapStore, setFocusedMapStore] = useState<DiscoveryStoreCardItem | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);

  // Preserve service / category context seamlessly from original booking link
  useEffect(() => {
    if (initializedFromParamsRef.current) return;
    initializedFromParamsRef.current = true;
    if (initialServiceParam) {
      setSearchInput(initialServiceParam);
      setActiveQuery(initialServiceParam);
    }
    if (initialCategory === "all" && paramCategory) {
      const matchedCat = DISCOVERY_CATEGORIES.find(
        (c) =>
          c.slug === paramCategory.toLowerCase() ||
          c.label.toLowerCase().includes(paramCategory.toLowerCase())
      );
      if (matchedCat) setCategory(matchedCat.slug);
    }
  }, [initialServiceParam, initialCategory, paramCategory]);

  // Strict privacy gate: verify customer authentication before fetching any alternative store data
  useEffect(() => {
    const { auth, isConfigured } = getFirebaseClient();
    if (!isConfigured || !auth) {
      setAuthStatus("unauthenticated");
      setLoading(false);
      return;
    }

    let mounted = true;
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!mounted) return;
      if (user) {
        await syncServerSessionCookie(user).catch(() => false);
        if (mounted) setAuthStatus("authenticated");
      } else {
        setStores([]);
        setComparisons([]);
        setAuthStatus("unauthenticated");
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const buildQueryParams = useCallback(
    (targetPage: number) => {
      const sp = new URLSearchParams({
        page: String(targetPage),
        limit: "4",
        sort,
      });
      if (fromId) sp.set("fromId", fromId);
      if (fromSlug) sp.set("fromSlug", fromSlug);
      if (category && category !== "all") sp.set("category", category);
      if (activeQuery.trim()) {
        sp.set("q", activeQuery.trim());
        sp.set("service", activeQuery.trim());
      }
      if (location.lat !== null && location.lng !== null) {
        sp.set("lat", String(location.lat));
        sp.set("lng", String(location.lng));
      }
      if (location.area) sp.set("area", location.area);
      if (location.city) sp.set("city", location.city);
      if (location.postalCode) sp.set("postalCode", location.postalCode);
      if (radiusKm !== null && radiusKm > 0) sp.set("radiusKm", String(radiusKm));
      if (verifiedOnly) sp.set("verifiedOnly", "1");
      if (availableOnly) sp.set("availableOnly", "1");
      const parsedMax = Number(maxPrice);
      if (Number.isFinite(parsedMax) && parsedMax > 0) sp.set("maxPrice", String(parsedMax));
      return sp.toString();
    },
    [
      fromId,
      fromSlug,
      category,
      activeQuery,
      location,
      radiusKm,
      sort,
      verifiedOnly,
      availableOnly,
      maxPrice,
    ]
  );

  useEffect(() => {
    if (authStatus !== "authenticated") return;
    let active = true;
    setLoading(true);
    setPage(1);

    authFetch(`/api/discover?${buildQueryParams(1)}`, { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          if (active) setAuthStatus("unauthenticated");
          return null;
        }
        return res.ok ? res.json() : null;
      })
      .then((data) => {
        if (!active || !data) return;
        const list: DiscoveryStoreCardItem[] = Array.isArray(data?.stores) ? data.stores : [];
        setStores(list);
        setComparisons(Array.isArray(data?.comparisons) ? data.comparisons : []);
        if (Array.isArray(data?.availableCities)) setAvailableCities(data.availableCities);
        if (Array.isArray(data?.availableServices)) setAvailableServices(data.availableServices);
        setTotalMatching(Number(data?.totalMatching || 0));
        setHasMore(Boolean(data?.hasMore));
        const withCoords = list.find((s) => s.latitude !== null && s.longitude !== null) || null;
        setFocusedMapStore(withCoords);
      })
      .catch(() => {
        if (active) {
          setStores([]);
          setComparisons([]);
          setTotalMatching(0);
          setHasMore(false);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authStatus, buildQueryParams]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || authStatus !== "authenticated") return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const res = await authFetch(`/api/discover?${buildQueryParams(nextPage)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        const incoming: DiscoveryStoreCardItem[] = Array.isArray(data?.stores) ? data.stores : [];
        setStores((prev) => {
          const seen = new Set(prev.map((s) => s.id));
          return [...prev, ...incoming.filter((s) => !seen.has(s.id))];
        });
        setPage(nextPage);
        setHasMore(Boolean(data?.hasMore));
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput);
  };

  const currentDiscoverUrl =
    typeof window !== "undefined"
      ? `${window.location.pathname}${window.location.search}`
      : "/discover";
  const loginRedirectHref = `/login?type=customer&reason=discover&next=${encodeURIComponent(
    currentDiscoverUrl
  )}`;

  const storesWithCoords = stores.filter((s) => s.latitude !== null && s.longitude !== null);
  const mapTarget = focusedMapStore || storesWithCoords[0] || null;

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] text-slate-900 dark:text-[#F2F4F2] flex flex-col">
      <Navbar />

      <main className="flex-1 pt-24 pb-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          {authStatus === "checking" ? (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-sm text-slate-600 dark:text-[#A6B5AD]">
              <Loader2 className="w-6 h-6 animate-spin text-[#1D4ED8]" />
              <span>Verifying your session...</span>
            </div>
          ) : authStatus === "unauthenticated" ? (
            <section
              aria-label="Sign in required for alternative store discovery"
              className="max-w-xl mx-auto my-10 p-8 sm:p-10 rounded-2xl bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] shadow-sm text-center space-y-5"
            >
              <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-[#1D4ED8] dark:text-blue-400 flex items-center justify-center mx-auto border border-blue-200 dark:border-blue-800">
                <Lock className="w-5 h-5" />
              </div>

              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  Sign in to discover more businesses offering this service near you.
                </h1>
                <p className="text-sm text-slate-600 dark:text-[#A6B5AD] leading-relaxed">
                  Choose your own area or PIN code, compare real service prices and verified ratings, and book whichever business you prefer.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                <Link
                  href={loginRedirectHref}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors"
                >
                  Sign In / Create Account
                </Link>
                {fromSlug && (
                  <Link
                    href={`/book/${fromSlug}`}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-200 dark:border-[#22322D] text-slate-700 dark:text-[#D5DDD7] hover:border-[#1D4ED8] text-sm font-medium inline-flex items-center justify-center gap-1.5"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back to original booking page</span>
                  </Link>
                )}
              </div>
            </section>
          ) : (
            <>
              {/* Context strip if coming from an individual booking link */}
              {fromSlug && (
                <div className="px-4 py-3 rounded-xl bg-white dark:bg-[#141F1C] border border-blue-200 dark:border-blue-900/60 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="text-slate-700 dark:text-[#D5DDD7]">
                    Showing alternative businesses offering similar services
                    {initialServiceParam ? (
                      <>
                        {" "}for <strong className="text-[#1D4ED8] dark:text-blue-300">{initialServiceParam}</strong>
                      </>
                    ) : null}
                    {" "}— original store excluded.
                  </div>
                  <Link
                    href={`/book/${fromSlug}`}
                    className="inline-flex items-center gap-1.5 text-[#1D4ED8] dark:text-blue-400 font-semibold hover:underline"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Return to original store</span>
                  </Link>
                </div>
              )}

              {/* Header */}
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-mono uppercase tracking-wider text-[#1D4ED8] dark:text-blue-400 font-semibold">
                    VISROSLOT Alternative Discovery
                  </div>
                  <h1 className="font-display text-2xl sm:text-4xl font-bold text-slate-900 dark:text-[#F2F4F2]">
                    {category === "all"
                      ? "Explore More Businesses"
                      : `${getCategoryLabel(category)} Near You`}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-[#A6B5AD]">
                    Compare genuine prices, verified ratings, distance and real appointment availability in your chosen area.
                  </p>
                </div>

                {/* Service / Store search */}
                <form onSubmit={handleSearchSubmit} className="w-full md:w-96 flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Search service or store (e.g. Haircut)..."
                      className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    Search
                  </button>
                </form>
              </div>

              {/* VISROSLOT Registered Business Assurance */}
              <div className="px-4 py-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-[#D5DDD7]">
                <span>
                  Showing <strong className="text-[#1D4ED8] dark:text-blue-300">only registered VISROSLOT businesses</strong> with active services.
                </span>
                {availableServices.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-[#A6B5AD]">
                      Which service:
                    </span>
                    <select
                      aria-label="Which service"
                      value={availableServices.find((s) => s.toLowerCase() === activeQuery.trim().toLowerCase()) || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSearchInput(val);
                        setActiveQuery(val);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-[#0E1513] text-xs font-medium focus:outline-none focus:border-[#1D4ED8]"
                    >
                      <option value="">All Registered Services</option>
                      {availableServices.map((svcName) => (
                        <option key={svcName} value={svcName}>
                          {svcName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Customer Area Selection ("Find Stores in Your Area") */}
              <LocationPickerBar
                location={location}
                radiusKm={radiusKm}
                fallbackArea={fallbackArea || null}
                availableCities={availableCities}
                onLocationChange={setLocation}
                onRadiusChange={setRadiusKm}
              />

              {/* Category Strip */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {DISCOVERY_CATEGORIES.map((cat) => {
                  const active = category === cat.slug;
                  return (
                    <button
                      key={cat.slug}
                      type="button"
                      onClick={() => setCategory(cat.slug)}
                      className={`px-3.5 py-2 rounded-full text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? "bg-[#1D4ED8] text-white border-[#1D4ED8]"
                          : "bg-white dark:bg-[#141F1C] text-slate-800 dark:text-[#D5DDD7] border-slate-200 dark:border-[#22322D] hover:border-[#1D4ED8]"
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Sorting, Price & Eligibility Filters, View Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 border-y border-slate-200 dark:border-[#22322D]">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-[#A6B5AD] mr-1">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Filters:</span>
                  </span>

                  <button
                    type="button"
                    onClick={() => setVerifiedOnly((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      verifiedOnly
                        ? "bg-blue-50 dark:bg-blue-950/40 border-[#1D4ED8] text-[#1D4ED8] dark:text-blue-300"
                        : "bg-white dark:bg-[#141F1C] border-slate-200 dark:border-[#22322D]"
                    }`}
                  >
                    <BadgeCheck className="w-3.5 h-3.5" />
                    <span>Verified Businesses</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAvailableOnly((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      availableOnly
                        ? "bg-blue-50 dark:bg-blue-950/40 border-[#1D4ED8] text-[#1D4ED8] dark:text-blue-300"
                        : "bg-white dark:bg-[#141F1C] border-slate-200 dark:border-[#22322D]"
                    }`}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>Available Slots</span>
                  </button>

                  <select
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    aria-label="Maximum service price"
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#22322D] bg-white dark:bg-[#141F1C] text-xs font-medium focus:outline-none focus:border-[#1D4ED8]"
                  >
                    <option value="">Any Price</option>
                    <option value="299">Under ₹299</option>
                    <option value="500">Under ₹500</option>
                    <option value="1000">Under ₹1,000</option>
                    <option value="2500">Under ₹2,500</option>
                  </select>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500 dark:text-[#A6B5AD]">Sort:</span>
                    <select
                      value={sort}
                      onChange={(e) => setSort(e.target.value as any)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#22322D] bg-white dark:bg-[#141F1C] text-xs font-medium focus:outline-none focus:border-[#1D4ED8]"
                    >
                      <option value="recommended">Recommended</option>
                      <option value="nearest">Nearest First</option>
                      <option value="price_low">Lowest Service Price</option>
                      <option value="rating_high">Highest Rated</option>
                    </select>
                  </div>

                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#22322D] overflow-hidden bg-white dark:bg-[#141F1C]">
                    <button
                      type="button"
                      onClick={() => setViewMode("list")}
                      className={`px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                        viewMode === "list" ? "bg-[#1D4ED8] text-white" : "text-slate-600"
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      <span>List</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("map")}
                      className={`px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                        viewMode === "map" ? "bg-[#1D4ED8] text-white" : "text-slate-600"
                      }`}
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                      <span>Map</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Results */}
              {loading ? (
                <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-slate-600">
                  <Loader2 className="w-6 h-6 animate-spin text-[#1D4ED8]" />
                  <span>Finding verified businesses and live appointment slots in your area...</span>
                </div>
              ) : stores.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] p-10 text-center space-y-4">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                    No store available in your area
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-[#A6B5AD] max-w-lg mx-auto">
                    {location.source !== "none"
                      ? `No registered VISROSLOT businesses matching your search are currently available in ${location.label}.`
                      : "No registered VISROSLOT businesses matching your search are currently available."}
                    {availableCities.length > 0
                      ? ` Registered VISROSLOT cities: ${availableCities.join(", ")}.`
                      : " Try changing your area or suggest a store below."}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setCategory("all");
                        setSearchInput("");
                        setActiveQuery("");
                        setMaxPrice("");
                        setRadiusKm(null);
                        setVerifiedOnly(false);
                        setAvailableOnly(false);
                        setLocation({ label: "All Locations", lat: null, lng: null, source: "none" });
                      }}
                      className="px-4 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer"
                    >
                      Change Area or Reset Filters
                    </button>
                    <button
                      type="button"
                      onClick={() => setSuggestOpen(true)}
                      className="px-4 py-2.5 rounded-xl border border-[#1D4ED8]/30 bg-blue-50 text-[#1D4ED8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Suggest a Store</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-[#A6B5AD]">
                    <span>
                      Showing <strong className="text-slate-900 dark:text-white">{stores.length}</strong> of{" "}
                      <strong className="text-slate-900 dark:text-white">{totalMatching}</strong> matching store
                      {totalMatching === 1 ? "" : "s"}
                    </span>
                  </div>

                  {viewMode === "map" && (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                      <div className="lg:col-span-2 rounded-2xl overflow-hidden border border-slate-200 dark:border-[#22322D] bg-white dark:bg-[#141F1C] min-h-[380px] flex flex-col">
                        {mapTarget && mapTarget.latitude !== null && mapTarget.longitude !== null ? (
                          <>
                            <div className="px-4 py-3 border-b border-slate-100 dark:border-[#22322D] flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold truncate">
                                {mapTarget.name} — {mapTarget.address}
                              </span>
                              <a
                                href={mapTarget.directionsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#1D4ED8] font-semibold shrink-0 hover:underline"
                              >
                                <span>Open in Google Maps</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                            <iframe
                              title={`Map preview for ${mapTarget.name}`}
                              className="w-full flex-1 min-h-[340px] border-0"
                              loading="lazy"
                              src={`https://www.openstreetmap.org/export/embed.html?bbox=${
                                mapTarget.longitude - 0.025
                              }%2C${mapTarget.latitude - 0.02}%2C${
                                mapTarget.longitude + 0.025
                              }%2C${mapTarget.latitude + 0.02}&layer=mapnik&marker=${
                                mapTarget.latitude
                              }%2C${mapTarget.longitude}`}
                            />
                          </>
                        ) : (
                          <div className="p-8 text-center text-xs text-slate-500 my-auto">
                            None of the current results have map coordinates published. Switch to List view to see addresses and directions links.
                          </div>
                        )}
                      </div>

                      <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                        {stores.map((s) => (
                          <div
                            key={s.id}
                            onClick={() => {
                              if (s.latitude !== null && s.longitude !== null) {
                                setFocusedMapStore(s);
                              }
                            }}
                            className={`p-3.5 rounded-xl border cursor-pointer transition-colors ${
                              mapTarget?.id === s.id
                                ? "border-[#1D4ED8] bg-blue-50/60 dark:bg-blue-950/30"
                                : "border-slate-200 dark:border-[#22322D] bg-white dark:bg-[#141F1C]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-sm truncate">{s.name}</span>
                              <span className="font-mono text-xs font-bold text-[#1D4ED8] dark:text-blue-300">
                                {s.currencySymbol}
                                {s.matchedService.price}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-[#A6B5AD] truncate mt-0.5">
                              {s.matchedService.name} • {s.address}
                            </p>
                            <div className="flex items-center gap-3 mt-2 text-[11px] font-semibold">
                              <Link href={`/book/${s.slug}`} className="text-[#1D4ED8] hover:underline">
                                Book Appointment
                              </Link>
                              <a
                                href={s.directionsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-slate-500 hover:underline"
                              >
                                Directions
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Store Cards Grid (up to 4 initially + View More pagination) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-5">
                    {stores.map((store) => (
                      <StoreRecommendationCard key={store.id} store={store} />
                    ))}
                  </div>

                  {hasMore && (
                    <div className="pt-4 flex justify-center">
                      <button
                        type="button"
                        onClick={handleLoadMore}
                        disabled={loadingMore}
                        className="px-6 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
                      >
                        {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{loadingMore ? "Loading more stores..." : "View More Stores"}</span>
                      </button>
                    </div>
                  )}

                  {/* Service Price Comparison Section (shown ONLY when >=2 real businesses share comparable services) */}
                  {comparisons.length > 0 && (
                    <section className="pt-6 space-y-4">
                      <div>
                        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                          Store Comparison
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-[#A6B5AD]">
                          Compare real prices, distance, verification status and ratings across businesses offering the same service.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {comparisons.map((grp) => (
                          <div
                            key={grp.serviceKey}
                            className="rounded-2xl bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] p-5 space-y-3"
                          >
                            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                              {grp.serviceLabel}
                            </h3>
                            <div className="divide-y divide-slate-100 dark:divide-[#22322D]">
                              {grp.entries.map((entry) => (
                                <div
                                  key={entry.businessId}
                                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <Link
                                        href={`/discover/store/${entry.slug}`}
                                        className="font-semibold text-slate-900 dark:text-white hover:text-[#1D4ED8] truncate"
                                      >
                                        {entry.businessName}
                                      </Link>
                                      {entry.verified && (
                                        <BadgeCheck className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-[#A6B5AD] flex items-center gap-2 mt-0.5">
                                      <span>{entry.serviceName}</span>
                                      {entry.distanceKm !== null && (
                                        <span>• {entry.distanceKm.toFixed(1)} km</span>
                                      )}
                                      {entry.averageRating !== null && entry.totalReviews > 0 && (
                                        <span className="inline-flex items-center gap-0.5">
                                          • <Star className="w-3 h-3 fill-amber-400 text-amber-400" />{" "}
                                          {entry.averageRating.toFixed(1)} ({entry.totalReviews})
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-3 shrink-0">
                                    <span className="font-display text-sm font-bold text-[#1D4ED8] dark:text-blue-300 tabular-nums">
                                      {entry.currencySymbol}
                                      {entry.price.toLocaleString("en-IN")}
                                    </span>
                                    <Link
                                      href={`/book/${entry.slug}`}
                                      className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-[11px] font-semibold"
                                    >
                                      Book Now
                                    </Link>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}

              {/* Suggest a Store CTA */}
              <section className="rounded-2xl bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                    Can&apos;t Find Your Favourite Store?
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-[#A6B5AD]">
                    Suggest a local business and our team will review and invite them onto VISROSLOT.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSuggestOpen(true)}
                  className="px-5 py-2.5 rounded-xl border border-[#1D4ED8]/30 bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-100 text-[#1D4ED8] dark:text-blue-300 text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Suggest a Store</span>
                </button>
              </section>
            </>
          )}
        </div>
      </main>

      <SuggestStoreModal
        open={suggestOpen}
        defaultArea={location.area || location.city || ""}
        onClose={() => setSuggestOpen(false)}
      />

      <Footer />
    </div>
  );
}

export function DiscoverMarketplaceClient({
  initialCategory = "all",
}: DiscoverMarketplaceClientProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] flex items-center justify-center text-sm text-slate-600">
          <Loader2 className="w-6 h-6 animate-spin text-[#1D4ED8]" />
        </div>
      }
    >
      <DiscoverMarketplaceInner initialCategory={initialCategory} />
    </Suspense>
  );
}
