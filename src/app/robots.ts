import type { MetadataRoute } from "next";

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "https://visroslot.pages.dev";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/super-admin/",
          "/app/",
          "/dashboard/",
          "/platform/",
          "/admin/",
          "/checkout",
          "/onboarding",
          "/profile",
          "/reset-password",
          "/forgot-password",
          "/verify-email",
          "/test",
        ],
      },
    ],
    sitemap: `${BASE_URL.replace(/\/+$/, "")}/sitemap.xml`,
    host: BASE_URL.replace(/\/+$/, ""),
  };
}
