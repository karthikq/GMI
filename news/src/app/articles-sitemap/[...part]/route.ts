import { connection } from "next/server";
import { collections, connect } from "@/lib/db";
import { canonical, renderSitemapUrlSet } from "@/lib/seo";
import { ARTICLE_SITEMAP_PAGE_SIZE, PUBLIC_ARTICLE_FILTER, sitemapResponse } from "@/lib/sitemaps";

type Props = { params: Promise<{ part: string[] }> };

export async function GET(_request: Request, { params }: Props) {
  await connection();
  const { part } = await params;
  if (part.length !== 1 || !part[0].endsWith(".xml")) {
    return new Response("Not found", { status: 404 });
  }
  const partNumber = Number(part[0].slice(0, -4));
  if (!Number.isSafeInteger(partNumber) || partNumber < 1) {
    return new Response("Not found", { status: 404 });
  }

  await connect();
  const articles = await collections.articles
    .find(PUBLIC_ARTICLE_FILTER, { projection: { slug: 1, publishedAt: 1, updatedAt: 1 } })
    .sort({ publishedAt: -1 })
    .skip((partNumber - 1) * ARTICLE_SITEMAP_PAGE_SIZE)
    .limit(ARTICLE_SITEMAP_PAGE_SIZE)
    .toArray();
  const entries = articles
    .filter((article) => typeof article.slug === "string" && article.slug)
    .map((article) => ({
      url: canonical(`/article/${article.slug}`),
      lastModified: article.updatedAt ?? article.publishedAt,
    }))
    .filter((article) => Number.isFinite(new Date(article.lastModified).getTime()));

  return sitemapResponse(renderSitemapUrlSet(entries));
}
