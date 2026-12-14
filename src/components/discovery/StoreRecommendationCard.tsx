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
    <article className="rounded-2xl bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] p-5 shadow-xs hover:border-[#1D4ED8] dark:hover:border-blue-400 transition-colors flex flex-col justify-between gap-4">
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
              } rounded-xl object-cover border border-slate-200 dark:border-[#22322D] shrink-0 bg-slate-50`}
            />
          ) : (
            <div
              className={`${
                compact ? "w-12 h-12 text-sm" : "w-14 h-14 text-base"
              } rounded-xl bg-blue-50 dark:bg-blue-950/40 text-[#1D4ED8] dark:text-blue-300 font-display font-bold flex items-center justify-center shrink-0 border border-blue-200 dark:border-blue-800`}
            >
              {initials || "VS"}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-[#F2F4F2] truncate">
                {store.name}
              </h3>
              {store.verified && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-[#1D4ED8] dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-semibold shrink-0"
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

            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500 dark:text-[#A6B5AD]">
              <span>{store.category}</span>
              {store.distanceKm !== null && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#1D4ED8] dark:text-blue-300 font-semibold">
                  <span>•</span>
                  <Navigation className="w-3 h-3" />
                  <span>{store.distanceKm.toFixed(1)} km</span>
                </span>
              )}
              {store.averageRating !== null && store.totalReviews > 0 && (
                <span className="inline-flex items-center gap-1 text-slate-800 dark:text-[#F2F4F2] font-medium">
                  <span>•</span>
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  <span>{store.averageRating.toFixed(1)}</span>
                  <span className="text-slate-500 dark:text-[#A6B5AD]">
                    ({store.totalReviews})
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Full Business Address */}
        <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-[#A6B5AD]">
          <MapPin className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-blue-400 shrink-0 mt-0.5" />
          <span className="line-clamp-2">{store.address}</span>
        </div>

        {/* Matched Service & Real Price */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1513] border border-slate-200/80 dark:border-[#22322D] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider font-mono text-slate-500 dark:text-[#A6B5AD]">
              Matched Service
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-[#F2F4F2] truncate">
              {store.matchedService.name}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#A6B5AD] inline-flex items-center gap-1 mt-0.5">
              <Clock className="w-3 h-3" />
              <span>{store.matchedService.duration_minutes} mins</span>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="font-display text-lg font-bold text-[#1D4ED8] dark:text-blue-300 tabular-nums">
              {store.currencySymbol}
              {store.matchedService.price.toLocaleString("en-IN")}
            </div>
            {store.services.length > 1 && (
              <div className="text-[10px] text-slate-500 dark:text-[#A6B5AD]">
                +{store.services.length - 1} more service{store.services.length - 1 === 1 ? "" : "s"}
              </div>
            )}
          </div>
        </div>

        {/* Confirmed Next Available Appointment (only shown when verified from booking engine) */}
        {store.nextAvailableSlot && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs font-medium text-[#1D4ED8] dark:text-blue-300">
            <CalendarDays className="w-3.5 h-3.5 shrink-0" />
            <span>Next available: {store.nextAvailableSlot.label}</span>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="pt-3 border-t border-slate-100 dark:border-[#22322D] grid grid-cols-3 gap-2 text-xs font-semibold">
        <Link
          href={`/discover/store/${store.slug}`}
          className="px-2.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#22322D] text-slate-800 dark:text-[#F2F4F2] hover:border-[#1D4ED8] hover:text-[#1D4ED8] text-center transition-colors"
        >
          View Details
        </Link>
        <Link
          href={`/book/${store.slug}`}
          className="px-2.5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-center transition-colors"
        >
          Book Appointment
        </Link>
        <a
          href={store.directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="px-2.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#22322D] text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-50/70 dark:hover:bg-[#1B2A26] inline-flex items-center justify-center gap-1 transition-colors"
        >
          <span>Directions</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      </div>
    </article>
  );
}
