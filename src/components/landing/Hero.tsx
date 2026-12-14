"use client";

import React from "react";
import Link from "next/link";
import { Building2, Compass } from "lucide-react";
import { VisroArrowRight, VisroCheck } from "@/components/brand/CustomIcons";
import { AppDownloadButtons } from "@/components/pwa/AppDownloadButtons";

const CUSTOMER_BENEFITS = [
  "Discover nearby businesses.",
  "Compare service prices.",
  "Find verified stores.",
  "Check ratings and reviews.",
  "See business addresses.",
  "Book available appointments.",
];

const BUSINESS_BENEFITS = [
  "Personal booking link.",
  "QR code.",
  "Appointment management.",
  "Customer management.",
  "Business dashboard.",
  "Subscription features.",
];

export default function Hero() {
  return (
    <section className="bg-[#F8FAF8] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] pt-28 pb-20 sm:pt-32 sm:pb-24 border-b border-[#E8EDE9] dark:border-[#22322D] transition-colors duration-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="max-w-3xl mx-auto text-center space-y-5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] text-xs font-semibold text-[#1D4ED8] dark:text-blue-300 shadow-2xs">
            <span>Welcome to VISROSLOT</span>
          </div>

          <h1 className="font-display text-[36px] sm:text-[50px] lg:text-[60px] font-semibold text-[#202923] dark:text-[#F2F4F2] tracking-[-0.025em] leading-[1.08]">
            Appointments Made{" "}
            <span className="text-[#1D4ED8] dark:text-blue-400">Simpler.</span>
          </h1>

          <p className="text-[15px] sm:text-[18px] text-[#66736A] dark:text-[#A6B5AD] leading-[1.6] max-w-2xl mx-auto font-normal">
            Choose who you are to continue — discover nearby services as a customer, or open the business owner platform to manage appointments.
          </p>
        </div>

        {/* Dual-Audience Selection Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* CARD A - CUSTOMER */}
          <div className="rounded-2xl bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] p-6 sm:p-8 shadow-sm hover:border-[#1D4ED8] dark:hover:border-blue-400 transition-colors flex flex-col justify-between">
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/40 text-[#1D4ED8] dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-semibold">
                  <Compass className="w-3.5 h-3.5" />
                  <span>For Customers</span>
                </span>
                <span className="text-xs font-mono text-slate-500 dark:text-[#A6B5AD]">
                  Local store discovery
                </span>
              </div>

              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-[#F2F4F2]">
                  I&apos;m a Customer
                </h2>
                <p className="text-sm sm:text-[15px] text-slate-600 dark:text-[#A6B5AD] mt-2 leading-relaxed">
                  Discover nearby businesses, compare service prices and book appointments with ease.
                </p>
              </div>

              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {CUSTOMER_BENEFITS.map((benefit) => (
                  <li
                    key={benefit}
                    className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-800 dark:text-[#D5DDD7]"
                  >
                    <VisroCheck className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400 shrink-0 mt-0.5" />
                    <span>{benefit}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-6 mt-6 border-t border-slate-100 dark:border-[#22322D] flex flex-wrap items-center gap-3">
              <Link
                href="/discover"
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-[15px] font-semibold transition-colors duration-150 inline-flex items-center justify-center gap-2 shadow-xs"
              >
                <span>Explore Nearby Stores</span>
                <VisroArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/login?type=customer&reason=discover&next=%2Fdiscover"
                className="text-xs font-semibold text-[#1D4ED8] dark:text-blue-400 hover:underline px-2 py-1.5"
              >
                Customer Sign In →
              </Link>
            </div>
          </div>

          {/* CARD B - BUSINESS OWNER */}
          <div className="rounded-2xl bg-white dark:bg-[#141F1C] border border-slate-200 dark:border-[#22322D] p-6 sm:p-8 shadow-sm hover:border-[#046A38] dark:hover:border-[#C6A15B] transition-colors flex flex-col justify-between">
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DDF3E5] dark:bg-[#046A38]/25 text-[#046A38] dark:text-[#9EF6B6] border border-[#C6E6D2] dark:border-[#046A38]/40 text-xs font-semibold">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>For Businesses</span>
                </span>
                <span className="text-xs font-mono text-slate-500 dark:text-[#A6B5AD]">
                  Booking &amp; SaaS platform
                </span>
              </div>

              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-[#F2F4F2]">
                  I&apos;m a Business Owner
                </h2>
                <p className="text-sm sm:text-[15px] text-slate-600 dark:text-[#A6B5AD] mt-2 leading-relaxed">
                  Manage appointments, automate bookings and grow your local business.
                </p>
              </div>

              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {BUSINESS_BENEFITS.map((benefit) => (
                  <li
                    key={benefit}
                    className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-800 dark:text-[#D5DDD7]"
                  >
                    <VisroCheck className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0 mt-0.5" />
                    <span>{benefit}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-6 mt-6 border-t border-slate-100 dark:border-[#22322D] flex flex-wrap items-center gap-3">
              <Link
                href="/for-businesses"
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#046A38] hover:bg-[#034D2B] dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-[15px] font-semibold transition-colors duration-150 inline-flex items-center justify-center gap-2 shadow-xs"
              >
                <span>Open Business Page</span>
                <VisroArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/register"
                className="text-xs font-semibold text-[#046A38] dark:text-[#C6A15B] hover:underline px-2 py-1.5"
              >
                Start Free Trial →
              </Link>
            </div>
          </div>
        </div>

        {/* App Download Option (PC, Mac, Android, iOS) */}
        <div className="pt-2 text-center">
          <AppDownloadButtons
            tone="light"
            listenForShortcutKey
            subtitle="PC and Android"
          />
        </div>
      </div>
    </section>
  );
}
