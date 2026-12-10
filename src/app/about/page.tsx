import type { Metadata } from "next";
import React from "react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import Link from "next/link";
import { ArrowRight, Phone, Mail, Layers, Users, CalendarCheck2 } from "lucide-react";

const CANONICAL_SITE_URL = "https://visroslot.com";
const ABOUT_CANONICAL_URL = "https://visroslot.com/about";
const SEO_TITLE = "Naitik Sharma – Founder of VISRO SLOT | About Us";
const SEO_DESCRIPTION =
  "Meet Naitik Sharma, founder of VISRO SLOT, a SaaS platform simplifying appointment booking and business automation for local service businesses.";

export const metadata: Metadata = {
  title: {
    absolute: SEO_TITLE,
  },
  description: SEO_DESCRIPTION,
  keywords: [
    "Naitik Sharma",
    "Naitik Sharma VISRO SLOT",
    "VISRO SLOT Founder",
    "Founder of VISRO SLOT",
    "VISRO SLOT About Us",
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
    canonical: ABOUT_CANONICAL_URL,
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: ABOUT_CANONICAL_URL,
    siteName: "VISRO SLOT",
    title: SEO_TITLE,
    description: SEO_DESCRIPTION,
    images: [
      {
        url: "/assets/visroslot-logo-full.png",
        width: 1200,
        height: 630,
        alt: "VISRO SLOT — Appointment Booking & Business Automation",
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

export default function AboutPage() {
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${CANONICAL_SITE_URL}/#organization`,
        name: "VISRO SLOT",
        url: CANONICAL_SITE_URL,
        description:
          "VISRO SLOT is a SaaS platform designed to simplify appointment booking, customer management, and business automation for local service businesses.",
        founder: {
          "@id": `${CANONICAL_SITE_URL}/#founder`,
        },
      },
      {
        "@type": "Person",
        "@id": `${CANONICAL_SITE_URL}/#founder`,
        name: "Naitik Sharma",
        jobTitle: "Founder & CEO of VISROSLOT",
        url: ABOUT_CANONICAL_URL,
        description:
          "Naitik Sharma is the founder of VISRO SLOT, a SaaS platform designed to simplify appointment management and business operations for local service businesses.",
        worksFor: {
          "@id": `${CANONICAL_SITE_URL}/#organization`,
        },
      },
      {
        "@type": "AboutPage",
        "@id": `${ABOUT_CANONICAL_URL}#webpage`,
        url: ABOUT_CANONICAL_URL,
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
          {/* Page Hero */}
          <header className="text-center space-y-4">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium tracking-wide uppercase bg-[#046A38]/10 text-[#046A38] dark:bg-[#C6A15B]/15 dark:text-[#C6A15B]">
              About Us · VISRO SLOT
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-[-0.025em] text-[#202923] dark:text-[#F2F4F2] leading-[1.1]">
              Simplifying appointment booking &amp; business automation.
            </h1>
            <p className="text-base sm:text-lg text-[#66736A] dark:text-[#A6B5AD] max-w-2xl mx-auto leading-relaxed">
              Practical scheduling, customer management, and staff coordination built for local service businesses.
            </p>
          </header>

          {/* Meet the Founder — Text-only editorial showcase */}
          <section
            id="meet-the-founder"
            aria-labelledby="founder-heading"
            className="relative overflow-hidden rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] p-8 sm:p-12 shadow-sm transition-all duration-300 hover:border-[#046A38]/40 dark:hover:border-[#C6A15B]/40"
          >
            <div className="h-1 w-16 rounded-full bg-[#046A38] dark:bg-[#C6A15B] mb-6" />

            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#046A38] dark:text-[#C6A15B]">
                  Meet the Founder
                </p>
                <h2
                  id="founder-heading"
                  className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-[#202923] dark:text-[#F2F4F2]"
                >
                  Naitik Sharma
                </h2>
                <p className="text-sm sm:text-base font-medium text-[#046A38] dark:text-[#C6A15B]">
                  Founder &amp; CEO of VISROSLOT
                </p>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-5 border-y border-[#E8EDE9] dark:border-[#22322D] text-sm">
                <div>
                  <dt className="text-xs uppercase tracking-wider text-[#66736A] dark:text-[#A6B5AD]">
                    Company
                  </dt>
                  <dd className="mt-1 font-semibold text-[#202923] dark:text-[#F2F4F2]">
                    VISRO SLOT
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-[#66736A] dark:text-[#A6B5AD]">
                    Designation
                  </dt>
                  <dd className="mt-1 font-semibold text-[#202923] dark:text-[#F2F4F2]">
                    Founder &amp; CEO of VISROSLOT
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-[#66736A] dark:text-[#A6B5AD]">
                    Category
                  </dt>
                  <dd className="mt-1 font-semibold text-[#202923] dark:text-[#F2F4F2]">
                    SaaS – Appointment Booking &amp; Business Automation
                  </dd>
                </div>
              </dl>

              <div className="space-y-4 text-[15px] sm:text-base text-[#3D4741] dark:text-[#D5DFD9] leading-[1.75]">
                <p>
                  Naitik Sharma is the founder of VISRO SLOT, a SaaS platform designed to simplify appointment management and business operations for local service businesses. His vision is to make appointment booking, customer management and business automation easier and more accessible through technology.
                </p>
                <p className="text-[#66736A] dark:text-[#A6B5AD]">
                  Through VISRO SLOT, local businesses such as salons, clinics, spas, fitness studios, and independent consultants can replace scattered phone calls and paper registers with a dedicated online booking workspace.
                </p>
              </div>
            </div>
          </section>

          {/* Company Vision & Product Pillars */}
          <section aria-labelledby="vision-heading" className="space-y-6">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#046A38] dark:text-[#C6A15B]">
                Company Vision
              </p>
              <h2
                id="vision-heading"
                className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[#202923] dark:text-[#F2F4F2]"
              >
                Making business automation accessible
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-6 rounded-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] space-y-3 transition-transform duration-200 hover:-translate-y-0.5">
                <div className="w-10 h-10 rounded-lg bg-[#046A38]/10 text-[#046A38] dark:bg-[#C6A15B]/15 dark:text-[#C6A15B] flex items-center justify-center">
                  <CalendarCheck2 className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  Online Appointment Booking
                </h3>
                <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
                  A clean booking page and QR code customers can open directly to schedule appointments without back-and-forth messaging.
                </p>
              </div>

              <div className="p-6 rounded-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] space-y-3 transition-transform duration-200 hover:-translate-y-0.5">
                <div className="w-10 h-10 rounded-lg bg-[#046A38]/10 text-[#046A38] dark:bg-[#C6A15B]/15 dark:text-[#C6A15B] flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  Customer &amp; Staff Clarity
                </h3>
                <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
                  Keep staff working hours, service catalogs, and repeat client histories organized with conflict protection.
                </p>
              </div>

              <div className="p-6 rounded-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] space-y-3 transition-transform duration-200 hover:-translate-y-0.5">
                <div className="w-10 h-10 rounded-lg bg-[#046A38]/10 text-[#046A38] dark:bg-[#C6A15B]/15 dark:text-[#C6A15B] flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  Everyday Business Operations
                </h3>
                <p className="text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed">
                  Transparent plans starting with a free trial and zero booking commissions, built for growing teams.
                </p>
              </div>
            </div>
          </section>

          {/* Explore & Support CTA */}
          <section className="p-8 sm:p-10 rounded-2xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] text-center space-y-5">
            <h2 className="font-display text-2xl font-semibold text-[#202923] dark:text-[#F2F4F2]">
              Explore VISRO SLOT for your business
            </h2>
            <p className="text-sm sm:text-base text-[#66736A] dark:text-[#A6B5AD] max-w-xl mx-auto leading-relaxed">
              Review platform features, compare plans, or contact our team for onboarding help.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Link
                href="/pricing"
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-[10px] bg-[#046A38] text-white hover:bg-[#034D2B] transition-colors text-sm font-medium"
              >
                <span>View Pricing</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/features"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-[#F8FAF8] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] border border-[#E8EDE9] dark:border-[#22322D] hover:border-[#046A38]/40 transition-colors text-sm font-medium"
              >
                <span>Explore Features</span>
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-[#F8FAF8] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] border border-[#E8EDE9] dark:border-[#22322D] hover:border-[#046A38]/40 transition-colors text-sm font-medium"
              >
                <Mail className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
                <span>Contact Us</span>
              </Link>
              <a
                href="mailto:support@visroslot.com"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-[#F8FAF8] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] border border-[#E8EDE9] dark:border-[#22322D] hover:border-[#046A38]/40 transition-colors text-sm font-medium tabular-nums"
              >
                <Phone className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
                <span>support@visroslot.com</span>
              </a>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
