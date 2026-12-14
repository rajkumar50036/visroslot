import type { MetadataRoute } from "next";

const BASE_URL = "https://visroslot.com";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const routes = [
    { path: "/", priority: 1.0, changeFrequency: "daily" as const },
    { path: "/for-businesses", priority: 0.95, changeFrequency: "weekly" as const },
    { path: "/discover", priority: 0.95, changeFrequency: "daily" as const },
    { path: "/discover/salon", priority: 0.85, changeFrequency: "weekly" as const },
    { path: "/discover/clinic", priority: 0.85, changeFrequency: "weekly" as const },
    { path: "/discover/spa", priority: 0.85, changeFrequency: "weekly" as const },
    { path: "/discover/dental", priority: 0.8, changeFrequency: "weekly" as const },
    { path: "/features", priority: 0.9, changeFrequency: "weekly" as const },
    { path: "/pricing", priority: 0.9, changeFrequency: "weekly" as const },
    { path: "/how-it-works", priority: 0.85, changeFrequency: "weekly" as const },
    { path: "/solutions", priority: 0.85, changeFrequency: "weekly" as const },
    { path: "/about", priority: 0.8, changeFrequency: "monthly" as const },
    { path: "/founder/naitik-sharma", priority: 0.85, changeFrequency: "monthly" as const },
    { path: "/help", priority: 0.75, changeFrequency: "weekly" as const },
    { path: "/faq", priority: 0.75, changeFrequency: "weekly" as const },
    { path: "/privacy", priority: 0.4, changeFrequency: "monthly" as const },
    { path: "/terms", priority: 0.4, changeFrequency: "monthly" as const },
    { path: "/refund-policy", priority: 0.4, changeFrequency: "monthly" as const },
    { path: "/cancellation-policy", priority: 0.4, changeFrequency: "monthly" as const },
    { path: "/cookie-policy", priority: 0.4, changeFrequency: "monthly" as const },
  ];

  return routes.map((r) => ({
    url: `${BASE_URL}${r.path}`,
    lastModified: now,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));
}
