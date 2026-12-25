/** @format */

import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "Mediapartners-Google",
        allow: "/",
        disallow: ["/admin", "/api"],
      },
      {
        userAgent: [
          "Googlebot",
          "Google-Display-Ads-Bot",
          "AdsBot-Google",
          "Google-InspectionTool",
          "Bingbot",
          "Twitterbot",
          "facebookexternalhit",
          "LinkedInBot",
          "Slackbot-LinkExpanding",
          "Discordbot",
          "WhatsApp",
        ],
        allow: "/",
        disallow: ["/admin", "/api"],
      },
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/api"],
      },
    ],
    sitemap: "https://goodmorningindian.com/sitemap.xml",
  };
}
