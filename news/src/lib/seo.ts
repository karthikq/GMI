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
  const fallback =
    process.env.NODE_ENV === "production"
      ? "https://goodmorningindian.com"
      : "http://localhost:3000";
  return (process.env.SITE_URL ?? fallback).replace(/\/+$/, "");
}

// Absolute canonical URL for a site-relative path ("/culture", "/article/x").
export function canonical(path = "/"): string {
  const clean = path === "/" ? "/" : `/${path.replace(/^\/+|\/+$/g, "")}`;
  return `${siteUrl()}${clean}`;
}

export function topicSlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

// Serialises JSON-LD safely for an inline <script>: escaping "<" prevents a
// `</script>` breakout no matter what the data contains.
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function escapeXml(value: unknown): string {
  return String(value ?? "").replace(/[<>&'"]/g, (character) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[character]!,
  );
}

export function renderSitemapUrlSet(entries: { url: string; lastModified?: Date | string }[]): string {
  const rows = entries
    .map(({ url, lastModified }) => `  <url>
    <loc>${escapeXml(url)}</loc>${lastModified ? `
    <lastmod>${escapeXml(new Date(lastModified).toISOString())}</lastmod>` : ""}
  </url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows}
</urlset>`;
}

export function renderSitemapIndex(urls: string[]): string {
  const rows = urls.map((url) => `  <sitemap>
    <loc>${escapeXml(url)}</loc>
  </sitemap>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows}
</sitemapindex>`;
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
  { path: "/ownership-disclosure", title: "Ownership disclosure" },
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
  image?: string | null;
  noindex?: boolean;
}): Metadata {
  const url = canonical(options.path ?? "/");
  const image = options.image === undefined ? canonical("/logo.png") : options.image;
  const robots = {
    index: !options.noindex,
    follow: true,
    googleBot: {
      index: !options.noindex,
      follow: true,
      "max-image-preview": "large" as const,
    },
  };
  return {
    title: options.title,
    description: options.description,
    alternates: { canonical: url },
    robots,
    openGraph: {
      title: options.title,
      description: options.description,
      url,
      type: options.type ?? "website",
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      ...(image ? { images: [image] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: options.title,
      description: options.description,
      ...(image ? { images: [image] } : {}),
    },
  };
}
