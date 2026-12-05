import React from "react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import Pricing from "@/components/landing/Pricing";
import FAQ from "@/components/landing/FAQ";

export const metadata = {
  title: "Pricing Plans — VisroSlot",
  description: "Simple and transparent pricing for VisroSlot. Starter plan at ₹499/month and Premium plan at ₹999/month, with 2 months free on annual plans.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#161B18] dark:bg-[#0E1513] dark:text-[#F2F4F2] font-sans transition-colors duration-200 selection:bg-[#123C30] selection:text-white">
      <Navbar />

      <main className="pt-16">
        <Pricing />
        <FAQ />
      </main>

      <Footer />
    </div>
  );
}
