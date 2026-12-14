import type { Metadata } from "next";
import { DiscoverMarketplaceClient } from "@/components/discovery/DiscoverMarketplaceClient";
import { getCategoryLabel, normalizeCategorySlug } from "@/lib/discovery/geo";

export async function generateMetadata({
  params,
}: {
  params: { category: string };
}): Promise<Metadata> {
  const label = getCategoryLabel(params.category);
  return {
    title: `${label} Near You | VISROSLOT Discover`,
    description: `Browse verified ${label} stores near you, compare real service prices, check genuine customer reviews, and book available appointments on VISROSLOT.`,
  };
}

export default function DiscoverCategoryPage({
  params,
}: {
  params: { category: string };
}) {
  const slug = normalizeCategorySlug(params.category);
  return <DiscoverMarketplaceClient initialCategory={slug} />;
}
