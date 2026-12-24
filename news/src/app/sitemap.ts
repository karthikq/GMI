import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { authorsDirectory } from "@/lib/follows";
import { fetchSectionTree } from "@/lib/queries";
import { qualifyingPublishedArticles } from "@/lib/seoQuality";

const TRUST_PAGES = [
  "/",
  "/about-us",
  "/contact-us",
  "/privacy-policy",
  "/terms-and-conditions",
  "/disclaimer",
  "/editorial-policy",
] as const;
const SITE_URL = "https://goodmorningindian.com";
const absolute = (path: string) => `${SITE_URL}${path}`;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const [articles, tree, authorResult] = await Promise.all([
    qualifyingPublishedArticles(),
    fetchSectionTree(),
    authorsDirectory({ page: 1, per: 48, sort: "name" }),
  ]);

  const entries: MetadataRoute.Sitemap = TRUST_PAGES.map((path) => ({
    url: absolute(path),
  }));

  for (const article of articles) {
    const lastModified = article.updatedAt ?? article.publishedAt;
    entries.push({
      url: absolute(`/article/${article.slug}`),
      ...(lastModified ? { lastModified } : {}),
    });
  }

  const categoryCounts = new Map<string, number>();
  const subsectionCounts = new Map<string, number>();
  for (const article of articles) {
    if (article.section) {
      categoryCounts.set(article.section, (categoryCounts.get(article.section) ?? 0) + 1);
    }
    if (article.subsectionId) {
      subsectionCounts.set(
        String(article.subsectionId),
        (subsectionCounts.get(String(article.subsectionId)) ?? 0) + 1,
      );
    } else if (article.subsection) {
      subsectionCounts.set(
        `${article.section}/${article.subsection}`,
        (subsectionCounts.get(`${article.section}/${article.subsection}`) ?? 0) + 1,
      );
    }
  }

  for (const section of tree) {
    if ((categoryCounts.get(section.slug) ?? 0) >= 5) {
      entries.push({ url: absolute(`/${section.slug}`) });
    }
    for (const subsection of section.children ?? []) {
      const count =
        subsectionCounts.get(subsection.id ?? "") ??
        subsectionCounts.get(`${section.slug}/${subsection.slug}`) ??
        0;
      if (count >= 5) {
        entries.push({ url: absolute(`/${section.slug}/${subsection.slug}`) });
      }
    }
  }

  const authorCounts = new Map<string, number>();
  for (const article of articles) {
    const ids = [
      ...(article.authorId ? [article.authorId] : []),
      ...(article.authorIds ?? []),
    ];
    for (const id of new Set(ids)) {
      authorCounts.set(id, (authorCounts.get(id) ?? 0) + 1);
    }
  }

  const authorPages = [...authorResult.authors];
  for (let page = 2; page <= authorResult.pages; page += 1) {
    const result = await authorsDirectory({ page, per: 48, sort: "name" });
    authorPages.push(...result.authors);
  }
  for (const author of authorPages) {
    if ((authorCounts.get(author.userId) ?? 0) >= 5) {
      entries.push({ url: absolute(`/author/${author.slug}`) });
    }
  }

  return entries;
}
