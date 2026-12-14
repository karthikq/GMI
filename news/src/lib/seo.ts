import type { Metadata } from "next";

// Central SEO configuration — every canonical, sitemap entry, JSON-LD url and
// social card resolves against these values.
export const SITE_NAME = "Good Morning Indian";
export const SITE_TAGLINE = "World · Business · Culture — Reported with care";
export const SITE_DESCRIPTION =
  "Good Morning Indian is an independent daily covering world, business, technology and culture — reported with care.";
export const SITE_LOCALE = "en_IN";

// SITE_URL must point at the production origin (https://goodmorningindian.com).
// The localhost fallback keeps development working but must never reach
// production — canonicals, sitemaps and JSON-LD would all point at localhost.
export function siteUrl(): string {
  return (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

// Absolute canonical URL for a site-relative path ("/culture", "/article/x").
export function canonical(path = "/"): string {
  const clean = path === "/" ? "/" : `/${path.replace(/^\/+|\/+$/g, "")}`;
  return `${siteUrl()}${clean}`;
}

// Serialises JSON-LD safely for an inline <script>: escaping "<" prevents a
// `</script>` breakout no matter what the data contains.
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

// Publisher block shared by NewsArticle, WebSite and Organization JSON-LD.
export function publisherJsonLd() {
  return {
    "@type": "NewsMediaOrganization" as const,
    "@id": `${siteUrl()}/#organization`,
    name: SITE_NAME,
    url: siteUrl(),
    logo: { "@type": "ImageObject" as const, url: canonical("/logo.png") },
  };
}

// Public legal + information pages — single source for the sitemap, the HTML
// sitemap and the footer.
export const POLICY_PAGES: { path: string; title: string }[] = [
  { path: "/about-us", title: "About us" },
  { path: "/contact-us", title: "Contact us" },
  { path: "/editorial-policy", title: "Editorial policy" },
  { path: "/fact-checking-policy", title: "Fact-checking policy" },
  { path: "/corrections-policy", title: "Corrections policy" },
  { path: "/privacy-policy", title: "Privacy policy" },
  { path: "/cookie-policy", title: "Cookie policy" },
  { path: "/terms-and-conditions", title: "Terms and conditions" },
  { path: "/refund-policy", title: "Refund and cancellation policy" },
  { path: "/disclaimer", title: "Disclaimer" },
  { path: "/sitemap", title: "Sitemap" },
];

// Builds a complete Metadata object: title, description, canonical, Open Graph
// and Twitter card. Pages pass a site-relative path; the helper resolves it
// against SITE_URL so canonicals can never point at localhost by accident.
export function pageMeta(options: {
  title: string;
  description: string;
  path?: string;
  type?: "website" | "article" | "profile";
  image?: string;
  noindex?: boolean;
}): Metadata {
  const url = canonical(options.path ?? "/");
  const image = options.image ?? canonical("/logo.png");
  return {
    title: options.title,
    description: options.description,
    alternates: { canonical: url },
    openGraph: {
      title: options.title,
      description: options.description,
      url,
      type: options.type ?? "website",
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: options.title,
      description: options.description,
      images: [image],
    },
    ...(options.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}
