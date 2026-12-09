"use client";

import React from "react";
import Link from "next/link";
import { Phone, Instagram, ArrowUp } from "lucide-react";
import {
  VisroSlotLogo,
  VISRO_PHONE,
  VISRO_PHONE_TEL,
  VISRO_INSTAGRAM_URL,
} from "@/components/brand/VisroSlotLogo";

export default function Footer() {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <footer className="bg-[#F8FAF8] dark:bg-[#0E1513] text-[#66736A] dark:text-[#A6B5AD] text-sm border-t border-[#E8EDE9] dark:border-[#22322D] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-[#E8EDE9] dark:border-[#22322D]">
          {/* Brand Column */}
          <div className="lg:col-span-5 space-y-4">
            <VisroSlotLogo size="md" href="/" />

            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed max-w-sm">
              Manage appointments, organize your team, and let customers book online from one simple workspace.
            </p>

            <div className="pt-1 flex flex-wrap items-center gap-5 text-sm text-[#202923] dark:text-[#F2F4F2]">
              <a
                href={VISRO_PHONE_TEL}
                className="inline-flex items-center gap-1.5 hover:text-[#046A38] dark:hover:text-[#C6A15B] transition-colors tabular-nums"
              >
                <Phone className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
                <span>{VISRO_PHONE}</span>
              </a>
              <a
                href={VISRO_INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-[#046A38] dark:hover:text-[#C6A15B] transition-colors"
              >
                <Instagram className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
                <span>@visroslot</span>
              </a>
            </div>
          </div>

          {/* Product Column */}
          <div className="lg:col-span-3 space-y-3">
            <div className="text-sm font-semibold text-[#202923] dark:text-[#F2F4F2]">
              Product
            </div>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link
                  href="/features"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Features
                </Link>
              </li>
              <li>
                <Link
                  href="/how-it-works"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  How It Works
                </Link>
              </li>
              <li>
                <Link
                  href="/pricing"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Pricing
                </Link>
              </li>
              <li>
                <Link
                  href="/solutions"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Solutions
                </Link>
              </li>
              <li>
                <Link
                  href="/faq"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  FAQ
                </Link>
              </li>
              <li>
                <Link
                  href="/help"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Help Center
                </Link>
              </li>
              <li>
                <Link
                  href="/register"
                  className="text-[#046A38] dark:text-[#C6A15B] font-medium hover:underline"
                >
                  Get Started
                </Link>
              </li>
              <li>
                <Link
                  href="/login"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Sign In
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal & Support Column */}
          <div className="lg:col-span-4 space-y-3">
            <div className="text-sm font-semibold text-[#202923] dark:text-[#F2F4F2]">
              Company &amp; Privacy
            </div>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link
                  href="/about"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  About Us
                </Link>
              </li>
              <li>
                <Link
                  href="/about#meet-the-founder"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Meet the Founder
                </Link>
              </li>
              <li>
                <Link
                  href="/founder/naitik-sharma"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Founder &amp; CEO: Naitik Sharma
                </Link>
              </li>
              <li>
                <Link
                  href="/contact"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Contact Support
                </Link>
              </li>
              <li>
                <Link
                  href="/privacy-policy"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Privacy Policy (DPDP)
                </Link>
              </li>
              <li>
                <Link
                  href="/terms"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <Link
                  href="/cookie-policy"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Cookie Policy
                </Link>
              </li>
              <li>
                <Link
                  href="/data-deletion"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Data Deletion Info
                </Link>
              </li>
              <li>
                <Link
                  href="/grievance-redressal"
                  className="hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors"
                >
                  Grievance Redressal
                </Link>
              </li>
              <li>
                <Link
                  href="/privacy-requests"
                  className="text-[#046A38] dark:text-[#C6A15B] font-medium hover:underline"
                >
                  Privacy Rights Request Centre
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-8 flex flex-col sm:flex-row justify-between items-center text-xs gap-4">
          <div className="tabular-nums">
            © {new Date().getFullYear()} VISROSLOT · Founded by Naitik Sharma. All rights reserved.
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
            <Link href="/privacy-policy" className="hover:text-[#202923] dark:hover:text-[#F2F4F2]">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-[#202923] dark:hover:text-[#F2F4F2]">
              Terms
            </Link>
            <Link href="/cookie-policy" className="hover:text-[#202923] dark:hover:text-[#F2F4F2]">
              Cookies
            </Link>
            <Link href="/data-deletion" className="hover:text-[#202923] dark:hover:text-[#F2F4F2]">
              Data Deletion
            </Link>
            <Link href="/grievance-redressal" className="hover:text-[#202923] dark:hover:text-[#F2F4F2]">
              Grievance
            </Link>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("visroslot-open-cookie-settings"));
                }
              }}
              className="hover:text-[#202923] dark:hover:text-[#F2F4F2] underline cursor-pointer"
            >
              Cookie Settings
            </button>
            <Link href="/cancellation-policy" className="hover:text-[#202923] dark:hover:text-[#F2F4F2]">
              Cancellation
            </Link>
            <Link href="/refund-policy" className="hover:text-[#202923] dark:hover:text-[#F2F4F2]">
              Refund Policy
            </Link>
            <button
              type="button"
              onClick={scrollToTop}
              className="text-[#046A38] dark:text-[#C6A15B] font-medium hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Top</span>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
