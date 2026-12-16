import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/"],
      },
    ],
    sitemap: [
      `${siteUrl()}/sitemap.xml`,
      `${siteUrl()}/news-sitemap.xml`,
      `${siteUrl()}/articles-sitemap.xml`,
      `${siteUrl()}/sections-sitemap.xml`,
      `${siteUrl()}/authors-sitemap.xml`,
      `${siteUrl()}/pages-sitemap.xml`,
    ],
  };
}
