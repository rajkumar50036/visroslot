"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Smartphone,
  Users,
} from "lucide-react";

interface HeroProps {
  isSignedIn?: boolean;
}

const PREVIEW_SLOTS = ["10:00 AM", "10:30 AM", "11:15 AM", "12:00 PM"];

export default function Hero({ isSignedIn: isSignedInProp }: HeroProps) {
  const router = useRouter();
  const [isSignedIn, setIsSignedIn] = useState(Boolean(isSignedInProp));
  const [activeTab, setActiveTab] = useState<"calendar" | "queue">("calendar");
  const [selectedSlot, setSelectedSlot] = useState("10:30 AM");
  const [slotPreviewConfirmed, setSlotPreviewConfirmed] = useState(false);

  useEffect(() => {
    if (typeof isSignedInProp === "boolean") {
      setIsSignedIn(isSignedInProp);
      return;
    }
    const hasCookie =
      typeof document !== "undefined" &&
      (document.cookie.includes("visroslot_session=") ||
        document.cookie.includes("slotora_session="));

    if (!hasCookie) {
      setIsSignedIn(false);
      return;
    }

    setIsSignedIn(true);
    let unsubscribe = () => {};
    import("@/lib/firebase/client").then(({ getFirebaseClient }) => {
      const { auth } = getFirebaseClient();
      if (auth) {
        unsubscribe = auth.onAuthStateChanged((user) => {
          setIsSignedIn(Boolean(user));
        });
      }
    }).catch(() => {});

    return () => unsubscribe();
  }, [isSignedInProp]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    } else if (id === "pricing") {
      router.push("/pricing");
    }
  };

  return (
    <section className="bg-[#FAF9F6] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] pt-24 pb-16 sm:pt-28 sm:pb-24 border-b border-[#E6EBE5] dark:border-[#22322D] transition-colors duration-200 overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          {/* LEFT COLUMN: Immediate-Paint Editorial Headline & Actions */}
          <div className="lg:col-span-5 space-y-6">
            <h1 className="font-display text-[38px] sm:text-[44px] lg:text-[60px] xl:text-[64px] font-semibold text-[#161B18] dark:text-[#F2F4F2] tracking-[-0.025em] leading-[1.06]">
              Less scheduling.{" "}
              <span className="text-[#123C30] dark:text-[#C6A15B]">
                More business.
              </span>
            </h1>

            <p className="text-[15px] sm:text-[17px] text-[#4B5751] dark:text-[#A6B5AD] leading-[1.6] max-w-lg font-normal">
              Manage appointments, organize your team and let customers book anytime — all from one beautifully simple workspace.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={() => scrollToSection("pricing")}
                  className="px-6 py-3.5 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] dark:bg-[#FFFFFF] dark:hover:bg-[#FAF9F6] text-[#FFFFFF] dark:text-[#161B18] text-[15px] font-medium transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Choose Your Plan</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <Link
                  href="/login"
                  className="px-6 py-3.5 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] dark:bg-[#FFFFFF] dark:hover:bg-[#FAF9F6] text-[#FFFFFF] dark:text-[#161B18] text-[15px] font-medium transition-colors duration-150 inline-flex items-center justify-center gap-2"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              )}

              <button
                type="button"
                onClick={() => scrollToSection("features")}
                className="px-6 py-3.5 rounded-[10px] bg-[#FFFFFF] dark:bg-[#141F1C] hover:bg-[#FAF9F6] dark:hover:bg-[#1B2A26] border border-[#E6EBE5] dark:border-[#22322D] text-[#161B18] dark:text-[#F2F4F2] text-[15px] font-medium transition-colors duration-150 inline-flex items-center justify-center cursor-pointer"
              >
                Explore Features
              </button>
            </div>

            {/* Clean Factual Highlights */}
            <div className="pt-4 border-t border-[#E6EBE5] dark:border-[#22322D] flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-[#4B5751] dark:text-[#A6B5AD]">
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B]" />
                <span>7-day free trial</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B]" />
                <span>Dedicated booking link &amp; QR</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B]" />
                <span>Staff conflict protection</span>
              </span>
            </div>
          </div>

          {/* RIGHT COLUMN: Side-by-Side Desktop Workspace + Mobile Booking Preview (Zero Occlusion) */}
          <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
            {/* Desktop Calendar Frame (8 cols on md+) */}
            <div className="md:col-span-8 bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] rounded-[12px] shadow-[0_12px_28px_-14px_rgba(18,60,48,0.1)] overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-4 py-3 border-b border-[#E6EBE5] dark:border-[#22322D] flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F6] dark:bg-[#0E1513]">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#123C30] dark:bg-[#C6A15B]" />
                    <span className="text-xs font-medium text-[#161B18] dark:text-[#F2F4F2]">
                      VISROSLOT Workspace
                    </span>
                  </div>

                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] text-xs">
                    <button
                      type="button"
                      onClick={() => setActiveTab("calendar")}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors duration-150 cursor-pointer ${
                        activeTab === "calendar"
                          ? "bg-[#123C30] text-[#FFFFFF]"
                          : "text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18] dark:hover:text-[#F2F4F2]"
                      }`}
                    >
                      Calendar
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("queue")}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors duration-150 cursor-pointer ${
                        activeTab === "queue"
                          ? "bg-[#123C30] text-[#FFFFFF]"
                          : "text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18] dark:hover:text-[#F2F4F2]"
                      }`}
                    >
                      Appointments
                    </button>
                  </div>
                </div>

                {activeTab === "calendar" ? (
                  <div className="p-4 space-y-3.5">
                    <div className="flex items-center justify-between text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                      <div className="flex items-center gap-1.5 font-medium text-[#161B18] dark:text-[#F2F4F2]">
                        <Calendar className="w-3.5 h-3.5 text-[#123C30] dark:text-[#C6A15B]" />
                        <span>Today&apos;s Schedule</span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs">
                        <Users className="w-3.5 h-3.5" />
                        <span>2 Specialists</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3 rounded-[10px] bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] space-y-2.5">
                        <div className="flex items-center justify-between text-xs pb-2 border-b border-[#E6EBE5] dark:border-[#22322D]">
                          <span className="font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                            Specialist A
                          </span>
                          <span className="text-[11px] text-[#123C30] dark:text-[#C6A15B] font-medium">
                            On shift
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] border-l-2 border-l-[#123C30] space-y-1">
                          <div className="flex items-center justify-between text-xs font-medium text-[#161B18] dark:text-[#F2F4F2]">
                            <span className="tabular-nums">09:30 – 10:15</span>
                            <span className="text-[11px] text-[#123C30] dark:text-[#C6A15B]">
                              Confirmed
                            </span>
                          </div>
                          <div className="text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                            Consultation session
                          </div>
                        </div>

                        <div className="px-2.5 py-2 rounded-lg border border-dashed border-[#E6EBE5] dark:border-[#22322D] flex items-center justify-between text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                          <span className="tabular-nums font-medium text-[#161B18] dark:text-[#F2F4F2]">
                            {selectedSlot}
                          </span>
                          <span className="text-[11px] font-medium text-[#123C30] dark:text-[#C6A15B]">
                            Selected preview
                          </span>
                        </div>
                      </div>

                      <div className="p-3 rounded-[10px] bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] space-y-2.5">
                        <div className="flex items-center justify-between text-xs pb-2 border-b border-[#E6EBE5] dark:border-[#22322D]">
                          <span className="font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                            Specialist B
                          </span>
                          <span className="text-[11px] text-[#123C30] dark:text-[#C6A15B] font-medium">
                            On shift
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] border-l-2 border-l-[#C6A15B] space-y-1">
                          <div className="flex items-center justify-between text-xs font-medium text-[#161B18] dark:text-[#F2F4F2]">
                            <span className="tabular-nums">10:00 – 10:45</span>
                            <span className="text-[11px] font-semibold text-[#7A5C22] dark:text-[#C6A15B]">
                              In progress
                            </span>
                          </div>
                          <div className="text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                            Standard appointment
                          </div>
                        </div>

                        <div className="px-2.5 py-2 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] flex items-center justify-between text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                          <span className="tabular-nums">10:45 – 11:00</span>
                          <span className="text-[11px]">Buffer</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-medium text-[#161B18] dark:text-[#F2F4F2] pb-2 border-b border-[#E6EBE5] dark:border-[#22322D]">
                      <span>Live Appointment Queue</span>
                      <span className="text-[#4B5751] dark:text-[#A6B5AD]">
                        Owner controls
                      </span>
                    </div>

                    {[
                      {
                        time: "09:30 AM",
                        service: "Consultation • 45 min",
                        staff: "Specialist A",
                        status: "Confirmed",
                      },
                      {
                        time: "10:00 AM",
                        service: "Standard Service • 45 min",
                        staff: "Specialist B",
                        status: "In Progress",
                      },
                      {
                        time: selectedSlot,
                        service: "Online Client Booking",
                        staff: "Auto-assigned",
                        status: "Available",
                      },
                    ].map((row) => (
                      <div
                        key={row.time + row.service}
                        className="p-2.5 rounded-[10px] bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                            {row.service}
                          </div>
                          <div className="text-[#4B5751] dark:text-[#A6B5AD]">
                            {row.staff}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-medium text-[#161B18] dark:text-[#F2F4F2] tabular-nums">
                            {row.time}
                          </div>
                          <div className="text-[11px] text-[#123C30] dark:text-[#C6A15B] font-medium">
                            {row.status}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="px-4 py-2.5 border-t border-[#E6EBE5] dark:border-[#22322D] bg-[#FAF9F6] dark:bg-[#0E1513] flex items-center justify-between text-[11px] text-[#4B5751] dark:text-[#A6B5AD]">
                <span>Zero double-bookings</span>
                <span>Owner dashboard alerts active</span>
              </div>
            </div>

            {/* Companion Mobile Booking Preview (4 cols on md+) */}
            <div className="md:col-span-4 bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] rounded-[12px] p-4 shadow-[0_12px_28px_-14px_rgba(18,60,48,0.1)] flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-2.5 border-b border-[#E6EBE5] dark:border-[#22322D]">
                  <div className="flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#123C30] dark:text-[#C6A15B]" />
                    <span className="text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                      Client Booking
                    </span>
                  </div>
                  <span className="text-[11px] text-[#4B5751] dark:text-[#A6B5AD]">
                    Mobile
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                    Select a time slot
                  </div>
                  <div className="text-[11px] text-[#4B5751] dark:text-[#A6B5AD] flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>30 min session</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-1 gap-1.5">
                  {PREVIEW_SLOTS.map((slot) => {
                    const isSelected = slot === selectedSlot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => {
                          setSelectedSlot(slot);
                          setSlotPreviewConfirmed(false);
                        }}
                        className={`py-2 px-2.5 rounded-lg text-xs font-medium tabular-nums transition-colors duration-150 cursor-pointer border ${
                          isSelected
                            ? "bg-[#123C30] text-[#FFFFFF] border-[#123C30]"
                            : "bg-[#FAF9F6] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] border-[#E6EBE5] dark:border-[#22322D] hover:border-[#123C30]/50"
                        }`}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSlotPreviewConfirmed(!slotPreviewConfirmed)}
                className="w-full py-2.5 px-3 rounded-lg bg-[#123C30] hover:bg-[#0D2E25] text-[#FFFFFF] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
              >
                {slotPreviewConfirmed ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{selectedSlot} Selected</span>
                  </>
                ) : (
                  <>
                    <span>Confirm {selectedSlot}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
