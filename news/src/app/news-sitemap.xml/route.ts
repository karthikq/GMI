import { collections, connect } from "@/lib/db";
import { RELEASED } from "@/lib/queries";
import { SITE_NAME, canonical } from "@/lib/seo";

// Google News sitemap: only articles published in the last 48 hours are
// eligible, capped at Google's 1000-URL limit. Drafts and scheduled stories
// are excluded by the publishedAt window.
const WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const LIMIT = 1000;

const escapeXml = (value: string) =>
  value.replace(/[<>&'"]/g, (c) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!,
  );

export async function GET() {
  const since = new Date(Date.now() - WINDOW_MS);
  let articles: { slug: string; title: string; publishedAt: Date }[] = [];
  try {
    await connect();
    articles = (await collections.articles
      .find(
        // Members-first embargo — an early-access story enters the news
        // sitemap only at its public release instant.
        { publishedAt: { $gte: since, $lte: new Date() }, $and: [RELEASED()] },
        { projection: { slug: 1, title: 1, publishedAt: 1 } },
      )
      .sort({ publishedAt: -1 })
      .limit(LIMIT)
      .toArray()) as unknown as { slug: string; title: string; publishedAt: Date }[];
  } catch {
    // Database outage → an empty (but valid) sitemap rather than a 500.
  }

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

  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
