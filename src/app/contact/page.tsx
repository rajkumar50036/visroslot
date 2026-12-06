import React from "react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import ContactSection from "@/components/landing/ContactSection";

export const metadata = {
  title: "Contact Us",
  description: "Contact VISROSLOT support at +91 93913 54003, privacy@visroslot.com, or Instagram @visroslot.",
  openGraph: {
    url: "/contact",
    title: "Contact Us | VISROSLOT",
    description: "Contact VISROSLOT support via phone, email, or online message form.",
  },
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-[#F8FAF8] text-[#202923] dark:bg-[#10251D] dark:text-[#FFFFFF] font-sans transition-colors duration-200 selection:bg-[#046A38] selection:text-white">
      <Navbar />

      <main className="pt-24 pb-20">
        <ContactSection />
      </main>

      <Footer />
    </div>
  );
}
