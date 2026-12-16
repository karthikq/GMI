import { connection } from "next/server";
import { collections, connect } from "@/lib/db";
import { canonical, renderSitemapUrlSet } from "@/lib/seo";
import { sitemapResponse } from "@/lib/sitemaps";

export async function GET() {
  await connection();
  await connect();
  const stories = await collections.webStories
    .find({ status: "published" }, { projection: { slug: 1, modifiedAt: 1, publishedAt: 1 } })
    .sort({ publishedAt: -1 })
    .toArray();
  return sitemapResponse(renderSitemapUrlSet(stories
    .filter((story) => typeof story.slug === "string")
    .map((story) => ({
      url: canonical(`/web-stories/${story.slug}`),
      lastModified: story.modifiedAt ?? story.publishedAt,
    }))));
}
