"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Compass, Loader2, ShieldCheck } from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { authFetch, syncServerSessionCookie } from "@/lib/auth/clientAuthFetch";
import { DiscoveryStoreCardItem } from "@/types/database";
import { StoreRecommendationCard } from "./StoreRecommendationCard";

interface NearbyStoresSectionProps {
  businessId: string;
  businessSlug?: string;
  businessCategory?: string | null;
  businessCity?: string | null;
  selectedServiceName?: string | null;
  discoveryEnabled?: boolean;
  /** Keep false on public /book/[slug] pages so zero competitor data leaks before login. */
  inlineAuthenticatedList?: boolean;
  customerLat?: number | null;
  customerLng?: number | null;
}

export function NearbyStoresSection({
  businessId,
  businessSlug,
  businessCategory,
  businessCity,
  selectedServiceName,
  discoveryEnabled = true,
  inlineAuthenticatedList = false,
  customerLat,
  customerLng,
}: NearbyStoresSectionProps) {
  const router = useRouter();
  const [navigating, setNavigating] = useState(false);

  // Authenticated inline list state (only active when inlineAuthenticatedList === true)
  const [stores, setStores] = useState<DiscoveryStoreCardItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(inlineAuthenticatedList);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (!inlineAuthenticatedList || !businessId) return;
    let active = true;
    setLoading(true);
    setPage(1);

    const params = new URLSearchParams({
      businessId,
      limit: "4",
      page: "1",
    });
    if (businessSlug) params.set("slug", businessSlug);
    if (selectedServiceName) params.set("serviceName", selectedServiceName);
    if (
      customerLat !== undefined &&
      customerLat !== null &&
      customerLng !== undefined &&
      customerLng !== null
    ) {
      params.set("lat", String(customerLat));
      params.set("lng", String(customerLng));
    }

    authFetch(`/api/book/nearby?${params.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { stores: [], hasMore: false }))
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data?.stores) ? data.stores : [];
        setStores(list);
        setHasMore(Boolean(data?.hasMore));
      })
      .catch(() => {
        if (active) {
          setStores([]);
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
    inlineAuthenticatedList,
    businessId,
    businessSlug,
    selectedServiceName,
    customerLat,
    customerLng,
  ]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        businessId,
        limit: "4",
        page: String(nextPage),
      });
      if (businessSlug) params.set("slug", businessSlug);
      if (selectedServiceName) params.set("serviceName", selectedServiceName);
      if (
        customerLat !== undefined &&
        customerLat !== null &&
        customerLng !== undefined &&
        customerLng !== null
      ) {
        params.set("lat", String(customerLat));
        params.set("lng", String(customerLng));
      }

      const res = await authFetch(`/api/book/nearby?${params.toString()}`, { cache: "no-store" });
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

  if (!discoveryEnabled) {
    return null;
  }

  // Public booking page privacy mode: strictly zero alternative store info fetched or shown before login
  if (!inlineAuthenticatedList) {
    const handleExploreClick = async () => {
      if (navigating) return;
      setNavigating(true);

      const discoverParams = new URLSearchParams();
      if (businessSlug) discoverParams.set("fromSlug", businessSlug);
      if (businessId) discoverParams.set("fromId", businessId);
      if (selectedServiceName) discoverParams.set("service", selectedServiceName);
      if (businessCategory) discoverParams.set("category", businessCategory);
      if (businessCity) discoverParams.set("fallbackArea", businessCity);

      const discoverTarget = `/discover?${discoverParams.toString()}`;

      try {
        const { auth, isConfigured } = getFirebaseClient();
        const currentUser = isConfigured && auth ? auth.currentUser : null;

        if (currentUser) {
          await syncServerSessionCookie(currentUser).catch(() => false);
          router.push(discoverTarget);
          return;
        }
      } catch {
        // Fallback cleanly to login redirect
      }

      router.push(
        `/login?type=customer&reason=discover&next=${encodeURIComponent(discoverTarget)}`
      );
    };

    return (
      <section
        aria-label="Looking for More Options?"
        data-testid="booking-explore-more-section"
        className="mt-6 p-6 sm:p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#046A38] dark:text-[#9EF6B6]">
              <Compass className="w-3.5 h-3.5" />
              <span>Customer Choice</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#202923] dark:text-white tracking-tight">
              Looking for More Options?
            </h2>
            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
              Explore other businesses offering similar services in your area. Compare prices, ratings and availability before making your choice.
            </p>
            <div className="flex items-center gap-1.5 text-xs text-[#66736A] dark:text-[#A6B5AD] pt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#046A38] dark:text-[#9EF6B6] shrink-0" />
              <span>Sign in to view verified businesses in your chosen area</span>
            </div>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleExploreClick}
              disabled={navigating}
              className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-sm font-semibold shadow-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {navigating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Compass className="w-4 h-4" />
              )}
              <span>Explore More Stores</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (loading || stores.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Explore More Nearby Stores"
      className="p-6 sm:p-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
    >
      <div className="space-y-1">
        <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
          Explore More Nearby Stores
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Looking for other options? Discover nearby businesses offering similar services.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {stores.map((store) => (
          <StoreRecommendationCard key={store.id} store={store} compact />
        ))}
      </div>

      {hasMore && (
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={loadingMore}
            className="px-5 py-2.5 rounded-xl border border-[#1D4ED8]/30 bg-blue-50/70 hover:bg-blue-100 text-[#1D4ED8] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
          >
            {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{loadingMore ? "Loading stores..." : "View More Stores"}</span>
          </button>
        </div>
      )}
    </section>
  );
}
