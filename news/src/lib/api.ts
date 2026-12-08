import { connection } from "next/server";
import type { MarketRange } from "./markets";
import {
  fetchAdminCategories,
  fetchArticle,
  fetchArticles,
  fetchCategoryArticles,
  fetchCategoryPath,
  fetchEditableArticle,
  fetchEditorsPicks,
  fetchEdition,
  fetchHome,
  fetchMarketDetail,
  fetchMarketViews,
  fetchMarkets,
  fetchNavSections,
  fetchSavedSlugs,
  fetchSectionBundle,
  fetchSections,
  fetchSectionTree,
  fetchTicker,
} from "./queries";

export type Section = {
  slug: string;
  name: string;
  blurb: string;
  // Set for categories stored in Mongo; absent in a few legacy call sites.
  id?: string;
  parentId?: string | null;
  parentSlug?: string;
  order?: number;
  active?: boolean;
  showInNav?: boolean;
  featured?: boolean;
  seoTitle?: string;
  seoDescription?: string;
  children?: Section[];
  // Admin dashboard only: stories filed under this category.
  articleCount?: number;
};

export type Article = {
  slug: string;
  section: string;
  sectionName: string;
  // Set when the story is filed under a subsection.
  subsection?: string;
  subsectionName?: string;
  title: string;
  dek: string;
  author: string;
  city: string;
  image: string;
  // Meaningful alt text for the featured image when the desk provided one.
  imageAlt?: string;
  publishedAt: string;
  publishedTime: string;
  updatedAt?: string;
  updatedTime?: string;
  ago: string;
  readMinutes: number;
  reads: number;
  status?: "published" | "scheduled";
  body?: string[];
  breaking?: boolean;
  seo?: { title?: string; description?: string };
  sources?: { label: string; url: string }[];
  authorRole?: string;
  authorBio?: string;
  caption?: string;
  tags?: string[];
  // Everyone credited on the byline (full article views only): primary writer
  // first, then co-authors — each with their public /author slug.
  credits?: { name: string; slug: string }[];
  // Editorial flags surfaced to layout blocks.
  featured?: boolean;
  premium?: boolean;
  // Mid-story pull quote: a string is the author's line, false hides it, and
  // absent falls back to an automatic pick from the story.
  pullQuote?: string | false;
  photoCount?: number;
};

export type Weather = {
  city: string;
  temperature: string;
  summary: string;
  forecast: { date: string; high: number; low: number; condition: string; chanceOfRain: number }[];
  alerts: { headline: string; severity: string }[];
};

export type Edition = {
  name: string;
  date: string;
  updated: string;
  stories: number;
  weather: Weather | null;
  market: { name: string; change: number; value?: string } | null;
};

export type TickerItem = { slug: string; title: string; time: string };

export type EditableArticle = {
  slug: string;
  title: string;
  dek: string;
  lead: string;
  body: string[];
  section: string;
  subsection?: string;
  author: string;
  city: string;
  tags: string[];
  sources: { label: string; url: string }[];
  related: { slug: string; title: string; sectionName: string }[];
  seo: { title?: string; description?: string };
  breaking: boolean;
  premium: boolean;
  pullQuote?: string | false;
  image: string | null;
  imageAlt?: string;
  notify?: import("./notifications/types").NotifyOnPublish;
  coAuthors?: string[];
};

export type CategoryPage = {
  section: Section;
  subsection?: Section;
  total: number;
  articles: Article[];
};

export type Market = { name: string; value: string; change: number };

export type MarketView = Market & {
  slug: string;
  commodity: boolean;
  currency: string;
  points: { t: number; c: number }[];
};

export type MarketDetail = {
  name: string;
  slug: string;
  symbol: string;
  commodity: boolean;
  currency: string;
  price: number;
  delta: number;
  change: number;
  previousClose: number;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  week52High: number | null;
  week52Low: number | null;
  updated: number;
  range: MarketRange;
  points: { t: number; c: number; v: number | null }[];
  inrRate: number | null;
};

export type HomeData = {
  lead: Article | undefined;
  briefs: Article[];
  top: Article[];
  across: Article[];
  desks: { section: Section; feature: Article; list: Article[] }[];
  mostRead: Article[];
  markets: Market[];
  opinion: Article[];
  pictures: Article[];
};

// Returns null when the database is unreachable or the query fails.
// The real error is logged so Vercel/runtime logs show the actual cause —
// the Offline screen alone makes Mongo failures look like API outages.
async function get<T>(run: () => Promise<T>): Promise<T | null> {
  await connection();
  try {
    return await run();
  } catch (error) {
    console.error("[news] content query failed:", error);
    return null;
  }
}

export const getSections = () => get(fetchSections);
export const getNavSections = () => get(fetchNavSections);
export const getSectionTree = () => get(fetchSectionTree);
export const getCategoryPath = (sectionSlug: string, subsectionSlug?: string) =>
  get(() => fetchCategoryPath(sectionSlug, subsectionSlug));
export const getCategoryArticles = (params: {
  sectionSlug: string;
  subsectionSlug?: string;
  limit?: number;
  offset?: number;
}) => get(() => fetchCategoryArticles(params));
export const getAdminCategories = () => get(fetchAdminCategories);
export const getEdition = () => get(fetchEdition);
export const getTicker = () => get(fetchTicker);
export const getMarkets = () => get(fetchMarkets);
export const getMarketViews = () => get(fetchMarketViews);
export const getMarketDetail = (slug: string, range: MarketRange) => get(() => fetchMarketDetail(slug, range));
export const getHome = () => get(fetchHome);
export const getSectionBundle = (params: {
  sectionSlug: string;
  subsectionSlug?: string;
  page?: number;
}) => get(() => fetchSectionBundle(params));
export const getEditorsPicks = () => get(fetchEditorsPicks);
export const getSavedSlugs = (userId: string, slugs: string[]) =>
  get(() => fetchSavedSlugs(userId, slugs));

// A single story must not 404 on a transient backend failure: `get()` swallows
// errors for list endpoints, but here a Mongo hiccup would render the
// not-found page for a real article. Errors propagate so the runtime serves an
// error state (retryable), while a genuinely missing slug still returns null.
export async function getArticle(
  slug: string,
  viewer?: { id?: string; role?: string; desks?: string[] },
) {
  await connection();
  return fetchArticle(slug, viewer);
}
export const getEditableArticle = (slug: string, userId: string) => get(() => fetchEditableArticle(slug, userId));

export function getArticles(params: {
  section?: string;
  subsection?: string;
  q?: string;
  limit?: number;
  offset?: number;
  olderThanDays?: number;
  newerThanDays?: number;
}) {
  return get(() => fetchArticles(params));
}
