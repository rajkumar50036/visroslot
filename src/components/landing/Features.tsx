"use client";

import React from "react";
import Link from "next/link";
import {
  Bell,
  Calendar,
  CheckCircle2,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Users,
} from "lucide-react";

const PLATFORM_FEATURES = [
  {
    icon: QrCode,
    title: "Personal booking link and QR code",
    description:
      "Every business gets a dedicated booking URL and scannable QR code on onboarding. Share it on WhatsApp, Instagram, or your reception counter so clients book without installing an app.",
  },
  {
    icon: Calendar,
    title: "Automatic appointment availability",
    description:
      "Configure working days, service durations, breaks, and preparation buffers once. VISROSLOT calculates open slots in real time and locks each booking atomically.",
  },
  {
    icon: Users,
    title: "Staff scheduling and synchronization",
    description:
      "Manage up to 3 team members on Starter or 10 on Premium. Clients pick their preferred specialist or let VISROSLOT assign an available staff member automatically.",
  },
  {
    icon: Bell,
    title: "Instant owner booking notifications",
    description:
      "Get immediate dashboard visual and sound alerts when an appointment lands while clients complete a clean, calm confirmation flow.",
  },
  {
    icon: ShieldCheck,
    title: "Customer directory and appointment history",
    description:
      "Keep structured visit history, verified contact details, and private staff notes organized inside your workspace with full data ownership.",
  },
  {
    icon: CheckCircle2,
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

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {PLATFORM_FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-6 rounded-[12px] bg-[#F8FAF8] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] space-y-3"
              >
                <div className="w-10 h-10 rounded-lg bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D] flex items-center justify-center text-[#046A38] dark:text-[#C6A15B]">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  {item.title}
                </h3>
                <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>

        <div>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#046A38] dark:text-[#C6A15B] hover:underline"
          >
            <span>Create your personal booking link</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </section>
  );
}
