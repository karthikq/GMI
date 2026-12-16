import { connection } from "next/server";
import { collections, connect } from "@/lib/db";
import { PUBLISHED, RELEASED } from "@/lib/queries";
import { SITE_NAME, canonical, escapeXml } from "@/lib/seo";
import { sitemapResponse } from "@/lib/sitemaps";

// Google News sitemap: only articles published in the last 48 hours are
// eligible, capped at Google's 1000-URL limit. Drafts, scheduled stories and
// unreleased early-access stories are excluded by the publication filters.
const WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const LIMIT = 1000;

export async function GET() {
  await connection();
  await connect();
  const since = new Date(Date.now() - WINDOW_MS);
  const articles = (await collections.articles
    .find(
      {
        ...PUBLISHED(),
        publishedAt: { $gte: since, $lte: new Date() },
        $and: [RELEASED()],
      },
      { projection: { slug: 1, title: 1, publishedAt: 1 } },
    )
    .sort({ publishedAt: -1 })
    .limit(LIMIT)
    .toArray()) as unknown as { slug: string; title: string; publishedAt: Date }[];

  const items = articles
    .map(
      (article) => `  <url>
    <loc>${escapeXml(canonical(`/article/${article.slug}`))}</loc>
    <news:news>
      <news:publication>
        <news:name>${escapeXml(SITE_NAME)}</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${new Date(article.publishedAt).toISOString()}</news:publication_date>
      <news:title>${escapeXml(article.title)}</news:title>
    </news:news>
  </url>`,
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${items}
</urlset>`;

  return sitemapResponse(xml);
}
