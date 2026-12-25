/** @format */

import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "Mediapartners-Google",
        allow: "/",
      },
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin/",
          "/api/",
          "/newsroom/",
          "/profile/",
          "/saved/",
          "/following/",
          "/billing/",
          "/search",
          "/signin",
          "/forgot-password",
          "/reset-password",
          "/verify-email",
          "/check-email",
          "/payment/status",
          "/subscribe/callback",
          "/unsubscribe",
          "/article/*/edit",
        ],
      },
    ],
    sitemap: "https://goodmorningindian.com/sitemap.xml",
  };
}
