import { connection } from "next/server";
import { canonical, renderSitemapIndex } from "@/lib/seo";
import { articleSitemapIndexUrls, sitemapResponse } from "@/lib/sitemaps";

export async function GET() {
  await connection();
  const articleSitemaps = await articleSitemapIndexUrls();
  return sitemapResponse(
    renderSitemapIndex([
      ...articleSitemaps,
      canonical("/sections-sitemap.xml"),
      canonical("/authors-sitemap.xml"),
      canonical("/pages-sitemap.xml"),
      canonical("/news-sitemap.xml"),
      canonical("/web-stories-sitemap.xml"),
    ]),
  );
}
