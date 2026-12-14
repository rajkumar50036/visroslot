import type { Metadata } from "next";
import BusinessOwnerLandingClient from "@/components/landing/BusinessOwnerLandingClient";

export const metadata: Metadata = {
  title: "VISROSLOT for Businesses — Online Appointment Booking & Management",
  description:
    "Online appointment booking software, automated scheduling, dedicated booking links, QR codes, and business automation for salons, clinics, spas, and studios in India.",
  alternates: {
    canonical: "/for-businesses",
  },
};

export default function ForBusinessesPage() {
  return <BusinessOwnerLandingClient />;
}
