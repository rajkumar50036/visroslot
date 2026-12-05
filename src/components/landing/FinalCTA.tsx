"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Phone } from "lucide-react";
import { VISRO_PHONE, VISRO_PHONE_TEL } from "@/components/brand/VisroSlotLogo";
import { AppDownloadButtons } from "@/components/pwa/AppDownloadButtons";

interface FinalCTAProps {
  isSignedIn?: boolean;
}

export default function FinalCTA({ isSignedIn = false }: FinalCTAProps) {
  return (
    <section className="bg-[#046A38] py-16 sm:py-20 text-[#FFFFFF]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
        <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] leading-[1.15]">
          Ready to simplify your booking schedule?
        </h2>

        <p className="text-[15px] sm:text-[17px] text-[#E8EDE9] max-w-2xl mx-auto leading-[1.6]">
          Set up your business profile in minutes and give customers an effortless way to book online.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          {isSignedIn ? (
            <a
              href="#pricing"
              className="w-full sm:w-auto px-6 py-3 rounded-[10px] text-sm font-medium text-[#202923] bg-[#FFFFFF] hover:bg-[#F8FAF8] transition-colors duration-150 inline-flex items-center justify-center gap-2"
            >
              <span>Choose Your Plan</span>
              <ArrowRight className="w-4 h-4" />
            </a>
          ) : (
            <Link
              href="/login"
              className="w-full sm:w-auto px-6 py-3 rounded-[10px] text-sm font-medium text-[#202923] bg-[#FFFFFF] hover:bg-[#F8FAF8] transition-colors duration-150 inline-flex items-center justify-center gap-2"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          )}

          <a
            href={VISRO_PHONE_TEL}
            className="w-full sm:w-auto px-6 py-3 rounded-[10px] text-sm font-medium text-[#FFFFFF] border border-[#FFFFFF]/25 hover:bg-[#FFFFFF]/10 transition-colors duration-150 inline-flex items-center justify-center gap-2 tabular-nums"
          >
            <Phone className="w-4 h-4 text-[#C6A15B]" />
            <span>Call {VISRO_PHONE}</span>
          </a>
        </div>

        <AppDownloadButtons tone="emerald" className="pt-1" />
      </div>
    </section>
  );
}
