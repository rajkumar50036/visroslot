import type { Metadata } from "next";
import LandingHomeClient from "@/components/landing/LandingHomeClient";

export const metadata: Metadata = {
  title: {
    absolute: "VISROSLOT – Online Appointment Booking & Business Automation Software",
  },
  description:
    "VISROSLOT helps local service businesses manage appointments, online bookings, customer scheduling and business operations with an easy-to-use appointment booking platform.",
  keywords: [
    "VISROSLOT",
    "Visroslot Software",
    "VISROSLOT SaaS",
    "VISROSLOT India",
    "Appointment Booking Software",
    "Online Appointment Booking Software",
    "Online Appointment Scheduling Software",
    "Appointment Booking System",
    "Appointment Management System",
    "Business Automation Software",
    "Small Business Management Software",
    "Automated Appointment Scheduling",
    "Salon Appointment Booking Software",
    "Spa Booking Software",
    "Clinic Appointment Software",
    "Doctor Appointment Booking Software",
    "Beauty Parlour Booking Software",
    "Service Business Booking Software",
    "Appointment Booking Software India",
    "Online Booking Software India",
    "SaaS Software for Small Businesses India",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "https://visroslot.com/",
    siteName: "VISROSLOT",
    title: "VISROSLOT – Online Appointment Booking & Business Automation Software",
    description:
      "VISROSLOT helps local service businesses manage appointments, online bookings, customer scheduling and business operations with an easy-to-use appointment booking platform.",
    images: [
      {
        url: "/assets/visroslot-logo-full.png",
        width: 1200,
        height: 630,
        alt: "VISROSLOT — Online Appointment Booking & Business Automation Software",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "VISROSLOT – Online Appointment Booking & Business Automation Software",
    description:
      "VISROSLOT helps local service businesses manage appointments, online bookings, customer scheduling and business operations with an easy-to-use appointment booking platform.",
    images: ["/assets/visroslot-logo-full.png"],
  },
};

export default function VisroSlotLandingPage() {
  return <LandingHomeClient />;
}
