import type { Metadata } from "next";
import { DiscoverMarketplaceClient } from "@/components/discovery/DiscoverMarketplaceClient";

export const metadata: Metadata = {
  title: "Discover Nearby Stores & Compare Prices",
  description:
    "Explore nearby registered salons, clinics, spas, and local service providers on VISROSLOT. Compare real service prices and book appointments.",
  alternates: {
    canonical: "https://visroslot.com/discover",
  },
  openGraph: {
    title: "Discover Nearby Stores & Compare Prices | VISROSLOT",
    description:
      "Explore nearby registered salons, clinics, spas, and local service providers on VISROSLOT. Compare real service prices and book appointments.",
    url: "https://visroslot.com/discover",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Discover Nearby Stores & Compare Prices | VISROSLOT",
    description:
      "Explore nearby registered salons, clinics, spas, and local service providers on VISROSLOT. Compare real service prices and book appointments.",
  },
};

export default function DiscoverPage() {
  return <DiscoverMarketplaceClient initialCategory="all" />;
}
