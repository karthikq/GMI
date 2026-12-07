import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

// Account, admin and machine routes are kept out of the crawl — they are
// protected by auth anyway; this only preserves crawler budget. Public desks,
// articles, authors and policy pages stay fully crawlable, including the
// assets Googlebot needs to render them.
const DISALLOWED = [
  "/admin",
  "/api/",
  "/profile",
  "/following",
  "/notifications",
  "/analytics",
  "/write",
  "/article/*/edit",
  "/signin",
  "/subscribe/checkout",
  "/edition/",
  "/unsubscribe",
  "/search",
  "/feed",
  "/engage/",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: DISALLOWED,
      },
    ],
    sitemap: [`${siteUrl()}/sitemap.xml`, `${siteUrl()}/news-sitemap.xml`],
  };
}
