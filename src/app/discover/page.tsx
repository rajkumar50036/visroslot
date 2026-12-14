import type { Metadata } from "next";
import { DiscoverMarketplaceClient } from "@/components/discovery/DiscoverMarketplaceClient";

export const metadata: Metadata = {
  title: "Discover Nearby Stores & Compare Prices | VISROSLOT",
  description:
    "Explore nearby verified salons, clinics, spas, and local service providers on VISROSLOT. Compare real service prices and book appointments.",
};

export default function DiscoverPage() {
  return <DiscoverMarketplaceClient initialCategory="all" />;
}
