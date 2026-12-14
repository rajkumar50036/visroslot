"use client";

import React from "react";
import Link from "next/link";
import {
  BadgeCheck,
  CalendarDays,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Star,
} from "lucide-react";
import { DiscoveryStoreCardItem } from "@/types/database";

interface StoreRecommendationCardProps {
  store: DiscoveryStoreCardItem;
  compact?: boolean;
}

export function StoreRecommendationCard({
  store,
  compact = false,
}: StoreRecommendationCardProps) {
  const displayImage = store.photoUrl || store.logoUrl || null;
  const initials = store.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  return (
    <article className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#D8DED8] dark:border-[#22322D] p-5 shadow-xs hover:border-[#046A38] dark:hover:border-[#C6A15B] transition-colors flex flex-col justify-between gap-4">
      <div className="space-y-3.5">
        {/* Header: Image + Name + Verified Badge + Rating */}
        <div className="flex items-start gap-3.5">
          {displayImage ? (
            <img
              src={displayImage}
              alt={store.name}
              loading="lazy"
              className={`${
                compact ? "w-12 h-12" : "w-14 h-14"
              } rounded-xl object-cover border border-[#E8EDE9] dark:border-[#22322D] shrink-0 bg-[#F8FAF8]`}
            />
          ) : (
            <div
              className={`${
                compact ? "w-12 h-12 text-sm" : "w-14 h-14 text-base"
              } rounded-xl bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] font-display font-bold flex items-center justify-center shrink-0 border border-[#C6E6D2] dark:border-[#046A38]/40`}
            >
              {initials || "VS"}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="font-display font-bold text-base text-[#202923] dark:text-[#F2F4F2] truncate">
                {store.name}
              </h3>
              {store.verified && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/30 text-[#046A38] dark:text-[#9EF6B6] border border-[#C6E6D2] dark:border-[#046A38]/40 text-[10px] font-semibold shrink-0"
                  title="Verified VISROSLOT Business"
                >
                  <BadgeCheck className="w-3 h-3" />
                  <span>Verified</span>
                </span>
              )}
              {store.isOutsideSelectedLocality && (
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-medium shrink-0"
                  title="Outside exact selected locality — in a nearby area"
                >
                  Nearby area
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs text-[#66736A] dark:text-[#A6B5AD]">
              <span>{store.category}</span>
              {store.distanceKm !== null ? (
                <span
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-[#046A38] dark:text-[#9EF6B6] font-semibold"
                  title="Haversine straight-line distance from your live GPS coordinates to the store's verified coordinates"
                >
                  <span>•</span>
                  <Navigation className="w-3 h-3" />
                  <span>{store.distanceKm.toFixed(1)} km straight-line</span>
                </span>
              ) : store.distanceUnavailableReason ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                  <span>•</span>
                  <span>{store.distanceUnavailableReason}</span>
                </span>
              ) : null}
              {store.averageRating !== null && store.totalReviews > 0 && (
                <span className="inline-flex items-center gap-1 text-[#202923] dark:text-[#F2F4F2] font-medium">
                  <span>•</span>
                  <Star className="w-3.5 h-3.5 fill-[#046A38] text-[#046A38] dark:fill-[#C6A15B] dark:text-[#C6A15B]" />
                  <span>{store.averageRating.toFixed(1)}</span>
                  <span className="text-[#66736A] dark:text-[#A6B5AD]">
                    ({store.totalReviews})
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Full Business Address */}
        <div className="flex items-start gap-2 text-xs text-[#66736A] dark:text-[#A6B5AD]">
          <MapPin className="w-3.5 h-3.5 text-[#046A38] dark:text-[#C6A15B] shrink-0 mt-0.5" />
          <span className="line-clamp-2">{store.address}</span>
        </div>

        {/* Matched Service & Real Price */}
        <div className="p-3 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D] flex items-center justify-between gap-3">
          {store.services.length > 0 && store.matchedService.price >= 0 ? (
            <>
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider font-mono text-[#66736A] dark:text-[#A6B5AD]">
                  Service
                </div>
                <div className="text-sm font-semibold text-[#202923] dark:text-[#F2F4F2] truncate">
                  {store.matchedService.name}
                </div>
                <div className="text-[11px] text-[#66736A] dark:text-[#A6B5AD] inline-flex items-center gap-1 mt-0.5">
                  <Clock className="w-3 h-3" />
                  <span>{store.matchedService.duration_minutes} mins</span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-display text-lg font-bold text-[#046A38] dark:text-[#9EF6B6] tabular-nums">
                  {store.currencySymbol}
                  {store.matchedService.price.toLocaleString("en-IN")}
                </div>
                {store.services.length > 1 && (
                  <div className="text-[10px] text-[#66736A] dark:text-[#A6B5AD]">
                    +{store.services.length - 1} more service{store.services.length - 1 === 1 ? "" : "s"}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider font-mono text-[#66736A] dark:text-[#A6B5AD]">
                Newly Registered Store
              </div>
              <div className="text-xs font-medium text-[#202923] dark:text-[#F2F4F2] truncate">
                {store.category} • View available offerings on booking page
              </div>
            </div>
          )}
        </div>

        {/* Confirmed Open/Closed & Next Available Appointment */}
        <div className="flex flex-wrap items-center gap-2">
          {store.isOpenNow !== null && store.isOpenNow !== undefined && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium ${
                store.isOpenNow
                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-300"
                  : "bg-slate-100 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              }`}
            >
              <Clock className="w-3 h-3 shrink-0" />
              <span>{store.hoursLabel || (store.isOpenNow ? "Open now" : "Closed")}</span>
            </span>
          )}
          {store.nextAvailableSlot && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#DDF3E5]/70 dark:bg-[#046A38]/20 border border-[#C6E6D2] dark:border-[#046A38]/40 text-xs font-medium text-[#046A38] dark:text-[#9EF6B6]">
              <CalendarDays className="w-3.5 h-3.5 shrink-0" />
              <span>Next available: {store.nextAvailableSlot.label}</span>
            </div>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="pt-3 border-t border-[#E8EDE9] dark:border-[#22322D] grid grid-cols-3 gap-2 text-xs font-semibold">
        <Link
          href={`/discover/store/${store.slug}`}
          className="px-2 py-2.5 rounded-xl border border-[#D8DED8] dark:border-[#22322D] text-[#202923] dark:text-[#F2F4F2] hover:border-[#046A38] hover:text-[#046A38] text-center transition-colors truncate"
        >
          View Store
        </Link>
        <Link
          href={`/book/${store.slug}`}
          className="px-2 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] text-white text-center transition-colors truncate"
        >
          Book Appointment
        </Link>
        <a
          href={store.directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="px-2 py-2.5 rounded-xl border border-[#D8DED8] dark:border-[#22322D] text-[#046A38] dark:text-[#9EF6B6] hover:bg-[#F8FAF8] dark:hover:bg-[#1B2A26] inline-flex items-center justify-center gap-1 transition-colors"
        >
          <span>Directions</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      </div>
    </article>
  );
}
