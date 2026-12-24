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
        ],
      },
    ],
    sitemap: "https://goodmorningindian.com/sitemap.xml",
  };
}
