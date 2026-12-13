import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/book/"],
        disallow: ["/app/", "/admin/", "/super-admin/", "/api/", "/auth/"],
      },
    ],
    sitemap: "https://visroslot.com/sitemap.xml",
    host: "https://visroslot.com",
  };
}
