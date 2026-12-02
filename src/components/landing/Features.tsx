"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Bell,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  QrCode,
  Users,
} from "lucide-react";

export default function Features() {
  const [copiedDemo, setCopiedDemo] = useState(false);

  const handleCopyDemo = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard
        .writeText("https://visroslot.pages.dev/book/demo-salon")
        .catch(() => {});
    }
    setCopiedDemo(true);
    setTimeout(() => setCopiedDemo(false), 1800);
  };

  return (
    <section
      id="features"
      className="py-20 sm:py-28 bg-[#FFFFFF] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] border-b border-[#E6EBE5] dark:border-[#22322D] transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-20 sm:space-y-28">
        {/* Section Header */}
        <div className="max-w-2xl space-y-3">
          <p className="text-sm font-medium text-[#123C30] dark:text-[#C6A15B]">
            Platform capabilities
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-[-0.02em] leading-[1.12] text-[#161B18] dark:text-[#F2F4F2]">
            Designed around how service businesses actually work.
          </h2>
          <p className="text-[15px] sm:text-[17px] text-[#4B5751] dark:text-[#A6B5AD] leading-[1.6]">
            Replace missed phone calls and manual notebooks with structured availability, clear team rosters, and an instant client booking page.
          </p>
        </div>

        {/* 1. Personal booking link and QR code (Text Left, Visual Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#161B18] dark:text-[#F2F4F2]">
              Personal booking link and QR code
            </h3>
            <p className="text-[15px] sm:text-[16px] text-[#4B5751] dark:text-[#A6B5AD] leading-[1.65]">
              Every business gets a dedicated booking URL and scannable QR code the moment onboarding finishes. Share it in your WhatsApp profile, Instagram bio, or reception desk so customers book in three steps without downloading an app.
            </p>
            <div className="pt-1">
              <Link
                href="/book/demo-salon"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#123C30] dark:text-[#C6A15B] hover:underline"
              >
                <span>Open live client booking example</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="p-5 sm:p-7 rounded-[12px] bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E6EBE5] dark:border-[#22322D]">
                <div className="space-y-1 min-w-0">
                  <span className="text-xs font-medium text-[#4B5751] dark:text-[#A6B5AD]">
                    Public booking page
                  </span>
                  <div className="text-sm font-medium text-[#161B18] dark:text-[#F2F4F2] truncate">
                    visroslot.pages.dev/book/your-business
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyDemo}
                  className="px-3.5 py-2 rounded-lg bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] text-xs font-medium text-[#161B18] dark:text-[#F2F4F2] hover:border-[#123C30]/50 inline-flex items-center gap-1.5 shrink-0 transition-colors duration-150 cursor-pointer"
                >
                  {copiedDemo ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#123C30] dark:text-[#C6A15B]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#4B5751]" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center gap-5 bg-[#FFFFFF] dark:bg-[#0E1513] p-4 rounded-[10px] border border-[#E6EBE5] dark:border-[#22322D]">
                <div className="w-16 h-16 rounded-lg bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] flex items-center justify-center shrink-0 text-[#123C30] dark:text-[#F2F4F2]">
                  <QrCode className="w-9 h-9 stroke-[1.5]" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                    Counter &amp; storefront QR code
                  </div>
                  <p className="text-xs sm:text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                    Clients scan with any phone camera to pick a service and confirm a slot on the spot.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Automatic appointment availability (Visual Left, Text Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          <div className="lg:col-span-7 order-2 lg:order-1">
            <div className="p-5 sm:p-7 rounded-[12px] bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-[#E6EBE5] dark:border-[#22322D] text-xs font-medium text-[#4B5751] dark:text-[#A6B5AD]">
                <span className="inline-flex items-center gap-1.5 text-[#161B18] dark:text-[#F2F4F2]">
                  <Calendar className="w-3.5 h-3.5 text-[#123C30] dark:text-[#C6A15B]" />
                  <span>Slot Availability Engine</span>
                </span>
                <span>15 min preparation buffer</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-3 rounded-lg bg-[#123C30] text-[#FFFFFF]">
                  <div className="font-medium tabular-nums">09:00 – 10:00</div>
                  <div className="text-[11px] text-[#E6EBE5] mt-1">Booked</div>
                </div>
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] text-[#4B5751] dark:text-[#A6B5AD]">
                  <div className="font-medium tabular-nums">10:00 – 10:15</div>
                  <div className="text-[11px] mt-1">Buffer lock</div>
                </div>
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#123C30]/40 dark:border-[#C6A15B]/50 text-[#161B18] dark:text-[#F2F4F2]">
                  <div className="font-medium tabular-nums">10:15 – 11:00</div>
                  <div className="text-[11px] text-[#123C30] dark:text-[#C6A15B] font-medium mt-1">
                    Open slot
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] text-[#4B5751] dark:text-[#A6B5AD]">
                  <div className="font-medium tabular-nums">13:00 – 14:00</div>
                  <div className="text-[11px] mt-1">Daily break</div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 order-1 lg:order-2 space-y-4">
            <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#161B18] dark:text-[#F2F4F2]">
              Automatic appointment availability
            </h3>
            <p className="text-[15px] sm:text-[16px] text-[#4B5751] dark:text-[#A6B5AD] leading-[1.65]">
              Set your working days, service durations, break windows, and buffer times once. VISROSLOT calculates open slots in real time and locks each booking atomically so two clients can never reserve the same slot.
            </p>
          </div>
        </div>

        {/* 3. Staff scheduling and synchronization (Text Left, Visual Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#161B18] dark:text-[#F2F4F2]">
              Staff scheduling and synchronization
            </h3>
            <p className="text-[15px] sm:text-[16px] text-[#4B5751] dark:text-[#A6B5AD] leading-[1.65]">
              Manage up to 3 team members on Starter or 10 on Premium. Clients can choose their preferred specialist or let VISROSLOT automatically assign an available staff member without overlapping shifts.
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="p-5 sm:p-7 rounded-[12px] bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-[#E6EBE5] dark:border-[#22322D] text-xs font-medium text-[#4B5751] dark:text-[#A6B5AD]">
                <span className="inline-flex items-center gap-1.5 text-[#161B18] dark:text-[#F2F4F2]">
                  <Users className="w-3.5 h-3.5 text-[#123C30] dark:text-[#C6A15B]" />
                  <span>Team Roster Sync</span>
                </span>
                <span>Balanced slot assignment</span>
              </div>

              {[
                {
                  name: "Lead Stylist",
                  hours: "09:00 AM – 06:00 PM",
                  state: "Available at 10:30 AM",
                  active: true,
                },
                {
                  name: "Senior Specialist",
                  hours: "10:00 AM – 07:00 PM",
                  state: "In session until 11:00 AM",
                  active: true,
                },
                {
                  name: "Afternoon Consultant",
                  hours: "12:00 PM – 08:00 PM",
                  state: "Starts at 12:00 PM",
                  active: false,
                },
              ].map((member) => (
                <div
                  key={member.name}
                  className="p-3.5 rounded-[10px] bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] flex items-center justify-between gap-3 text-xs sm:text-sm"
                >
                  <div>
                    <div className="font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                      {member.name}
                    </div>
                    <div className="text-xs text-[#4B5751] dark:text-[#A6B5AD] tabular-nums mt-0.5">
                      {member.hours}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium px-2.5 py-1 rounded-md ${
                      member.active
                        ? "bg-[#FAF9F6] dark:bg-[#141F1C] text-[#123C30] dark:text-[#C6A15B] border border-[#E6EBE5] dark:border-[#22322D]"
                        : "text-[#4B5751] dark:text-[#A6B5AD]"
                    }`}
                  >
                    {member.state}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 4. Instant owner booking notifications (Visual Left, Text Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          <div className="lg:col-span-7 order-2 lg:order-1">
            <div className="p-5 sm:p-7 rounded-[12px] bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] space-y-3">
              <div className="p-4 rounded-[10px] bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#123C30] text-[#FFFFFF] flex items-center justify-center shrink-0 mt-0.5">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                      New booking received
                    </div>
                    <p className="text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                      Confirmed for 11:30 AM · Owner dashboard alert chime active
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-medium text-[#123C30] dark:text-[#C6A15B] shrink-0">
                  Owner only
                </span>
              </div>

              <div className="px-4 py-3 rounded-[10px] bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] flex items-center justify-between text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                <span>Customer booking confirmation stays quiet &amp; clean</span>
                <span className="text-[#161B18] dark:text-[#F2F4F2] font-medium">
                  Self-manage link sent
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 order-1 lg:order-2 space-y-4">
            <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#161B18] dark:text-[#F2F4F2]">
              Instant owner booking notifications
            </h3>
            <p className="text-[15px] sm:text-[16px] text-[#4B5751] dark:text-[#A6B5AD] leading-[1.65]">
              Know the second a new appointment lands. Your owner console triggers real-time visual and audio alerts exclusively on the business side while customers complete a calm, streamlined booking flow.
            </p>
          </div>
        </div>

        {/* 5. Customer directory and appointment history (Text Left, Visual Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#161B18] dark:text-[#F2F4F2]">
              Customer directory and appointment history
            </h3>
            <p className="text-[15px] sm:text-[16px] text-[#4B5751] dark:text-[#A6B5AD] leading-[1.65]">
              Every completed or scheduled visit automatically builds a structured directory of your clients. Review past appointments, contact numbers, and private staff service notes with full DPDP-compliant data ownership.
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="p-5 sm:p-7 rounded-[12px] bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] space-y-3">
              <div className="p-4 rounded-[10px] bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-[#E6EBE5] dark:border-[#22322D]">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                      Client Directory Record
                    </div>
                    <div className="text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                      Visit history &amp; private notes stored in your workspace
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#123C30] dark:text-[#C6A15B]">
                    DPDP Protected
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D]">
                    <div className="text-[#4B5751] dark:text-[#A6B5AD]">
                      Preferred service
                    </div>
                    <div className="font-medium text-[#161B18] dark:text-[#F2F4F2] mt-0.5">
                      Regular Consultation
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D]">
                    <div className="text-[#4B5751] dark:text-[#A6B5AD]">
                      Staff notes
                    </div>
                    <div className="font-medium text-[#161B18] dark:text-[#F2F4F2] mt-0.5">
                      Morning slots preferred
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 6. Appointment management (Visual Left, Text Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          <div className="lg:col-span-7 order-2 lg:order-1">
            <div className="p-5 sm:p-7 rounded-[12px] bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D]">
              <div className="p-4 rounded-[10px] bg-[#FFFFFF] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                    Appointment #VS-104 • 11:30 AM
                  </div>
                  <div className="text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                    Update appointment status or allow clients to reschedule from their manage link
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-xs font-medium">
                  <span className="px-3 py-1.5 rounded-lg bg-[#123C30] text-[#FFFFFF]">
                    Complete
                  </span>
                  <span className="px-3 py-1.5 rounded-lg bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] text-[#161B18] dark:text-[#F2F4F2]">
                    Reschedule
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 order-1 lg:order-2 space-y-4">
            <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#161B18] dark:text-[#F2F4F2]">
              Appointment management
            </h3>
            <p className="text-[15px] sm:text-[16px] text-[#4B5751] dark:text-[#A6B5AD] leading-[1.65]">
              Confirm bookings, mark visits completed, handle cancellations cleanly, and let customers reschedule within your configured notice hours using their private booking token link.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
