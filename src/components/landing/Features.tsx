"use client";

import React from "react";
import Link from "next/link";
import {
  VisroArrowRight,
  VisroBellIcon,
  VisroCalendarIcon,
  VisroCheckCircleIcon,
  VisroQrIcon,
  VisroShieldIcon,
  VisroTeamIcon,
} from "@/components/brand/CustomIcons";

const SUPPORTING_FEATURES = [
  {
    icon: VisroCalendarIcon,
    title: "Automatic appointment availability",
    description:
      "Configure working days, service durations, breaks, and preparation buffers once. VISROSLOT calculates open slots in real time and locks each booking atomically.",
  },
  {
    icon: VisroTeamIcon,
    title: "Staff scheduling and synchronization",
    description:
      "Manage up to 3 team members on Starter or 10 on Premium. Clients pick their preferred specialist or let VISROSLOT assign an available staff member automatically.",
  },
  {
    icon: VisroBellIcon,
    title: "Instant owner booking notifications",
    description:
      "Get immediate dashboard visual and sound alerts when an appointment lands while clients complete a clean, calm confirmation flow.",
  },
  {
    icon: VisroShieldIcon,
    title: "Customer directory and appointment history",
    description:
      "Keep structured visit history, verified contact details, and private staff notes organized inside your workspace with full data ownership.",
  },
  {
    icon: VisroCheckCircleIcon,
    title: "Appointment management",
    description:
      "Confirm bookings, mark visits completed, manage cancellations, and allow clients to reschedule within your notice window via their private link.",
  },
];

export default function Features() {
  return (
    <section
      id="features"
      className="py-20 sm:py-24 bg-[#FFFFFF] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] border-b border-[#E8EDE9] dark:border-[#22322D] transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="max-w-2xl space-y-3">
          <p className="text-sm font-medium text-[#046A38] dark:text-[#C6A15B]">
            Platform capabilities
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-[-0.02em] leading-[1.12] text-[#202923] dark:text-[#F2F4F2]">
            Designed around how service businesses actually work.
          </h2>
          <p className="text-[15px] sm:text-[17px] text-[#66736A] dark:text-[#A6B5AD] leading-[1.6]">
            Replace missed phone calls and manual notebooks with structured availability, clear team rosters, and an instant client booking page.
          </p>
        </div>

        {/* Lead Capability */}
        <div className="rounded-2xl bg-[#F8FAF8] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] p-7 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-2.5 text-sm font-medium text-[#046A38] dark:text-[#C6A15B]">
              <VisroQrIcon className="w-5 h-5" />
              <span>Core booking workflow</span>
            </div>
            <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[#202923] dark:text-[#F2F4F2]">
              Personal booking link and QR code
            </h3>
            <p className="text-[15px] text-[#66736A] dark:text-[#A6B5AD] leading-[1.65] max-w-xl">
              Every business gets a dedicated booking URL (<code className="text-xs px-1.5 py-0.5 rounded bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">visroslot.com/book/your-shop</code>) and scannable QR code on onboarding. Share it on WhatsApp, Instagram, or your reception counter so clients book in seconds without installing an app.
            </p>
            <div className="pt-1">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 text-sm font-medium text-[#046A38] dark:text-[#C6A15B] hover:underline"
              >
                <span>Create your personal booking link</span>
                <VisroArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">
              <div className="text-2xl font-display font-semibold text-[#046A38] dark:text-[#C6A15B] tabular-nums">
                0%
              </div>
              <div className="text-xs text-[#66736A] dark:text-[#A6B5AD] mt-1">
                Per-booking commission
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">
              <div className="text-2xl font-display font-semibold text-[#202923] dark:text-[#F2F4F2] tabular-nums">
                7 days
              </div>
              <div className="text-xs text-[#66736A] dark:text-[#A6B5AD] mt-1">
                Free trial on onboarding
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">
              <div className="text-2xl font-display font-semibold text-[#202923] dark:text-[#F2F4F2] tabular-nums">
                300 / mo
              </div>
              <div className="text-xs text-[#66736A] dark:text-[#A6B5AD] mt-1">
                Starter quota (or Unlimited)
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">
              <div className="text-2xl font-display font-semibold text-[#202923] dark:text-[#F2F4F2]">
                Atomic
              </div>
              <div className="text-xs text-[#66736A] dark:text-[#A6B5AD] mt-1">
                Double-booking protection
              </div>
            </div>
          </div>
        </div>

        {/* Supporting Capabilities (2-column structured list) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-8 pt-2">
          {SUPPORTING_FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex items-start gap-4 pb-6 border-b border-[#E8EDE9] dark:border-[#22322D]"
              >
                <div className="w-10 h-10 rounded-lg bg-[#F8FAF8] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] flex items-center justify-center text-[#046A38] dark:text-[#C6A15B] shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-semibold text-[#202923] dark:text-[#F2F4F2]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
