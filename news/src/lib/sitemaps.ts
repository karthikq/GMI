import { collections, connect } from "@/lib/db";
import { authorsDirectory } from "@/lib/follows";
import { RELEASED, fetchSectionTree, fetchSeries, PUBLISHED } from "@/lib/queries";
import { DISCOVERY_PAGES } from "@/lib/taxonomy";
import { POLICY_PAGES, canonical, topicSlug } from "@/lib/seo";

export const ARTICLE_SITEMAP_PAGE_SIZE = 45_000;

const STATIC_ROUTES = [
  "/",
  "/author",
  "/newsletters",
  "/markets",
  "/archive",
  "/editors-picks",
  "/web-stories",
  "/subscribe",
];

export const PUBLIC_ARTICLE_FILTER = {
  ...PUBLISHED(),
  $and: [RELEASED()],
};

export function sitemapResponse(xml: string): Response {
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, follow",
    },
  });
}

export async function sectionSitemapEntries(): Promise<{ url: string }[]> {
  const tree = await fetchSectionTree();
  return tree.flatMap((section) => [
    { url: canonical(`/${section.slug}`) },
    ...(section.children ?? []).map((subsection) => ({
      url: canonical(`/${section.slug}/${subsection.slug}`),
    })),
  ]);
}

export async function authorSitemapEntries(): Promise<{ url: string }[]> {
  const entries: { url: string }[] = [];
  let page = 1;
  let pages = 1;
  do {
    const result = await authorsDirectory({ page, per: 48, sort: "name" });
    pages = result.pages;
    entries.push(
      ...result.authors
        .filter((author) => author.articleCount > 0)
        .map((author) => ({ url: canonical(`/author/${author.slug}`) })),
    );
    page += 1;
  } while (page <= pages);
  return entries;
}

export async function publicTopicSlugs(): Promise<string[]> {
  await connect();
  const [tags, topics] = await Promise.all([
    collections.articles.distinct("tags", PUBLIC_ARTICLE_FILTER),
    collections.articles.distinct("topics", PUBLIC_ARTICLE_FILTER),
  ]);
  return [
    ...new Set(
      [...tags, ...topics]
        .filter((value): value is string => typeof value === "string")
        .map(topicSlug)
        .filter(Boolean),
    ),
  ].sort();
}

export async function pageSitemapEntries(): Promise<{ url: string }[]> {
  const [series, topics] = await Promise.all([fetchSeries(), publicTopicSlugs()]);
  const routes = new Set([
    ...STATIC_ROUTES,
    ...POLICY_PAGES.map((page) => page.path),
    ...Object.values(DISCOVERY_PAGES).map((page) => `/${page.slug}`),
    ...series.map((item) => `/series/${item.slug}`),
    ...topics.map((slug) => `/topic/${slug}`),
  ]);
  return [...routes].map((path) => ({ url: canonical(path) }));
}

export async function articleSitemapIndexUrls(): Promise<string[]> {
  await connect();
  const count = await collections.articles.countDocuments(PUBLIC_ARTICLE_FILTER);
  const pages = Math.max(1, Math.ceil(count / ARTICLE_SITEMAP_PAGE_SIZE));
  return Array.from({ length: pages }, (_, index) =>
    canonical(`/articles-sitemap/${index + 1}.xml`),
  );
}
