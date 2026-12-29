import { connection } from "next/server";
import { instrumentBySlug, type MarketRange } from "./markets";
import {
  isWatching,
  listAlerts,
  marketConstituents,
  marketDaily,
  performanceFromDaily,
  type InstrumentDetail,
} from "./marketData";
import {
  fetchAdminCategories,
  fetchAdminLocations,
  fetchArticle,
  fetchArticles,
  fetchCategoryArticles,
  fetchCategoryPath,
  fetchDiscovery,
  fetchEditableArticle,
  fetchEditorsPicks,
  fetchEdition,
  fetchHome,
  fetchLatestPage,
  fetchLocationOptions,
  fetchMarketAnalysis,
  fetchMarketDetail,
  fetchMarketNews,
  fetchMarketTrending,
  fetchMarketViews,
  fetchMarkets,
  fetchNavSections,
  fetchPageLayoutConfig,
  fetchSavedSlugs,
  fetchSectionBundle,
  fetchSections,
  fetchSectionTree,
  fetchSeries,
  fetchSeriesPage,
  fetchTicker,
  fetchTopicPage,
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
  // Header ordering — falls back to `order` when unset.
  navOrder?: number;
  // Mega-menu group ("news" | "money" | "tech-innovation" | "life-culture" |
  // "knowledge" | "explore") — unset sections land in an overflow group.
  navGroup?: string;
  // Subsection landing-page grouping — "topics" | "states" | "countries" |
  // "regions" | "cinema".
  group?: string;
  // Aggregating sibling subsection's id (South Cinema → kannada-cinema etc.).
  parentSubId?: string;
  active?: boolean;
  showInNav?: boolean;
  showInMegaMenu?: boolean;
  showOnHomepage?: boolean;
  showInFooter?: boolean;
  newsletter?: boolean;
  icon?: string;
  featured?: boolean;
  // Soft-deleted: hidden from every list but kept for stored references.
  archived?: boolean;
  seoTitle?: string;
  seoDescription?: string;
  children?: Section[];
  // Admin dashboard only: stories filed under this category.
  articleCount?: number;
  publishedCount?: number;
  draftCount?: number;
  subsectionCount?: number;
  newsletterSubs?: number;
};

export type Article = {
  id?: string;
  url?: string;
  slug: string;
  section: string;
  sectionName: string;
  // Editorial form ("news" default) + display label.
  articleType?: string;
  typeName?: string;
  sponsored?: boolean;
  commentsEnabled?: boolean;
  commentModeration?: "pre" | "post" | "inherit";
  commentCount?: number;
  topics?: string[];
  // Location names only — the full tagged set lives on the stored doc.
  locations?: string[];
  seriesSlug?: string;
  seriesName?: string;
  // Set when the story is filed under a subsection.
  subsection?: string;
  subsectionName?: string;
  title: string;
  // Optional editorial display headline (stored under seo.title); `title`
  // always remains the canonical/original source title.
  seoTitle?: string;
  dek: string;
  author: string;
  city: string;
  image: string;
  imageIsPlaceholder?: boolean;
  // Meaningful alt text for the featured image when the desk provided one.
  imageAlt?: string;
  imageCaption?: string;
  imageCredit?: string;
  publishedAt: string;
  publishedTime: string;
  updatedAt?: string;
  updatedTime?: string;
  ago: string;
  readMinutes: number;
  reads: number;
  status?: "published" | "scheduled";
  noindex?: boolean;
  body?: string[];
  breaking?: boolean;
  seo?: { title?: string; description?: string };
  sources?: { label: string; url: string }[];
  authorRole?: string;
  authorBio?: string;
  // Attribution model — registered authors get a public slug; desk bylines
  // get the desk's section URL; external authors are plain text unless an
  // editor supplied an explicit external profile URL.
  authorType?: "registered" | "external" | "desk";
  caption?: string;
  tags?: string[];
  // Everyone credited on the byline (full article views only): primary writer
  // first, then co-authors. `slug` → internal /author page; `url` → desk
  // section page or an explicit external profile URL; neither → plain text.
  credits?: {
    name: string;
    slug?: string;
    url?: string;
    kind?: "registered" | "external" | "desk";
  }[];
  // Editorial flags surfaced to layout blocks.
  featured?: boolean;
  premium?: boolean;
  // Mid-story pull quote: a string is the author's line, false hides it, and
  // absent falls back to an automatic pick from the story.
  pullQuote?: string | false;
  photoCount?: number;
  // Access tier + early-release window — see lib/entitlements.ts.
  accessLevel?: import("./entitlements").AccessLevel;
  earlyAccess?: { releaseAt: string };
  executiveSummary?: string;
  keyTakeaways?: string[];
  previewBlocks?: number;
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
  market: { name: string; change: number | null; value?: string; stale?: boolean } | null;
};

export type TickerItem = { slug: string; title: string; time: string; live?: boolean };

export type EditableArticle = {
  slug: string;
  publishedAt?: string;
  title: string;
  dek: string;
  lead: string;
  body: string[];
  section: string;
  subsection?: string;
  // Classification fields as the editor picks them — sections by slug,
  // subsections as {section, slug} pairs, locations as id picks.
  relatedSections?: string[];
  relatedSubsections?: { section: string; slug: string }[];
  articleType?: string;
  locations?: {
    countryId?: string;
    stateId?: string;
    cityId?: string;
    regionId?: string;
    district?: string;
  }[];
  topics?: string[];
  series?: string;
  sponsored?: boolean;
  commentsEnabled?: boolean;
  commentModeration?: "pre" | "post" | "inherit";
  commentCount?: number;
  author: string;
  // Attribution picks as the editor made them — the server re-derives the
  // byline and links on save; `author` is only a display fallback.
  authorType?: string;
  authorId?: string;
  externalAuthors?: { name: string; organisation?: string; profileUrl?: string }[];
  editorialDeskId?: string;
  editorialDeskSlug?: string;
  city: string;
  tags: string[];
  sources: { label: string; url: string }[];
  related: { slug: string; title: string; sectionName: string }[];
  seo: { title?: string; description?: string };
  breaking: boolean;
  premium: boolean;
  // Access tier, members-first window and deep-dive extras — the form edits
  // these as strings and the server re-validates on save.
  accessLevel?: string;
  earlyAccess?: {
    enabled: boolean;
    startAt?: string;
    releaseAt?: string;
    finalAccess?: string;
  };
  executiveSummary?: string;
  keyTakeaways?: string[];
  previewBlocks?: number;
  pullQuote?: string | false;
  image: string | null;
  imageAlt?: string;
  imageCaption?: string;
  imageCredit?: string;
  imageMeta?: import("./queries").ImageMeta | null;
  notify?: import("./notifications/types").NotifyOnPublish;
  coAuthors?: string[];
};

export type CategoryPage = {
  section: Section;
  subsection?: Section;
  total: number;
  articles: Article[];
};

export type Market = { name: string; value: string; change: number | null; stale?: boolean };

// The market shapes live beside the data service that produces them.
export type { MarketView } from "./marketData";
export type MarketDetail = InstrumentDetail;
export type {
  ConstituentBlock,
  ConstituentQuote,
  MarketAlertRow,
  PerformanceRow,
} from "./marketData";

export type HomeData = {
  lead: Article | undefined;
  briefs: Article[];
  // true when `briefs` fell back to recent stories (world desk was empty) —
  // the page renames the column "Latest news" and links /latest.
  briefsFallback: boolean;
  top: Article[];
  across: Article[];
  week: Article[];
  deskCollections: Record<string, { section: Section; feature: Article; list: Article[] }[]>;
  mostRead: Article[];
  markets: Market[];
  opinion: Article[];
  pictures: Article[];
  webStories: import("./webStories").WebStory[];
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
export const getMarketDaily = (slug: string) =>
  get(async () => {
    const inst = instrumentBySlug(slug);
    if (!inst) return null;
    const { points, stale } = await marketDaily(inst);
    return { points, rows: performanceFromDaily(points), stale };
  });
export const getMarketConstituents = (slug: string) =>
  get(async () => {
    const inst = instrumentBySlug(slug);
    if (!inst) return null;
    return marketConstituents(inst);
  });
export const getMarketNews = (slug: string, limit = 6) => get(() => fetchMarketNews(slug, limit));
export const getMarketAnalysis = (slug: string, limit = 4) => get(() => fetchMarketAnalysis(slug, limit));
export const getMarketTrending = (limit = 5) => get(() => fetchMarketTrending(limit));
export const getMarketWatching = (userId: string, slug: string) => get(() => isWatching(userId, slug));
export const getMarketAlerts = (userId: string, slug?: string) => get(() => listAlerts(userId, slug));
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
  viewer?: {
    id?: string;
    role?: string;
    desks?: string[];
    plan?: string;
    flags?: Partial<import("./featureFlags").PremiumPlusFlags>;
  },
) {
  await connection();
  return fetchArticle(slug, viewer);
}
export const getEditableArticle = (slug: string, userId: string) => get(() => fetchEditableArticle(slug, userId));
export const getDiscovery = (kind: import("./taxonomy").DiscoveryKind, page = 1) =>
  get(() => fetchDiscovery(kind, page));
export async function getTopicPage(
  slug: string,
  page = 1,
  sort: "latest" | "most-read" = "latest",
) {
  await connection();
  return fetchTopicPage(slug, page, sort);
}
export const getLatestPage = (params: { desk?: string; page?: number; pageSize?: number }) =>
  get(() => fetchLatestPage(params));
export const getPageLayout = (page: import("./layouts").PageLayoutSlug) =>
  get(() => fetchPageLayoutConfig(page));
export const getSeriesPage = (slug: string, page = 1) => get(() => fetchSeriesPage(slug, page));
export const getSeries = (includeInactive = false) => get(() => fetchSeries(includeInactive));
export const getLocationOptions = () => get(fetchLocationOptions);
export const getAdminLocations = () => get(fetchAdminLocations);

export function getArticles(params: {
  section?: string;
  subsection?: string;
  q?: string;
  limit?: number;
  offset?: number;
  olderThanDays?: number;
  newerThanDays?: number;
  from?: string;
  to?: string;
  author?: string;
  articleType?: string;
  sort?: "newest" | "oldest" | "most-read";
}) {
  return get(() => fetchArticles(params));
}
