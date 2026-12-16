import { connection } from "next/server";
import { renderSitemapIndex } from "@/lib/seo";
import { articleSitemapIndexUrls, sitemapResponse } from "@/lib/sitemaps";

export async function GET() {
  await connection();
  return sitemapResponse(renderSitemapIndex(await articleSitemapIndexUrls()));
}
