"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Star,
} from "lucide-react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { NearbyStoresSection } from "@/components/discovery/NearbyStoresSection";
import { getFirebaseClient } from "@/lib/firebase/client";
import { authFetch, syncServerSessionCookie } from "@/lib/auth/clientAuthFetch";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function DiscoverStoreDetailPage({
  params,
}: {
  params: { businessSlug: string };
}) {
  const { businessSlug } = params;
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    let active = true;
    const { auth, isConfigured } = getFirebaseClient();
    if (!isConfigured || !auth) {
      setNeedsAuth(true);
      setLoading(false);
      return;
    }

    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!active) return;
      if (!user) {
        setNeedsAuth(true);
        setLoading(false);
        return;
      }

      setNeedsAuth(false);
      setLoading(true);
      setErrorMsg(null);
      await syncServerSessionCookie(user).catch(() => false);

      try {
        const res = await authFetch(
          `/api/discover/store?slug=${encodeURIComponent(businessSlug)}`,
          { cache: "no-store" }
        );
        const json = await res.json().catch(() => null);
        if (res.status === 401) {
          if (active) setNeedsAuth(true);
          return;
        }
        if (!res.ok || !json?.store) {
          throw new Error(json?.message || "This store is unavailable for public discovery.");
        }
        if (active) setData(json);
      } catch (err: any) {
        if (active) setErrorMsg(err?.message || "Could not load store profile.");
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [businessSlug]);

  const store = data?.store;
  const services: any[] = data?.services || [];
  const hours: any[] = data?.hours || [];
  const reviews: any[] = data?.reviews || [];

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] flex flex-col">
      <Navbar />

      <main className="flex-1 pt-24 pb-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <Link
            href="/discover"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Discover Marketplace</span>
          </Link>

          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-[#66736A]">
              <Loader2 className="w-6 h-6 animate-spin text-[#046A38]" />
              <span>Loading store profile...</span>
            </div>
          ) : needsAuth ? (
            <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-10 text-center space-y-4">
              <h1 className="font-display text-xl font-bold text-[#202923] dark:text-white">
                Sign in to discover more businesses offering this service near you.
              </h1>
              <p className="text-sm text-[#66736A] dark:text-[#A6B5AD]">
                Customer sign-in is required to view alternative store details and compare businesses.
              </p>
              <Link
                href={`/login?type=customer&reason=discover&next=${encodeURIComponent(
                  `/discover/store/${businessSlug}`
                )}`}
                className="inline-flex px-5 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold"
              >
                Sign In / Create Account
              </Link>
            </div>
          ) : errorMsg || !store ? (
            <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-10 text-center space-y-3">
              <h1 className="font-display text-xl font-bold">Store Not Available</h1>
              <p className="text-sm text-[#66736A] dark:text-[#A6B5AD]">{errorMsg}</p>
              <Link
                href="/discover"
                className="inline-block px-5 py-2.5 rounded-xl bg-[#046A38] text-white text-xs font-semibold"
              >
                Explore Other Stores
              </Link>
            </div>
          ) : (
            <>
              {/* Store Hero Card */}
              <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-6 sm:p-8 shadow-xs space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5">
                  <div className="flex items-start gap-4">
                    {store.logoUrl || store.photos?.[0] ? (
                      <img
                        src={store.photos?.[0] || store.logoUrl}
                        alt={store.name}
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-[#E8EDE9] dark:border-[#22322D] shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#DDF3E5] text-[#046A38] font-display text-xl font-bold flex items-center justify-center shrink-0">
                        {store.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#202923] dark:text-white">
                          {store.name}
                        </h1>
                        {store.verified && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#DDF3E5] text-[#046A38] text-xs font-semibold">
                            <BadgeCheck className="w-3.5 h-3.5" />
                            <span>Verified Business</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono uppercase tracking-wider text-[#66736A]">
                        {store.category}
                      </p>
                      <div className="flex items-start gap-1.5 text-xs sm:text-sm text-[#66736A] dark:text-[#A6B5AD]">
                        <MapPin className="w-4 h-4 text-[#046A38] shrink-0 mt-0.5" />
                        <span>{store.address}</span>
                      </div>

                      {store.averageRating !== null && store.totalReviews > 0 && (
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold pt-1">
                          <Star className="w-4 h-4 fill-[#046A38] text-[#046A38]" />
                          <span>{store.averageRating.toFixed(1)}</span>
                          <span className="text-[#66736A] font-normal">
                            ({store.totalReviews} verified review{store.totalReviews === 1 ? "" : "s"})
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:items-end gap-2.5 shrink-0">
                    <Link
                      href={`/book/${store.slug}`}
                      className="px-6 py-3 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-sm font-semibold text-center transition-colors"
                    >
                      Book Appointment
                    </Link>
                    <a
                      href={store.directionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 rounded-xl border border-[#D8DED8] dark:border-[#22322D] text-xs font-semibold text-[#046A38] dark:text-[#9EF6B6] inline-flex items-center justify-center gap-1.5"
                    >
                      <span>Get Directions</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {store.description && (
                  <p className="text-sm text-[#4B5751] dark:text-[#A6B5AD] leading-relaxed">
                    {store.description}
                  </p>
                )}

                {store.nextAvailableSlot && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#DDF3E5]/70 text-[#046A38] text-xs font-semibold">
                    <CalendarDays className="w-4 h-4" />
                    <span>Next confirmed opening: {store.nextAvailableSlot.label}</span>
                  </div>
                )}
              </div>

              {/* Services Menu & Prices */}
              <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-6 space-y-4">
                <h2 className="font-display text-lg font-bold">Services &amp; Real Prices</h2>
                <div className="divide-y divide-[#E8EDE9] dark:divide-[#22322D]">
                  {services.map((svc) => (
                    <div
                      key={svc.id}
                      className="py-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="space-y-0.5">
                        <div className="font-semibold text-sm text-[#202923] dark:text-white">
                          {svc.name}
                        </div>
                        {svc.description && (
                          <p className="text-xs text-[#66736A] dark:text-[#A6B5AD]">
                            {svc.description}
                          </p>
                        )}
                        <div className="text-[11px] text-[#66736A] inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{svc.duration_minutes} mins</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-display font-bold text-base text-[#046A38] dark:text-[#9EF6B6] tabular-nums">
                          {store.currencySymbol}
                          {Number(svc.price).toLocaleString("en-IN")}
                        </span>
                        <Link
                          href={`/book/${store.slug}`}
                          className="px-3.5 py-1.5 rounded-lg bg-[#046A38] text-white text-xs font-semibold hover:bg-[#034D2B]"
                        >
                          Select
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Operating Hours (if configured) */}
              {hours.length > 0 && (
                <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-6 space-y-3">
                  <h2 className="font-display text-lg font-bold">Business Hours</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {hours.map((h: any) => (
                      <div
                        key={h.day_of_week}
                        className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#F8FAF8] dark:bg-[#0E1513]"
                      >
                        <span className="font-medium">
                          {DAY_NAMES[Number(h.day_of_week)] || `Day ${h.day_of_week}`}
                        </span>
                        <span className="font-mono text-[#66736A] dark:text-[#A6B5AD]">
                          {h.is_open === false
                            ? "Closed"
                            : `${String(h.open_time || "09:00").slice(0, 5)} – ${String(
                                h.close_time || "19:00"
                              ).slice(0, 5)}`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Genuine Reviews (only when real reviews exist) */}
              {reviews.length > 0 && (
                <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold">
                    Verified Customer Reviews ({store.totalReviews})
                  </h2>
                  <div className="space-y-3">
                    {reviews.map((rev: any) => (
                      <div
                        key={rev.id}
                        className="p-4 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm">{rev.customerName}</span>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#046A38]">
                            <Star className="w-3.5 h-3.5 fill-[#046A38]" />
                            {rev.rating}.0
                          </span>
                        </div>
                        <div className="text-[11px] text-[#66736A] font-mono">
                          {rev.serviceName}
                        </div>
                        {rev.feedback && (
                          <p className="text-xs text-[#202923] dark:text-[#D5DDD7] leading-relaxed">
                            {rev.feedback}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Nearby Stores (authenticated view; automatically hidden if 0 real matching stores exist) */}
              <NearbyStoresSection
                businessId={store.id}
                businessSlug={store.slug}
                selectedServiceName={services[0]?.name || null}
                inlineAuthenticatedList
              />
            </>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
