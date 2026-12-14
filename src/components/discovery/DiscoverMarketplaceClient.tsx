"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  List,
  Loader2,
  Lock,
  Map as MapIcon,
  Search,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { getFirebaseClient } from "@/lib/firebase/client";
import { authFetch, syncServerSessionCookie } from "@/lib/auth/clientAuthFetch";
import { DISCOVERY_CATEGORIES, getCategoryLabel, normalizeCategorySlug } from "@/lib/discovery/geo";
import { INDIA_STATES_AND_CITIES } from "@/lib/location/indiaStatesCities";
import {
  DiscoveryPriceComparisonGroup,
  DiscoveryStoreCardItem,
} from "@/types/database";
import { LocationPickerBar, SelectedCustomerLocation } from "./LocationPickerBar";
import { StoreRecommendationCard } from "./StoreRecommendationCard";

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

  const [authStatus, setAuthStatus] = useState<"checking" | "authenticated" | "unauthenticated">(
    "checking"
  );

  const [category, setCategory] = useState<string>(initialCategory || "all");
  const [searchInput, setSearchInput] = useState(initialServiceParam);
  const [activeQuery, setActiveQuery] = useState(initialServiceParam);
  const initializedFromParamsRef = useRef(false);

  const [location, setLocation] = useState<SelectedCustomerLocation>({
    label: "",
    lat: null,
    lng: null,
    source: "none",
  });
  const [radiusKm, setRadiusKm] = useState<number | null>(null);
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [sort, setSort] = useState<"recommended" | "nearest" | "price_low" | "rating_high">("nearest");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");

  const [stores, setStores] = useState<DiscoveryStoreCardItem[]>([]);
  const [comparisons, setComparisons] = useState<DiscoveryPriceComparisonGroup[]>([]);
  const [availableServices, setAvailableServices] = useState<string[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [geoDetecting, setGeoDetecting] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const lastFetchedAtRef = useRef<number>(0);
  const [areaAlertSubscribed, setAreaAlertSubscribed] = useState(false);
  const [areaAlertSaving, setAreaAlertSaving] = useState(false);
  const [areaAlertMsg, setAreaAlertMsg] = useState<string | null>(null);
  const [newAreaStores, setNewAreaStores] = useState<
    Array<{ id: string; name: string; slug: string; category: string; city: string; postalCode: string | null }>
  >([]);
  const [focusedMapStore, setFocusedMapStore] = useState<DiscoveryStoreCardItem | null>(null);

  // Preserve service / category context seamlessly from original booking link
  useEffect(() => {
    if (initializedFromParamsRef.current) return;
    initializedFromParamsRef.current = true;
    if (initialServiceParam) {
      setSearchInput(initialServiceParam);
      setActiveQuery(initialServiceParam);
    }
    if (initialCategory === "all" && paramCategory) {
      const normalized = normalizeCategorySlug(paramCategory);
      if (normalized && normalized !== "all") {
        setCategory(normalized);
      } else {
        const matchedCat = DISCOVERY_CATEGORIES.find(
          (c) =>
            c.slug === paramCategory.toLowerCase() ||
            c.label.toLowerCase().includes(paramCategory.toLowerCase())
        );
        if (matchedCat) setCategory(matchedCat.slug);
      }
    }
  }, [initialServiceParam, initialCategory, paramCategory]);

  // Verify customer authentication before searching stores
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
      } else if (initialServiceParam) {
        sp.set("service", initialServiceParam);
      }
      if (location.postalCode) sp.set("postalCode", location.postalCode);
      if (location.area) sp.set("area", location.area);
      if (location.city) sp.set("city", location.city);
      if (location.district) sp.set("district", location.district);
      if (location.state) sp.set("state", location.state);
      if (location.lat !== null && location.lng !== null) {
        sp.set("lat", String(location.lat));
        sp.set("lng", String(location.lng));
      }
      if (location.lat !== null && location.lng !== null && radiusKm !== null && radiusKm > 0) {
        sp.set("radiusKm", String(radiusKm));
      } else if (location.lat !== null && location.lng !== null && radiusKm === null) {
        sp.set("autoExpand", "1");
      }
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
      location.lat,
      location.lng,
      location.postalCode,
      location.area,
      location.city,
      location.district,
      location.state,
      radiusKm,
      sort,
      verifiedOnly,
      availableOnly,
      maxPrice,
    ]
  );

  // Automatically fetch & display nearby stores immediately when customer location is set
  useEffect(() => {
    if (authStatus !== "authenticated") return;
    if (location.source === "none" || (location.source === "gps" && (location.lat === null || location.lng === null))) {
      setStores([]);
      setComparisons([]);
      setTotalMatching(0);
      setHasMore(false);
      setLoading(false);
      return;
    }

    let active = true;
    const fetchStart = performance.now();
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
        const storesMs = Math.round(performance.now() - fetchStart);
        const totalFromClickMs =
          typeof location.clickStartedAtMs === "number"
            ? Math.round(performance.now() - location.clickStartedAtMs)
            : null;
        console.info("[VISROSLOT Geo Perf] Nearby stores visible", {
          storesMs,
          coordsElapsedMs: location.coordsElapsedMs ?? null,
          totalFromClickMs,
          matchingCount: list.length,
        });
        setStores(list);
        setComparisons(Array.isArray(data?.comparisons) ? data.comparisons : []);
        if (Array.isArray(data?.availableServices)) setAvailableServices(data.availableServices);
        setTotalMatching(Number(data?.totalMatching || 0));
        setHasMore(Boolean(data?.hasMore));
        lastFetchedAtRef.current = Date.now();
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
  }, [
    authStatus,
    location.source,
    location.lat,
    location.lng,
    location.coordsElapsedMs,
    location.clickStartedAtMs,
    refreshNonce,
    buildQueryParams,
  ]);

  // Automatically re-check live registered stores when returning to the tab (> 25s stale)
  useEffect(() => {
    if (authStatus !== "authenticated" || location.source !== "gps") return;
    const onResume = () => {
      if (document.visibilityState === "visible" && Date.now() - lastFetchedAtRef.current > 25000) {
        setRefreshNonce((n) => n + 1);
      }
    };
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [authStatus, location.source]);

  // Check customer's saved area alert & any newly registered stores in their area
  useEffect(() => {
    if (authStatus !== "authenticated") return;
    let active = true;
    authFetch("/api/discover/area-alerts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d) return;
        setAreaAlertSubscribed(Boolean(d.subscribed));
        if (Array.isArray(d.newStoresMatched)) {
          setNewAreaStores(d.newStoresMatched);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authStatus, refreshNonce]);

  const handleToggleAreaAlert = async () => {
    if (areaAlertSaving || authStatus !== "authenticated") return;
    setAreaAlertSaving(true);
    setAreaAlertMsg(null);
    try {
      if (areaAlertSubscribed) {
        const res = await authFetch("/api/discover/area-alerts", { method: "DELETE" });
        if (res.ok) {
          setAreaAlertSubscribed(false);
          setNewAreaStores([]);
          setAreaAlertMsg("New-store area alert turned off.");
        }
      } else {
        const res = await authFetch("/api/discover/area-alerts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            postalCode: searchedPinCode || location.postalCode || "",
            area: searchedPinCode ? "" : location.area || "",
            city: searchedPinCode ? "" : location.city || "",
            state: searchedPinCode ? "" : location.state || "",
            category,
            service: activeQuery.trim() || initialServiceParam || "",
          }),
        });
        if (res.ok) {
          const watchTargetLabel = searchedPinCode
            ? `PIN ${searchedPinCode}`
            : location.postalCode
            ? `PIN ${location.postalCode}`
            : location.city || location.area || "your area";
          setAreaAlertSubscribed(true);
          setAreaAlertMsg(
            `Subscribed! You'll see full store details automatically as soon as businesses register near ${watchTargetLabel}.`
          );
        }
      }
    } catch {
      setAreaAlertMsg("Could not update area alert right now. Please try again.");
    } finally {
      setAreaAlertSaving(false);
    }
  };

  const handleLoadMore = async () => {
    if (
      loadingMore ||
      !hasMore ||
      authStatus !== "authenticated" ||
      location.source === "none"
    ) {
      return;
    }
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

  const activeQueryTrimmed = activeQuery.trim();
  const activePinMatch = activeQueryTrimmed.match(/\b(\d{6})\b/);
  const searchedPinCode = activePinMatch
    ? activePinMatch[1]
    : location.source === "area_search" && location.postalCode && /^\d{6}$/.test(location.postalCode)
      ? location.postalCode
      : null;

  const searchedAreaLabel = (() => {
    if (searchedPinCode || !activeQueryTrimmed) return null;
    const lowerQ = activeQueryTrimmed.toLowerCase();
    const matchesKnownPlace = Object.entries(INDIA_STATES_AND_CITIES).some(
      ([st, cities]) =>
        lowerQ.includes(st.toLowerCase()) || cities.some((c) => lowerQ.includes(c.toLowerCase()))
    );
    const hasOutOfStateStore =
      Boolean(location.state) &&
      stores.some(
        (s) => s.state && s.state.toLowerCase() !== String(location.state || "").toLowerCase()
      );
    return matchesKnownPlace || hasOutOfStateStore ? activeQueryTrimmed : null;
  })();

  const manualLocationSummary =
    location.area && location.city
      ? `${location.area}, ${location.city}`
      : location.city && location.state
      ? `${location.city}, ${location.state}`
      : location.label;

  const targetDisplayPinOrArea = searchedPinCode
    ? `PIN ${searchedPinCode}`
    : location.postalCode
    ? `PIN ${location.postalCode}`
    : location.city || "your area";

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] flex flex-col">
      <Navbar />

      <main className="flex-1 pt-24 pb-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          {authStatus === "checking" ? (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-sm text-[#66736A] dark:text-[#A6B5AD]">
              <Loader2 className="w-6 h-6 animate-spin text-[#046A38]" />
              <span>Verifying your session...</span>
            </div>
          ) : authStatus === "unauthenticated" ? (
            <section
              aria-label="Sign in required for store discovery"
              className="max-w-xl mx-auto my-10 p-8 sm:p-10 rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] shadow-sm text-center space-y-5"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center mx-auto border border-[#C6E6D2] dark:border-[#046A38]/40">
                <Lock className="w-5 h-5" />
              </div>

              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold text-[#202923] dark:text-white">
                  Sign in to discover more businesses offering this service near you.
                </h1>
                <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
                  Allow location access after signing in to automatically see registered VISROSLOT stores near you.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                <Link
                  href={loginRedirectHref}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-sm font-semibold transition-colors"
                >
                  Sign In / Create Account
                </Link>
                {fromSlug && (
                  <Link
                    href={`/book/${fromSlug}`}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl border border-[#D8DED8] dark:border-[#22322D] text-[#202923] dark:text-[#D5DDD7] hover:border-[#046A38] text-sm font-medium inline-flex items-center justify-center gap-1.5"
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
                <div className="px-4 py-3 rounded-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#C6E6D2] dark:border-[#046A38]/40 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="text-[#202923] dark:text-[#D5DDD7]">
                    Showing registered VISROSLOT alternatives
                    {initialServiceParam ? (
                      <>
                        {" "}for <strong className="text-[#046A38] dark:text-[#9EF6B6]">{initialServiceParam}</strong>
                      </>
                    ) : null}
                    {" "}— original store excluded.
                  </div>
                  <Link
                    href={`/book/${fromSlug}`}
                    className="inline-flex items-center gap-1.5 text-[#046A38] dark:text-[#9EF6B6] font-semibold hover:underline"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Return to original store</span>
                  </Link>
                </div>
              )}

              {/* Nearby Registered Stores Header & Service Search */}
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-mono uppercase tracking-wider text-[#046A38] dark:text-[#9EF6B6] font-semibold">
                    VISROSLOT Customer Directory
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#202923] dark:text-[#F2F4F2]">
                    {category === "all"
                      ? "Nearby Registered Stores"
                      : `${getCategoryLabel(category)} Near You`}
                  </h1>
                  <p className="text-xs sm:text-sm text-[#66736A] dark:text-[#A6B5AD]">
                    {searchedPinCode
                      ? `Showing registered VISROSLOT stores for PIN code ${searchedPinCode}.`
                      : searchedAreaLabel
                      ? `Showing registered VISROSLOT stores matching "${searchedAreaLabel}".`
                      : location.source === "area_search"
                      ? `Showing registered VISROSLOT stores in ${manualLocationSummary}.`
                      : "Shows only registered VISROSLOT businesses automatically matched to your live GPS location."}
                  </p>
                </div>

                {/* Service Search — available strictly in live location mode */}
                {location.source === "gps" && (
                  <form onSubmit={handleSearchSubmit} className="w-full md:w-[420px] flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-4 h-4 text-[#66736A] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Search service, or All-India area / PIN code..."
                        className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] focus:outline-none focus:border-[#046A38]"
                      />
                    </div>
                    {availableServices.length > 0 && (
                      <select
                        aria-label="Which service"
                        value={
                          availableServices.find(
                            (s) => s.toLowerCase() === activeQuery.trim().toLowerCase()
                          ) || ""
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setSearchInput(val);
                          setActiveQuery(val);
                        }}
                        className="px-3 py-2.5 rounded-xl border border-[#D8DED8] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C] text-xs font-medium focus:outline-none focus:border-[#046A38]"
                      >
                        <option value="">All Services</option>
                        {availableServices.map((svcName) => (
                          <option key={svcName} value={svcName}>
                            {svcName}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="submit"
                      className="px-4 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      Search
                    </button>
                  </form>
                )}
              </div>

              {/* Integrated Inline Location Bar (GPS primary + Area/PIN fallback) */}
              <LocationPickerBar
                location={location}
                radiusKm={radiusKm}
                fromSlug={fromSlug || undefined}
                searchedPinCode={searchedPinCode}
                searchedAreaLabel={searchedAreaLabel}
                onClearSearch={() => {
                  setSearchInput("");
                  setActiveQuery("");
                }}
                onLocationChange={setLocation}
                onRadiusChange={setRadiusKm}
                onDetectingChange={setGeoDetecting}
              />

              {/* Show matching stores for GPS or selected Area/PIN */}
              {location.source === "none" ? (
                geoDetecting ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-[#66736A] dark:text-[#A6B5AD]">
                    <Loader2 className="w-6 h-6 animate-spin text-[#046A38]" />
                    <span>Finding your current location...</span>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-8 text-center space-y-2">
                    <p className="text-sm font-semibold text-[#202923] dark:text-[#F2F4F2]">
                      Nearby stores appear automatically once you enable location or select an area above.
                    </p>
                    <p className="text-xs text-[#66736A] dark:text-[#A6B5AD]">
                      VISROSLOT never displays unverified distances or guessed locations.
                    </p>
                  </div>
                )
              ) : (
                <>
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
                              ? "bg-[#046A38] text-white border-[#046A38]"
                              : "bg-[#FFFFFF] dark:bg-[#141F1C] text-[#202923] dark:text-[#D5DDD7] border-[#D8DED8] dark:border-[#22322D] hover:border-[#046A38]"
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Sorting, Price & Eligibility Filters, View Toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 border-y border-[#E8EDE9] dark:border-[#22322D]">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-[#66736A] dark:text-[#A6B5AD] mr-1">
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Filters:</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => setVerifiedOnly((v) => !v)}
                        className={`px-3 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          verifiedOnly
                            ? "bg-[#DDF3E5] dark:bg-[#046A38]/30 border-[#046A38] text-[#046A38] dark:text-[#9EF6B6]"
                            : "bg-[#FFFFFF] dark:bg-[#141F1C] border-[#D8DED8] dark:border-[#22322D]"
                        }`}
                      >
                        <BadgeCheck className="w-3.5 h-3.5" />
                        <span>Verified Only</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAvailableOnly((v) => !v)}
                        className={`px-3 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          availableOnly
                            ? "bg-[#DDF3E5] dark:bg-[#046A38]/30 border-[#046A38] text-[#046A38] dark:text-[#9EF6B6]"
                            : "bg-[#FFFFFF] dark:bg-[#141F1C] border-[#D8DED8] dark:border-[#22322D]"
                        }`}
                      >
                        <CalendarDays className="w-3.5 h-3.5" />
                        <span>Available Slots</span>
                      </button>

                      <select
                        value={maxPrice}
                        onChange={(e) => setMaxPrice(e.target.value)}
                        aria-label="Maximum service price"
                        className="px-3 py-1.5 rounded-lg border border-[#D8DED8] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C] text-xs font-medium focus:outline-none focus:border-[#046A38]"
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
                        <span className="text-[#66736A] dark:text-[#A6B5AD]">Sort:</span>
                        <select
                          value={sort}
                          onChange={(e) => setSort(e.target.value as any)}
                          className="px-3 py-1.5 rounded-lg border border-[#D8DED8] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C] text-xs font-medium focus:outline-none focus:border-[#046A38]"
                        >
                          <option value="nearest">Nearest First</option>
                          <option value="recommended">Recommended</option>
                          <option value="price_low">Lowest Price</option>
                          <option value="rating_high">Highest Rated</option>
                        </select>
                      </div>

                      <div className="inline-flex rounded-lg border border-[#D8DED8] dark:border-[#22322D] overflow-hidden bg-[#FFFFFF] dark:bg-[#141F1C]">
                        <button
                          type="button"
                          onClick={() => setViewMode("list")}
                          className={`px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                            viewMode === "list" ? "bg-[#046A38] text-white" : "text-[#66736A]"
                          }`}
                        >
                          <List className="w-3.5 h-3.5" />
                          <span>List</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode("map")}
                          className={`px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                            viewMode === "map" ? "bg-[#046A38] text-white" : "text-[#66736A]"
                          }`}
                        >
                          <MapIcon className="w-3.5 h-3.5" />
                          <span>Map</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Newly registered stores notification banner (when subscribed to area updates) */}
                  {newAreaStores.length > 0 && (
                    <div className="p-4 rounded-2xl bg-[#DDF3E5]/60 dark:bg-[#046A38]/20 border border-[#C6E6D2] dark:border-[#046A38]/40 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6]">
                        <Bell className="w-4 h-4 shrink-0" />
                        <span>New VISROSLOT store{newAreaStores.length === 1 ? "" : "s"} registered in your area:</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {newAreaStores.map((ns) => (
                          <Link
                            key={ns.id}
                            href={`/book/${ns.slug}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] text-xs font-semibold text-[#202923] dark:text-white hover:border-[#046A38]"
                          >
                            <span>{ns.name}</span>
                            <span className="text-[#66736A] font-normal">
                              ({ns.category}{ns.postalCode ? ` · ${ns.postalCode}` : ""})
                            </span>
                            <ExternalLink className="w-3 h-3 text-[#046A38]" />
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Results */}
                  {loading ? (
                    <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-[#66736A]">
                      <Loader2 className="w-6 h-6 animate-spin text-[#046A38]" />
                      <span>
                        {searchedPinCode
                          ? `Loading stores for PIN code ${searchedPinCode}...`
                          : searchedAreaLabel
                          ? `Loading stores for "${searchedAreaLabel}"...`
                          : activeQueryTrimmed
                          ? `Searching VISROSLOT stores for "${activeQueryTrimmed}"...`
                          : location.source === "area_search"
                          ? `Loading stores in ${manualLocationSummary}...`
                          : `Finding verified nearby stores near ${location.label}...`}
                      </span>
                    </div>
                  ) : stores.length === 0 ? (
                    <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-10 text-center space-y-4">
                      <h2 className="font-display text-lg sm:text-xl font-bold text-[#202923] dark:text-white">
                        {searchedPinCode
                          ? `No matching businesses found for PIN code ${searchedPinCode}.`
                          : "No matching businesses found near your selected location."}
                      </h2>
                      <p className="text-xs sm:text-sm text-[#66736A] dark:text-[#A6B5AD] max-w-lg mx-auto">
                        {searchedPinCode
                          ? `No registered VISROSLOT businesses matching PIN code ${searchedPinCode} were found. Any future stores registered in this PIN code will appear here automatically.`
                          : `No registered VISROSLOT businesses matching your search were found${
                              radiusKm && radiusKm > 0 ? ` within ${radiusKm} km` : " nearby"
                            }. Any future stores registered in your area will appear here automatically.`}
                      </p>
                      <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={handleToggleAreaAlert}
                          disabled={areaAlertSaving || (!searchedPinCode && (location.addressLoading || (!location.postalCode && !location.city && !location.area)))}
                          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 ${
                            areaAlertSubscribed
                              ? "bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] border-[#C6E6D2] dark:border-[#046A38]/40"
                              : "bg-[#FFFFFF] dark:bg-[#141F1C] text-[#046A38] dark:text-[#9EF6B6] border-[#046A38] hover:bg-[#F8FAF8]"
                          }`}
                        >
                          {areaAlertSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : areaAlertSubscribed ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Bell className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {areaAlertSubscribed
                              ? `Watching ${targetDisplayPinOrArea} for new stores`
                              : `Notify Me When Stores Join ${searchedPinCode ? `PIN ${searchedPinCode}` : location.postalCode ? `PIN ${location.postalCode}` : location.city || "Near Me"}`}
                          </span>
                        </button>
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
                          }}
                          className="px-4 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold cursor-pointer"
                        >
                          Reset Filters
                        </button>
                      </div>
                      {areaAlertMsg && (
                        <p className="text-xs text-[#046A38] dark:text-[#9EF6B6] font-medium pt-1">
                          {areaAlertMsg}
                        </p>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs text-[#66736A] dark:text-[#A6B5AD]">
                        <span>
                          Showing <strong className="text-[#202923] dark:text-white">{stores.length}</strong> of{" "}
                          <strong className="text-[#202923] dark:text-white">{totalMatching}</strong> registered VISROSLOT store
                          {totalMatching === 1 ? "" : "s"}{" "}
                          {searchedPinCode
                            ? `for PIN code ${searchedPinCode}`
                            : searchedAreaLabel
                            ? `for "${searchedAreaLabel}"`
                            : location.source === "area_search"
                            ? `in ${manualLocationSummary}`
                            : `near ${location.label}`}
                        </span>
                      </div>

                      {viewMode === "map" && (
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                          <div className="lg:col-span-2 rounded-2xl overflow-hidden border border-[#D8DED8] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C] min-h-[380px] flex flex-col">
                            {mapTarget && mapTarget.latitude !== null && mapTarget.longitude !== null ? (
                              <>
                                <div className="px-4 py-3 border-b border-[#E8EDE9] dark:border-[#22322D] flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold truncate">
                                    {mapTarget.name} — {mapTarget.address}
                                  </span>
                                  <a
                                    href={mapTarget.directionsUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[#046A38] font-semibold shrink-0 hover:underline"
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
                              <div className="p-8 text-center text-xs text-[#66736A] my-auto">
                                Map preview is shown when stores have coordinates. Use Directions links in List view anytime.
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
                                    ? "border-[#046A38] bg-[#DDF3E5]/40 dark:bg-[#046A38]/20"
                                    : "border-[#D8DED8] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C]"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-sm truncate">{s.name}</span>
                                  {s.services.length > 0 && s.matchedService.price >= 0 ? (
                                    <span className="font-mono text-xs font-bold text-[#046A38] dark:text-[#9EF6B6]">
                                      {s.currencySymbol}
                                      {s.matchedService.price}
                                    </span>
                                  ) : (
                                    <span className="font-mono text-[10px] text-[#66736A]">New</span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#66736A] dark:text-[#A6B5AD] truncate mt-0.5">
                                  {s.matchedService.name} • {s.address}
                                </p>
                                <div className="flex items-center gap-3 mt-2 text-[11px] font-semibold">
                                  <Link href={`/book/${s.slug}`} className="text-[#046A38] hover:underline">
                                    Book Now
                                  </Link>
                                  <a
                                    href={s.directionsUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#66736A] hover:underline"
                                  >
                                    Directions
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Store Cards Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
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
                            className="px-6 py-3 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
                          >
                            {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
                            <span>{loadingMore ? "Loading more stores..." : "View More Stores"}</span>
                          </button>
                        </div>
                      )}

                      {/* Store Price Comparison Section */}
                      {comparisons.length > 0 && (
                        <section className="pt-6 space-y-4">
                          <div>
                            <h2 className="font-display text-xl font-bold text-[#202923] dark:text-white">
                              Store Comparison
                            </h2>
                            <p className="text-xs sm:text-sm text-[#66736A] dark:text-[#A6B5AD]">
                              Compare real prices, distance, verification status and ratings across VISROSLOT businesses offering the same service.
                            </p>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {comparisons.map((grp) => (
                              <div
                                key={grp.serviceKey}
                                className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-5 space-y-3"
                              >
                                <h3 className="font-display font-bold text-base text-[#202923] dark:text-white">
                                  {grp.serviceLabel}
                                </h3>
                                <div className="divide-y divide-[#E8EDE9] dark:divide-[#22322D]">
                                  {grp.entries.map((entry) => (
                                    <div
                                      key={entry.businessId}
                                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <Link
                                            href={`/discover/store/${entry.slug}`}
                                            className="font-semibold text-[#202923] dark:text-white hover:text-[#046A38] truncate"
                                          >
                                            {entry.businessName}
                                          </Link>
                                          {entry.verified && (
                                            <BadgeCheck className="w-3.5 h-3.5 text-[#046A38] shrink-0" />
                                          )}
                                        </div>
                                        <div className="text-[11px] text-[#66736A] dark:text-[#A6B5AD] flex items-center gap-2 mt-0.5">
                                          <span>{entry.serviceName}</span>
                                          {entry.distanceKm !== null && (
                                            <span>• {entry.distanceKm.toFixed(1)} km</span>
                                          )}
                                          {entry.averageRating !== null && entry.totalReviews > 0 && (
                                            <span className="inline-flex items-center gap-0.5">
                                              • <Star className="w-3 h-3 fill-[#046A38] text-[#046A38]" />{" "}
                                              {entry.averageRating.toFixed(1)} ({entry.totalReviews})
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-3 shrink-0">
                                        <span className="font-display text-sm font-bold text-[#046A38] dark:text-[#9EF6B6] tabular-nums">
                                          {entry.currencySymbol}
                                          {entry.price.toLocaleString("en-IN")}
                                        </span>
                                        <Link
                                          href={`/book/${entry.slug}`}
                                          className="px-3 py-1.5 rounded-lg bg-[#046A38] hover:bg-[#034D2B] text-white text-[11px] font-semibold"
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
                </>
              )}
            </>
          )}
        </div>
      </main>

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
        <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] flex items-center justify-center text-sm text-[#66736A]">
          <Loader2 className="w-6 h-6 animate-spin text-[#046A38]" />
        </div>
      }
    >
      <DiscoverMarketplaceInner initialCategory={initialCategory} />
    </Suspense>
  );
}
