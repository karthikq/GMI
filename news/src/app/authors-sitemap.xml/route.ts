import { connection } from "next/server";
import { renderSitemapUrlSet } from "@/lib/seo";
import { authorSitemapEntries, sitemapResponse } from "@/lib/sitemaps";

export async function GET() {
  await connection();
  return sitemapResponse(renderSitemapUrlSet(await authorSitemapEntries()));
}
