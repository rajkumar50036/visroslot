"use client";

import React from "react";
import Link from "next/link";
import { VisroArrowRight } from "@/components/brand/CustomIcons";

export default function FounderHighlight() {
  return (
    <section
      aria-labelledby="home-founder-heading"
      className="py-16 sm:py-20 bg-[#F8FAF8] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] border-b border-[#E8EDE9] dark:border-[#22322D] transition-colors duration-200"
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] p-8 sm:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6 transition-colors duration-200 hover:border-[#046A38]/40 dark:hover:border-[#C6A15B]/40">
          <div className="space-y-2.5 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#046A38] dark:text-[#C6A15B]">
              Meet the Founder
            </p>
            <h2
              id="home-founder-heading"
              className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[#202923] dark:text-[#F2F4F2]"
            >
              Naitik Sharma — Founder &amp; CEO of VISROSLOT
            </h2>
            <p className="text-[15px] text-[#66736A] dark:text-[#A6B5AD] leading-[1.65]">
              VISRO SLOT was built to make appointment booking, customer management, and everyday business automation simpler and more accessible for local service businesses.
            </p>
          </div>

          <div className="shrink-0">
            <Link
              href="/founder/naitik-sharma"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-[10px] bg-[#046A38] hover:bg-[#034D2B] text-white text-sm font-medium transition-colors duration-150"
            >
              <span>Founder Profile</span>
              <VisroArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
