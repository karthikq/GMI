import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { collections, connect } from "@/lib/db";
import { PUBLISHED, RELEASED } from "@/lib/queries";

const TRUST_PAGES = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/about", changeFrequency: "monthly", priority: 0.5 },
  { path: "/contact", changeFrequency: "monthly", priority: 0.5 },
  { path: "/privacy-policy", changeFrequency: "yearly", priority: 0.3, lastModified: new Date("2026-12-24") },
  { path: "/terms", changeFrequency: "yearly", priority: 0.3, lastModified: new Date("2026-12-07") },
  { path: "/disclaimer", changeFrequency: "yearly", priority: 0.3, lastModified: new Date("2026-12-24") },
] as const;
const SITE_URL = "https://goodmorningindian.com";
const absolute = (path: string) => `${SITE_URL}${path}`;

function dateValue(value: unknown): Date | undefined {
  if (!(value instanceof Date) && typeof value !== "string" && typeof value !== "number") {
    return undefined;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  await connect();
  const [articles, categories] = await Promise.all([
    collections.articles
      .find(
        {
          ...PUBLISHED(),
          $and: [
            RELEASED(),
            {
              $or: [
                { "review.status": { $exists: false } },
                { "review.status": "published" },
              ],
            },
          ],
          noindex: { $ne: true },
        },
        { projection: { slug: 1, updatedAt: 1, publishedAt: 1 } },
      )
      .toArray(),
    collections.sections
      .find(
        { active: { $ne: false }, archived: { $ne: true } },
        { projection: { slug: 1, parent: 1, updatedAt: 1, createdAt: 1 } },
      )
      .sort({ order: 1 })
      .toArray(),
  ]);

  const entries: MetadataRoute.Sitemap = TRUST_PAGES.map((page) => ({
    url: absolute(page.path),
    changeFrequency: page.changeFrequency,
    priority: page.priority,
    ...("lastModified" in page ? { lastModified: page.lastModified } : {}),
  }));

  for (const article of articles) {
    const lastModified = dateValue(article.updatedAt) ?? dateValue(article.publishedAt);
    if (typeof article.slug !== "string" || !article.slug) continue;
    entries.push({
      url: absolute(`/article/${article.slug}`),
      changeFrequency: "daily",
      priority: 0.8,
      ...(lastModified ? { lastModified } : {}),
    });
  }

  const sectionSlugs = new Map<string, string>();
  for (const category of categories) {
    if (!category.parent && typeof category.slug === "string" && category.slug) {
      sectionSlugs.set(String(category._id), category.slug);
    }
  }
  for (const category of categories) {
    if (typeof category.slug !== "string" || !category.slug) continue;
    const parentId = category.parent ? String(category.parent) : undefined;
    const parentSlug = parentId ? sectionSlugs.get(parentId) : undefined;
    if (parentId && !parentSlug) continue;
    const path = parentSlug ? `/${parentSlug}/${category.slug}` : `/${category.slug}`;
    const lastModified = dateValue(category.updatedAt) ?? dateValue(category.createdAt);
    entries.push({
      url: absolute(path),
      changeFrequency: "daily",
      priority: 0.7,
      ...(lastModified ? { lastModified } : {}),
    });
  }

  return entries;
}
