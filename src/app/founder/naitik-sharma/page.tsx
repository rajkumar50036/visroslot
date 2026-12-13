import type { Metadata } from "next";
import React from "react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import Link from "next/link";
import { ArrowRight, CalendarCheck2, Layers, Users } from "lucide-react";

const CANONICAL_SITE_URL = "https://visroslot.com";
const FOUNDER_CANONICAL_URL = "https://visroslot.com/founder/naitik-sharma";
const SEO_TITLE =
  "Naitik Sharma – Founder & CEO of VISROSLOT | Appointment Booking SaaS";
const SEO_DESCRIPTION =
  "Naitik Sharma is the Founder and CEO of VISROSLOT, an appointment booking and business automation SaaS platform designed to help local service businesses manage appointments efficiently.";

export const metadata: Metadata = {
  title: {
    absolute: SEO_TITLE,
  },
  description: SEO_DESCRIPTION,
  keywords: [
    "Naitik Sharma",
    "Naitik Sharma Founder",
    "Naitik Sharma CEO",
    "VISROSLOT Founder",
    "Founder of VISROSLOT",
    "VISROSLOT CEO",
    "VISROSLOT",
    "Appointment Booking Software",
    "Online Appointment Scheduling Software",
    "Appointment Management System",
    "Business Automation Software",
    "SaaS Founder India",
    "Indian SaaS Startup",
    "Appointment Booking Platform India",
  ],
  authors: [{ name: "Naitik Sharma" }],
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  alternates: {
    canonical: FOUNDER_CANONICAL_URL,
  },
  openGraph: {
    type: "profile",
    locale: "en_IN",
    url: FOUNDER_CANONICAL_URL,
    siteName: "VISROSLOT",
    title: SEO_TITLE,
    description: SEO_DESCRIPTION,
    images: [
      {
        url: "/assets/visroslot-logo-full.png",
        width: 1200,
        height: 630,
        alt: "VISROSLOT — Appointment Booking & Business Automation SaaS",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SEO_TITLE,
    description: SEO_DESCRIPTION,
    images: ["/assets/visroslot-logo-full.png"],
  },
};

export default function FounderProfilePage() {
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${CANONICAL_SITE_URL}/#organization`,
        name: "VISROSLOT",
        url: CANONICAL_SITE_URL,
        description:
          "VISROSLOT is an Indian SaaS startup providing appointment booking software, online appointment scheduling software, and business automation software for local service businesses.",
        founder: {
          "@id": `${CANONICAL_SITE_URL}/#founder`,
        },
      },
      {
        "@type": "Person",
        "@id": `${CANONICAL_SITE_URL}/#founder`,
        name: "Naitik Sharma",
        jobTitle: "Founder & CEO of VISROSLOT",
        url: FOUNDER_CANONICAL_URL,
        sameAs: ["https://www.instagram.com/share/_qlejTwKG"],
        description: SEO_DESCRIPTION,
        worksFor: {
          "@id": `${CANONICAL_SITE_URL}/#organization`,
        },
      },
      {
        "@type": "ProfilePage",
        "@id": `${FOUNDER_CANONICAL_URL}#webpage`,
        url: FOUNDER_CANONICAL_URL,
        name: SEO_TITLE,
        description: SEO_DESCRIPTION,
        isPartOf: {
          "@id": `${CANONICAL_SITE_URL}/#website`,
        },
        about: {
          "@id": `${CANONICAL_SITE_URL}/#founder`,
        },
        mainEntity: {
          "@id": `${CANONICAL_SITE_URL}/#founder`,
        },
      },
    ],
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#161B18] dark:bg-[#0E1513] dark:text-[#F2F4F2] font-sans transition-colors duration-200 selection:bg-[#046A38] selection:text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <Navbar />

      <main className="pt-28 pb-24 sm:pt-36">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
          {/* Header */}
          <header className="text-center space-y-4">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium tracking-wide uppercase bg-[#046A38]/10 text-[#046A38] dark:bg-[#C6A15B]/15 dark:text-[#C6A15B]">
              Founder Profile · VISROSLOT
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-[-0.025em] text-[#202923] dark:text-[#F2F4F2] leading-[1.1]">
              Naitik Sharma
            </h1>
            <p className="text-base sm:text-lg font-medium text-[#046A38] dark:text-[#C6A15B]">
              Founder &amp; CEO of VISROSLOT
            </p>
          </header>

          {/* Text-only Founder Overview */}
          <section
            aria-labelledby="founder-bio-heading"
            className="rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] p-8 sm:p-12 shadow-sm space-y-6"
          >
            <div className="h-1 w-16 rounded-full bg-[#046A38] dark:bg-[#C6A15B]" />

            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-5 border-y border-[#E8EDE9] dark:border-[#22322D] text-sm">
              <div>
                <dt className="text-xs uppercase tracking-wider text-[#66736A] dark:text-[#A6B5AD]">
                  Role
                </dt>
                <dd className="mt-1 font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  Founder &amp; CEO of VISROSLOT
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-[#66736A] dark:text-[#A6B5AD]">
                  Company
                </dt>
                <dd className="mt-1 font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  VISROSLOT (Indian SaaS Startup)
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-[#66736A] dark:text-[#A6B5AD]">
                  Platform Focus
                </dt>
                <dd className="mt-1 font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  Appointment Booking &amp; Business Automation Software
                </dd>
              </div>
            </dl>

            <div className="space-y-4 text-[15px] sm:text-base text-[#3D4741] dark:text-[#D5DFD9] leading-[1.75]">
              <h2
                id="founder-bio-heading"
                className="font-display text-2xl font-semibold text-[#202923] dark:text-[#F2F4F2]"
              >
                About Naitik Sharma
              </h2>
              <p>
                Naitik Sharma is the Founder and CEO of VISROSLOT, an appointment booking and business automation SaaS platform designed to help local service businesses manage appointments efficiently.
              </p>
              <p className="text-[#66736A] dark:text-[#A6B5AD]">
                Built as an Indian SaaS startup and appointment booking platform in India, VISROSLOT combines online appointment scheduling software, an appointment management system, staff schedule coordination, and customer management into one accessible workspace for salons, clinics, spas, fitness studios, and consultants.
              </p>
            </div>

            <div className="pt-4 border-t border-[#E8EDE9] dark:border-[#22322D] space-y-4">
              <h3 className="font-display text-lg font-semibold text-[#202923] dark:text-[#F2F4F2]">
                Key Responsibilities
              </h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#3D4741] dark:text-[#D5DFD9]">
                <li className="p-3.5 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">
                  <strong className="text-[#202923] dark:text-[#F2F4F2]">Vision &amp; Strategy:</strong> Leads the company&apos;s vision, business strategy and long-term growth.
                </li>
                <li className="p-3.5 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">
                  <strong className="text-[#202923] dark:text-[#F2F4F2]">Product Development:</strong> Oversees product planning, features and platform improvements.
                </li>
                <li className="p-3.5 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">
                  <strong className="text-[#202923] dark:text-[#F2F4F2]">Technology &amp; Innovation:</strong> Drives technology initiatives and digital automation.
                </li>
                <li className="p-3.5 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">
                  <strong className="text-[#202923] dark:text-[#F2F4F2]">Business Operations:</strong> Manages overall business operations and strategic decisions.
                </li>
                <li className="p-3.5 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">
                  <strong className="text-[#202923] dark:text-[#F2F4F2]">Customer Experience:</strong> Focuses on improving appointment booking and simplifying business management.
                </li>
                <li className="p-3.5 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D]">
                  <strong className="text-[#202923] dark:text-[#F2F4F2]">Growth &amp; Partnerships:</strong> Develops business opportunities, partnerships and market expansion strategies.
                </li>
                <li className="p-3.5 rounded-xl bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#E8EDE9] dark:border-[#22322D] sm:col-span-2">
                  <strong className="text-[#202923] dark:text-[#F2F4F2]">Product Security:</strong> Prioritizes platform security, customer data protection and service reliability.
                </li>
              </ul>

              <div className="p-4 rounded-xl bg-[#046A38]/5 dark:bg-[#C6A15B]/10 border border-[#046A38]/20 dark:border-[#C6A15B]/25">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#046A38] dark:text-[#C6A15B]">
                  Mission
                </p>
                <p className="mt-1 text-sm text-[#202923] dark:text-[#F2F4F2]">
                  To simplify appointment management and business operations through accessible, reliable and innovative SaaS technology.
                </p>
              </div>
            </div>
          </section>

          {/* Product Focus */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#046A38]/10 text-[#046A38] dark:bg-[#C6A15B]/15 dark:text-[#C6A15B] flex items-center justify-center">
                <CalendarCheck2 className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-semibold text-[#202923] dark:text-[#F2F4F2]">
                Appointment Booking Software
              </h3>
              <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
                Online appointment scheduling software with dedicated booking links and QR codes for local service businesses.
              </p>
            </div>

            <div className="p-6 rounded-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#046A38]/10 text-[#046A38] dark:bg-[#C6A15B]/15 dark:text-[#C6A15B] flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-semibold text-[#202923] dark:text-[#F2F4F2]">
                Appointment Management System
              </h3>
              <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
                Organized staff availability, real-time conflict protection, and repeat customer records.
              </p>
            </div>

            <div className="p-6 rounded-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#046A38]/10 text-[#046A38] dark:bg-[#C6A15B]/15 dark:text-[#C6A15B] flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-semibold text-[#202923] dark:text-[#F2F4F2]">
                Business Automation Software
              </h3>
              <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
                Streamlined daily workflows built for growing service teams across India.
              </p>
            </div>
          </section>

          {/* Navigation */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/about"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-[#FFFFFF] dark:bg-[#141F1C] text-[#202923] dark:text-[#F2F4F2] border border-[#E8EDE9] dark:border-[#22322D] hover:border-[#046A38]/40 transition-colors text-sm font-medium"
            >
              <span>About VISROSLOT</span>
            </Link>
            <Link
              href="/pricing"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-[10px] bg-[#046A38] text-white hover:bg-[#034D2B] transition-colors text-sm font-medium"
            >
              <span>Explore Plans</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
