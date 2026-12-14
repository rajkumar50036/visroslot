"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Navbar from "@/components/landing/Navbar";
import BusinessOwnerHero from "@/components/landing/BusinessOwnerHero";

const Features = dynamic(() => import("@/components/landing/Features"), { ssr: true });
const Pricing = dynamic(() => import("@/components/landing/Pricing"), { ssr: true });
const FAQ = dynamic(() => import("@/components/landing/FAQ"), { ssr: true });
const FounderHighlight = dynamic(() => import("@/components/landing/FounderHighlight"), {
  ssr: true,
});
const FinalCTA = dynamic(() => import("@/components/landing/FinalCTA"), { ssr: true });
const Footer = dynamic(() => import("@/components/landing/Footer"), { ssr: true });

export default function BusinessOwnerLandingClient() {
  const [isSignedInUnpaid, setIsSignedInUnpaid] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hasCookie =
      document.cookie.includes("visroslot_session=") ||
      document.cookie.includes("slotora_session=") ||
      document.cookie.includes("visroslot_user_sig=");

    if (!hasCookie) return;

    let mounted = true;
    import("@/lib/firebase/client")
      .then(({ getFirebaseClient }) => {
        if (!mounted) return;
        const { auth } = getFirebaseClient();
        if (!auth) return;
        const unsub = auth.onAuthStateChanged((user) => {
          if (mounted) setIsSignedInUnpaid(Boolean(user));
        });
        return unsub;
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#161B18] dark:bg-[#0E1513] dark:text-[#F2F4F2] font-sans transition-colors duration-200 selection:bg-[#123C30] selection:text-white">
      <Navbar />

      <main>
        <BusinessOwnerHero isSignedIn={isSignedInUnpaid} />
        <Features />
        <Pricing />
        <FAQ />
        <FounderHighlight />
        <FinalCTA isSignedIn={isSignedInUnpaid} />
      </main>

      <Footer />
    </div>
  );
}
