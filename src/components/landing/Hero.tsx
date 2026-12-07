"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { VisroArrowRight, VisroCheck } from "@/components/brand/CustomIcons";
import { AppDownloadButtons } from "@/components/pwa/AppDownloadButtons";

interface HeroProps {
  isSignedIn?: boolean;
}

export default function Hero({ isSignedIn: isSignedInProp }: HeroProps) {
  const router = useRouter();
  const [isSignedIn, setIsSignedIn] = useState(Boolean(isSignedInProp));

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
    import("@/lib/firebase/client")
      .then(({ getFirebaseClient }) => {
        const { auth } = getFirebaseClient();
        if (auth) {
          unsubscribe = auth.onAuthStateChanged((user) => {
            setIsSignedIn(Boolean(user));
          });
        }
      })
      .catch(() => {});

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
    <section className="bg-[#F8FAF8] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] pt-28 pb-20 sm:pt-36 sm:pb-28 border-b border-[#E8EDE9] dark:border-[#22322D] transition-colors duration-200">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-7">
        <h1 className="font-display text-[38px] sm:text-[52px] lg:text-[64px] font-semibold text-[#202923] dark:text-[#F2F4F2] tracking-[-0.025em] leading-[1.06]">
          Less scheduling.{" "}
          <span className="text-[#046A38] dark:text-[#C6A15B]">
            More business.
          </span>
        </h1>

        <p className="text-[15px] sm:text-[18px] text-[#66736A] dark:text-[#A6B5AD] leading-[1.6] max-w-2xl mx-auto font-normal">
          Online appointment booking software, automated scheduling, and business automation for salons, clinics, spas, studios, and local service teams in India.
        </p>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
          {isSignedIn ? (
            <button
              type="button"
              onClick={() => scrollToSection("pricing")}
              className="px-7 py-3.5 rounded-[10px] bg-[#046A38] hover:bg-[#034D2B] dark:bg-[#FFFFFF] dark:hover:bg-[#F8FAF8] text-[#FFFFFF] dark:text-[#202923] text-[15px] font-medium transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Choose Your Plan</span>
              <VisroArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <Link
              href="/register"
              className="px-7 py-3.5 rounded-[10px] bg-[#046A38] hover:bg-[#034D2B] dark:bg-[#FFFFFF] dark:hover:bg-[#F8FAF8] text-[#FFFFFF] dark:text-[#202923] text-[15px] font-medium transition-colors duration-150 inline-flex items-center justify-center gap-2"
            >
              <span>Get Started</span>
              <VisroArrowRight className="w-4 h-4" />
            </Link>
          )}

          <Link
            href="/#features"
            onClick={(e) => {
              if (document.getElementById("features")) {
                e.preventDefault();
                scrollToSection("features");
              }
            }}
            className="px-7 py-3.5 rounded-[10px] bg-[#FFFFFF] dark:bg-[#141F1C] hover:bg-[#F8FAF8] dark:hover:bg-[#1B2A26] border border-[#E8EDE9] dark:border-[#22322D] text-[#202923] dark:text-[#F2F4F2] text-[15px] font-medium transition-colors duration-150 inline-flex items-center justify-center cursor-pointer"
          >
            Explore Features
          </Link>
        </div>

        <AppDownloadButtons
          tone="light"
          listenForShortcutKey
          subtitle="PC and Android"
          className="pt-1"
        />

        <div className="pt-6 border-t border-[#E8EDE9] dark:border-[#22322D] flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[14px] text-[#66736A] dark:text-[#A6B5AD]">
          <span className="inline-flex items-center gap-1.5">
            <VisroCheck className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
            <span>7-day free trial</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <VisroCheck className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
            <span>Dedicated booking link &amp; QR</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <VisroCheck className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
            <span>Staff conflict protection</span>
          </span>
        </div>
      </div>
    </section>
  );
}
