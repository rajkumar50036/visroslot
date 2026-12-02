"use client";

import React from "react";
import dynamic from "next/dynamic";
import {
  CalendarCheck2,
  Link2,
  Volume2,
  Users,
  XCircle,
  CheckCircle2,
  ArrowDown,
  Sparkles,
  Clock,
} from "lucide-react";
import Navbar from "@/components/landing/Navbar";
import Pricing from "@/components/landing/Pricing";

const FAQ = dynamic(() => import("@/components/landing/FAQ"), { ssr: true });
const Footer = dynamic(() => import("@/components/landing/Footer"), { ssr: true });

const HELP_ITEMS = [
  {
    icon: Link2,
    title: "Your Own Booking Link & QR",
    desc: "Share one clean link on WhatsApp, Instagram, or your shop counter so customers book in seconds.",
  },
  {
    icon: CalendarCheck2,
    title: "Automatic Slot & Staff Sync",
    desc: "Shows only open time slots per specialist and locks booked times to stop double-bookings.",
  },
  {
    icon: Volume2,
    title: "Instant Owner Alerts",
    desc: "Hear loud dashboard booking alerts the moment a client confirms or cancels an appointment.",
  },
  {
    icon: Users,
    title: "Organized Customer Directory",
    desc: "Keep client contact details, appointment history, and visit status stored cleanly in one place.",
  },
];

const BEFORE_POINTS = [
  "Missed calls and unanswered WhatsApp messages while serving clients",
  "Double-booked time slots and confusion over staff availability",
  "Manual paper registers and forgotten client follow-ups",
];

const AFTER_POINTS = [
  "Customers pick a service, choose a time slot, and confirm 24/7 online",
  "Real-time slot locking ensures each staff member is scheduled cleanly",
  "Every booking and customer record appears inside one simple dashboard",
];

export default function PostLoginFlowPage() {
  const scrollToPlans = () => {
    const el = document.getElementById("pricing");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F3] text-[#1B1C19] dark:bg-[#10251D] dark:text-[#FFFFFF] font-sans transition-colors duration-200 selection:bg-[#046A38] selection:text-white">
      <Navbar />

      <main className="pt-20">
        {/* Progress Pill Strip matching Flowchart */}
        <div className="bg-[#043D2E] text-white border-b border-[#D8DED8]/20 py-3 px-4">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <div className="flex flex-wrap items-center gap-2 sm:gap-4">
              <span className="inline-flex items-center gap-1.5 text-[#9EF6B6] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>1. Signed In</span>
              </span>
              <span className="text-[#A7B9AA]">→</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#046A38] text-white font-bold ring-1 ring-[#9EF6B6]/40">
                <span>2. Learn &amp; Choose Plan</span>
              </span>
              <span className="text-[#A7B9AA]">→</span>
              <span className="text-[#D8DED8]/80">3. Payment &amp; Verify</span>
              <span className="text-[#A7B9AA]">→</span>
              <span className="text-[#D8DED8]/80">4. Create Booking Link</span>
            </div>
            <button
              type="button"
              onClick={scrollToPlans}
              className="text-[11px] font-bold text-[#9EF6B6] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Jump to Plans</span>
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* SECTION 1: WHAT VISROSLOT HELPS */}
        <section
          id="what-helps"
          className="py-14 sm:py-20 bg-[#043D2E] text-[#FFFFFF] border-b border-[#D8DED8]/20"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-3 animate-visro-fade-up">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#046A38]/40 border border-[#9EF6B6]/35 text-[#9EF6B6] text-[11px] font-mono font-bold uppercase tracking-widest">
                <Sparkles className="w-3.5 h-3.5" />
                <span>What VisroSlot Helps</span>
              </span>
              <h1 className="font-display text-3xl sm:text-4xl md:text-5xl font-black tracking-tight">
                Everything You Need to Manage Bookings Easily
              </h1>
              <p className="text-sm sm:text-base text-[#D8DED8] leading-relaxed">
                VISROSLOT brings your appointments, staff schedule, and booking link into one simple workspace.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 animate-visro-fade-up-delay-1">
              {HELP_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="p-6 rounded-xl bg-[#10251D] border border-[#D8DED8]/20 hover:border-[#9EF6B6]/50 transition-all shadow-sm space-y-3"
                  >
                    <div className="w-10 h-10 rounded-lg bg-[#046A38] text-[#9EF6B6] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h2 className="font-display text-lg font-bold text-[#FFFFFF]">
                      {item.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#D8DED8] leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 2: WHY VISROSLOT IS NEEDED */}
        <section
          id="why-needed"
          className="py-14 sm:py-20 bg-[#FFFFFF] dark:bg-[#10251D] text-[#10251D] dark:text-[#FFFFFF] border-b border-[#D8DED8] dark:border-[#D8DED8]/20"
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <span className="text-[#046A38] dark:text-[#9EF6B6] text-xs font-mono font-bold uppercase tracking-widest">
                Why VisroSlot Needed
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight">
                Stop Losing Clients to Busy Phone Lines
              </h2>
              <p className="text-sm sm:text-base text-[#404944] dark:text-[#D8DED8]">
                See why service businesses switch from manual coordination to automated booking.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Before Card */}
              <div className="p-6 sm:p-8 rounded-xl bg-[#F7F6F0] dark:bg-[#043D2E]/50 border border-[#D8DED8] dark:border-[#D8DED8]/20 space-y-4">
                <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-mono text-xs font-bold uppercase">
                  <Clock className="w-4 h-4" />
                  <span>Without VISROSLOT</span>
                </div>
                <ul className="space-y-3 text-xs sm:text-sm text-[#404944] dark:text-[#D8DED8]">
                  {BEFORE_POINTS.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5">
                      <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* With VisroSlot Card */}
              <div className="p-6 sm:p-8 rounded-xl bg-[#043D2E] text-[#FFFFFF] border-2 border-[#046A38] space-y-4 shadow-md">
                <div className="flex items-center gap-2 text-[#9EF6B6] font-mono text-xs font-bold uppercase">
                  <Sparkles className="w-4 h-4" />
                  <span>With VISROSLOT</span>
                </div>
                <ul className="space-y-3 text-xs sm:text-sm text-[#F7F6F0]">
                  {AFTER_POINTS.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-[#9EF6B6] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={scrollToPlans}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-md bg-[#046A38] hover:bg-[#03522b] text-white text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95 cursor-pointer"
              >
                <span>See Plans &amp; Click Your Plan</span>
                <ArrowDown className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* SECTION 3: PLANS & CLICK THE PLAN -> PAYMENT GATEWAY */}
        <Pricing />

        {/* SECTION 4: FAQ */}
        <FAQ />
      </main>

      <Footer />
    </div>
  );
}
