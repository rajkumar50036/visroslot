import type { Metadata } from "next";
import LandingHomeClient from "@/components/landing/LandingHomeClient";

export const metadata: Metadata = {
  title: {
    absolute: "VISRO SLOT – Online Appointment Booking & Business Management",
  },
  description:
    "Simplify appointment scheduling with VISRO SLOT. Manage bookings, customers, staff, and business operations with an easy online appointment booking platform.",
  keywords: [
    "online appointment booking",
    "appointment scheduling software",
    "business management software",
    "customer booking system",
    "staff management",
    "online booking platform",
    "appointment management SaaS",
    "VISRO SLOT",
    "VisroSlot",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "https://visroslot.com/",
    siteName: "VISRO SLOT",
    title: "VISRO SLOT – Online Appointment Booking & Business Management",
    description:
      "Simplify appointment scheduling with VISRO SLOT. Manage bookings, customers, staff, and business operations with an easy online appointment booking platform.",
    images: [
      {
        url: "/assets/visroslot-logo-full.png",
        width: 1200,
        height: 630,
        alt: "VISRO SLOT Platform Banner",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "VISRO SLOT – Online Appointment Booking & Business Management",
    description:
      "Simplify appointment scheduling with VISRO SLOT. Manage bookings, customers, staff, and business operations with an easy online appointment booking platform.",
    images: ["/assets/visroslot-logo-full.png"],
  },
};

export default function VisroSlotLandingPage() {
  return <LandingHomeClient />;
}
