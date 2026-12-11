import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { collections, connect } from "@/lib/db";
import { POLICY_PAGES, canonical } from "@/lib/seo";
import { authorsDirectory } from "@/lib/follows";
import { RELEASED, fetchSectionTree, fetchSeries } from "@/lib/queries";
import { DISCOVERY_PAGES } from "@/lib/taxonomy";
import { articleSourceVersion } from "@/lib/articleTranslations";
import { ENABLED_LANGUAGES } from "@/lib/languages";

// Public static destinations that aren't content items: desk directory,
// newsletters, markets, archive and the subscription page.
const STATIC_ROUTES: { path: string; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"]; priority: number }[] = [
  { path: "/", changeFrequency: "hourly", priority: 1 },
  { path: "/author", changeFrequency: "weekly", priority: 0.6 },
  { path: "/newsletters", changeFrequency: "weekly", priority: 0.6 },
  { path: "/markets", changeFrequency: "daily", priority: 0.5 },
  { path: "/archive", changeFrequency: "daily", priority: 0.5 },
  { path: "/editors-picks", changeFrequency: "daily", priority: 0.5 },
  { path: "/subscribe", changeFrequency: "monthly", priority: 0.4 },
];

// Google allows 50k URLs per sitemap; the most recent stories matter most, so
// the listing is capped well under the limit rather than chunked today.
const ARTICLE_LIMIT = 2000;

// Every public, indexable URL: desks, articles, authors, newsletters, the
// information pages and the static routes above. Drafts, scheduled stories,
// account/admin pages and search results never appear here.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: canonical(route.path),
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  try {
    await connect();
    const [tree, articles, authors, series] = await Promise.all([
      fetchSectionTree(),
      collections.articles
        .find(
          // Members-first embargo — early-access stories are indexed from
          // their public release instant, never before.
          { publishedAt: { $lte: new Date() }, $and: [RELEASED()] },
          {
            projection: {
              slug: 1, publishedAt: 1, updatedAt: 1, title: 1, dek: 1, lead: 1,
              summary: 1, body: 1, seo: 1, seoTitle: 1, seoDescription: 1,
              poll: 1, quiz: 1, image: 1, imageAlt: 1, imageCaption: 1,
              images: 1, imageCaptions: 1, pullQuote: 1,
            },
          },
        )
        .sort({ publishedAt: -1 })
        .limit(ARTICLE_LIMIT)
        .toArray(),
      authorsDirectory({ per: 200 }).then((result) => result.authors).catch(() => []),
      fetchSeries().catch(() => []),
    ]);
    const translations = await collections.articleTranslations
      .find({
        articleId: { $in: articles.map((article) => article._id) },
        language: { $in: ENABLED_LANGUAGES.filter((language) => language.code !== "en").map((language) => language.code) },
        status: "published",
      })
      .toArray();
    const articlesById = new Map(articles.map((article) => [String(article._id), article]));
    const translationsByArticle = new Map<string, Map<string, string>>();
    for (const translation of translations) {
      const source = articlesById.get(String(translation.articleId));
      if (!source || translation.sourceVersion !== articleSourceVersion(source)) continue;
      const languages = translationsByArticle.get(String(translation.articleId)) ?? new Map<string, string>();
      languages.set(translation.language, canonical(`/${translation.language}/india/${source.slug}`));
      translationsByArticle.set(String(translation.articleId), languages);
    }

    // Discovery destinations — the stable editorial surfaces that aggregate
    // by article type and engagement rather than forming new desks.
    for (const page of Object.values(DISCOVERY_PAGES)) {
      entries.push({
        url: canonical(`/${page.slug}`),
        changeFrequency: "hourly",
        priority: 0.6,
      });
    }

    for (const section of tree) {
      entries.push({
        url: canonical(`/${section.slug}`),
        changeFrequency: "hourly",
        priority: 0.8,
      });
      for (const sub of section.children ?? []) {
        entries.push({
          url: canonical(`/${section.slug}/${sub.slug}`),
          changeFrequency: "hourly",
          priority: 0.6,
        });
      }
    }

    for (const article of articles) {
      const modified = article.updatedAt ?? article.publishedAt;
      const englishUrl = canonical(`/article/${article.slug}`);
      const localizedUrls = translationsByArticle.get(String(article._id));
      const alternateLanguages = localizedUrls
        ? { en: englishUrl, "x-default": englishUrl, ...Object.fromEntries(localizedUrls) }
        : undefined;
      entries.push({
        url: englishUrl,
        lastModified: modified instanceof Date ? modified : new Date(modified),
        changeFrequency: "daily",
        priority: 0.7,
        ...(alternateLanguages ? { alternates: { languages: alternateLanguages } } : {}),
      });
      if (localizedUrls) {
        for (const [language, url] of localizedUrls) {
          entries.push({
            url,
            lastModified: modified instanceof Date ? modified : new Date(modified),
            changeFrequency: "daily",
            priority: 0.7,
            alternates: {
              languages: alternateLanguages ?? { en: englishUrl, "x-default": englishUrl },
            },
          });
        }
      }
    }

    for (const author of authors) {
      entries.push({
        url: canonical(`/author/${author.slug}`),
        changeFrequency: "weekly",
        priority: 0.5,
      });
    }

    for (const row of series) {
      entries.push({
        url: canonical(`/series/${row.slug}`),
        changeFrequency: "daily",
        priority: 0.5,
      });
    }
  } catch {
    // An unreachable database shouldn't take the sitemap down with it — the
    // static routes still return.
  }

  for (const page of POLICY_PAGES) {
    entries.push({
      url: canonical(page.path),
      changeFrequency: "monthly",
      priority: 0.3,
    });
  }

  return entries;
}
