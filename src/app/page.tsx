import type { Metadata } from "next";
import LandingHomeClient from "@/components/landing/LandingHomeClient";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

export default function VisroSlotLandingPage() {
  return <LandingHomeClient />;
}
