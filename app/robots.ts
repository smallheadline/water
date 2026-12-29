import type { MetadataRoute } from "next";
import { origin } from "../lib/urls";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      disallow: origin ? ["/api/", "/offline.html"] : ["/"],
    },
    ...(origin ? { sitemap: origin + "/sitemap.xml" } : {}),
  };
}
