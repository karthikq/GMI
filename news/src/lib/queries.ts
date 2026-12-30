import { ObjectId, type Document, type Sort } from "mongodb";
import { io } from "next/cache";
import type { Article, CategoryPage, Edition, EditableArticle, HomeData, Market, MarketDetail, MarketView, Section, TickerItem, Weather } from "./api";
import type { NotifyOnPublish } from "./notifications/types";
import { ADULT_WORDS_MESSAGE, hasAdultWords } from "./censor";
import { featureImageUrl, isHostedImage, uploadImage } from "./cloudinary";
import { sanitizeArticleHtml } from "./sanitizeArticleHtml";
import { collections, connect, type CategoryDoc, type LayoutDoc, type LocationDoc } from "./db";
import { EDITORS_PICKS_LIMIT, type EditorsPicksConfig } from "./editorsPicks";
import { formatAmount, instrumentBySlug, type MarketRange } from "./markets";
import {
  marketDetail,
  marketViews,
  snapshot,
} from "./marketData";
import {
  defaultSectionConfig,
  defaultPageConfig,
  ensureSportsEditorialBlocks,
  FEED_PAGE_SIZE,
  type CollectionsConfig,
  type LayoutBlock,
  type PageLayoutSlug,
  type SectionLayoutConfig,
} from "./layouts";
import { EMAIL_FORMATS, NEWSLETTERS } from "./newsletters";
import { normalizeFormatId } from "./newsletterFormats";
import { isEditorial, normalizeRole } from "./roles";
import { cleanPublicBio } from "./byline";
import { resolveAvatarDetails } from "./avatarSeed";
import {
  accessLevelAt,
  cleanKeyTakeaways,
  cleanPreviewBlocks,
  inEarlyAccessWindow,
  isAccessLevel,
  planAtLeast,
  sanitizeEarlyAccess,
  type AccessLevel,
  type EarlyAccess,
  type EarlyAccessInput,
} from "./entitlements";
import { getPremiumPlusFlags, type PremiumPlusFlags } from "./featureFlags";
import {
  canonicalAuthorSlug,
  cleanExternalAuthors,
  isAuthorType,
  isRegisteredAttribution,
  joinByline,
  storyOwnerFilter,
  storyOwnerId,
  type ExternalAuthor,
} from "./attribution";
import {
  ARTICLE_TYPE_LABELS,
  DEFAULT_ARTICLE_TYPE,
  INDIA_STATE_LOCATION_IDS,
  isArticleType,
  MAX_LOCATIONS,
  MAX_RELATED_SECTIONS,
  MAX_RELATED_SUBSECTIONS,
  MAX_TOPICS,
  validateClassification,
  WORLD_COUNTRY_LOCATION_IDS,
  WORLD_REGION_OF,
  type ArticleType,
  type DiscoveryKind,
} from "./taxonomy";
import {
  buildArticleLocation,
  CITY_LOCATIONS,
  COUNTRY_LOCATIONS,
  INDIA_STATE_LOCATIONS,
  INDIA_ID,
  staticLocation,
  WORLD_REGION_LOCATIONS,
  type ArticleLocation,
  type LocationEntry,
  type LocationOptions,
} from "./locations";
import { authorSlug } from "./text";
import type { LanguageCode } from "./languages";
import { requestLang } from "./requestLang";
import { localizeDocs, type ArticleTranslation } from "./translate";
import { isDatavizBlock, rewriteDatavizBlocks } from "./dataviz.ts";
import { topicSlug } from "./seo";
import { dedupeTopicArticles } from "./topicArticles";

export { authorSlug };

// The live editorial-review block on a story. `revision` is the revision
// number currently submitted (0 = never submitted); `approvedRevision` is
// the revision the public version was built from. See lib/review.ts for the
// state machine.
export type ReviewBlock = {
  status: string;
  submittedAt?: Date;
  desk?: string;
  reviewerId?: string;
  reviewStartedAt?: Date;
  reviewedBy?: string;
  reviewCompletedAt?: Date;
  approvedBy?: string;
  approvedAt?: Date;
  rejectionReason?: string;
  feedback?: string;
  scheduledFor?: Date;
  revision: number;
  approvedRevision?: number;
  // A saved-but-not-yet-submitted edit to a published story lives in
  // articleRevisions at this rev; the public version is untouched.
  draftRev?: number;
  updatedAt?: Date;
};

export type StoredArticle = {
  _id: ObjectId;
  slug: string;
  section: string;
  // Category ids are stored alongside the section slug so subsection pages
  // can filter without a join; older stories only carry `section`.
  sectionId?: ObjectId;
  subsection?: string;
  subsectionId?: ObjectId;
  // ── Extended classification ──────────────────────────────────────────
  // Cross-desk filing: the story also appears on these sections'/subsections'
  // pages without duplicating the document.
  relatedSections?: string[];
  relatedSectionIds?: ObjectId[];
  relatedSubsections?: string[];
  relatedSubsectionIds?: ObjectId[];
  // Editorial form ("news" default) — see ARTICLE_TYPES in taxonomy.ts.
  articleType?: ArticleType;
  // Geographic tags, separate from the editorial desk classification.
  locations?: ArticleLocation[];
  topics?: string[];
  seriesId?: ObjectId;
  seriesSlug?: string;
  seriesName?: string;
  // Paid placement — always labelled, never styled as news.
  sponsored?: boolean;
  commentsEnabled?: boolean;
  commentModeration?: "pre" | "post" | "inherit";
  commentCount?: number;
  title: string;
  dek: string;
  // Rendered byline text — always derived server-side, never trusted from
  // the client for registered/desk authorship.
  author: string;
  // Attribution model — see lib/attribution.ts. Absent on pre-migration
  // documents; they fall back to the legacy display rules in present().
  authorType?: "registered" | "external" | "desk";
  // Registered public author (authorType "registered") — a users._id string.
  // Independent of `createdBy`: an admin can file a story for someone else.
  authorId?: string;
  // Canonical public slug for the registered author (username ?? slugified
  // name), resolved at write time so the page never derives links from
  // free-text bylines.
  authorSlug?: string;
  // External authors (authorType "external") — display-only identities; a
  // profileUrl only exists when the editor explicitly supplied one.
  externalAuthors?: { name: string; organisation?: string; profileUrl?: string }[];
  // Editorial-desk authorship (authorType "desk") — the sections._id and its
  // slug, so the byline links to the desk's public page without a lookup.
  editorialDeskId?: ObjectId;
  editorialDeskSlug?: string;
  // Accountability fields, independent of public authorship.
  createdBy?: string;
  reviewedBy?: string | ObjectId;
  publishedBy?: string;
  // Migration flag: the byline can't be confidently classified — excluded
  // from profile pages until an editor reclassifies the story (edit clears
  // the flag when the author type is written).
  attributionFlagged?: boolean;
  city: string;
  reads: number;
  readMinutes: number;
  lead?: string;
  body: string[];
  tags?: string[];
  sources?: { label: string; url: string }[];
  related?: string[];
  seo?: { title?: string; description?: string };
  breaking?: boolean;
  image?: string;
  // Meaningful alt text for the featured image (accessibility).
  imageAlt?: string;
  // Featured-image caption/credit + discovery-picker provenance.
  imageCaption?: string;
  imageCredit?: string;
  imageMeta?: ImageMeta;
  publishedAt: Date;
  updatedAt?: Date;
  tickerOrder?: number;
  // Additional credited writers beyond the primary byline `author`. Each is a
  // plain display name; linked accounts resolve through the same slug logic.
  authors?: string[];
  authorIds?: string[];
  coAuthorSlugs?: string[];
  views?: number;
  // Editorial flags read by the layout blocks: `featured` pins a story into
  // "featured"-source blocks, `premium`/`exclusive` feed premium collections,
  // `photoCount` decorates visual cards when a story is a gallery.
  featured?: boolean;
  premium?: boolean;
  exclusive?: boolean;
  // Explicit reader access level. Absent on older stories — they derive
  // "premium" from the premium/exclusive flags (see storedAccessLevel).
  accessLevel?: AccessLevel;
  // Members-first release window: the story is live at startAt but readable
  // only by Premium Plus until releaseAt, when finalAccess takes over.
  earlyAccess?: EarlyAccess;
  // ── Deep-dive report extras (articleType "deep-dive") ─────────────
  executiveSummary?: string;
  keyTakeaways?: string[];
  // How many body blocks are the public preview for gated stories
  // (0–MAX_PREVIEW_BLOCKS; default DEFAULT_PREVIEW_BLOCKS).
  previewBlocks?: number;
  // Mid-story pull quote: a string is the author's own line, false turns it
  // off, and absent keeps the automatic pick from the closing paragraph.
  pullQuote?: string | false;
  photoCount?: number;
  notifyOnPublish?: NotifyOnPublish;
  review?: ReviewBlock;
  // `review.status` is the canonical editorial approval state. These flat
  // fields are attribution metadata for the shared moderation API.
  sourceType?: "staff" | "rss" | "web-story";
  noindex?: boolean;
  reviewNote?: string;
  reviewedAt?: Date;
  // Cached machine translations of the public headline/standfirst, keyed by
  // language code — filled on demand via the newsroom translate endpoint.
  translations?: Record<string, ArticleTranslation>;
  // Set once the follower notification fan-out has run for the live version.
  followNotifiedAt?: Date;
};

// Provenance for a feature image picked through discovery — kept on the
// article so the page can attribute it and the desk can audit reuse rights.
export type ImageMeta = {
  provider?: string;
  providerLabel?: string;
  sourceUrl?: string;
  license?: string;
  licenseUrl?: string;
  usageStatus?: "unverified" | "cleared" | "rejected" | "";
};

const HOUR = 60 * 60 * 1000;
const SEARCH_FIELDS = ["title", "dek", "author", "city", "lead", "body", "tags", "topics", "seriesName"];
// List views never show the story text, so it is left out of those queries.
export const LIST = { projection: { body: 0, lead: 0 } };
const HIDDEN = { projection: { _id: 0, order: 0 } };
// Scheduled stories stay out of every list until their publish time passes.
export const PUBLISHED = () => ({ publishedAt: { $lte: new Date() } });
// Members-first embargo: early-access stories stay out of public listings,
// feeds, search, sitemaps and newsletters until their releaseAt has passed —
// Premium Plus readers reach them through the article URL and member
// surfaces instead. Compose inside $and with other clauses (it uses $or).
export const RELEASED = () => ({
  $or: [
    { "earlyAccess.enabled": { $ne: true } },
    { "earlyAccess.releaseAt": { $lte: new Date() } },
  ],
});
// Fully public listings: published AND past any early-access embargo.
export const PUBLIC = () => ({ $and: [PUBLISHED(), RELEASED()] });

const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const ROLES: Record<string, string> = {
  world: "Foreign correspondent",
  business: "Business reporter",
  technology: "Technology reporter",
  culture: "Culture writer",
  science: "Science correspondent",
  opinion: "Columnist",
  "in-pictures": "Staff photographer",
  longform: "Senior writer",
};

// Top-level categories only — subsections carry a parent id, while documents
// written before subsections existed simply lack the field.
const getSectionDocs = () => collections.sections.find({ parent: null }, HIDDEN).sort({ order: 1 }).toArray();
const getCategoryDocs = () =>
  collections.sections.find({}).sort({ order: 1 }).toArray() as Promise<CategoryDoc[]>;
// Market data flows through ./marketData — the single service shared by the
// header ticker, the markets pages and the instrument sidebar. Live quotes
// come straight from the provider, so a missing/empty database can't show
// stale figures as if they were fresh.
export async function fetchMarketViews(): Promise<MarketView[]> {
  return marketViews();
}

export async function fetchMarketDetail(slug: string, range: MarketRange): Promise<MarketDetail | null> {
  return marketDetail(slug, range);
}

// Stories about this instrument: a name/tag match inside the market desks,
// falling back to the desks' latest. Never fabricates — empty means empty.
export async function fetchMarketNews(slug: string, limit = 6): Promise<Article[]> {
  const inst = instrumentBySlug(slug);
  if (!inst) return [];
  await connect();
  await io();
  const rx = escapeRegex(inst.name);
  const named = {
    ...PUBLISHED(), $and: [RELEASED()],
    section: { $in: ["markets", "business", "economy", "world"] },
    $or: [
      { tags: { $in: [inst.slug, inst.symbol.toLowerCase(), inst.name.toLowerCase()] } },
      { title: { $regex: rx, $options: "i" } },
      { dek: { $regex: rx, $options: "i" } },
    ],
  };
  let docs = await collections.articles
    .find(named, LIST)
    .sort({ publishedAt: -1 })
    .limit(limit)
    .toArray();
  if (!docs.length) {
    docs = await collections.articles
      .find({ ...PUBLISHED(), $and: [RELEASED()], section: { $in: ["markets", "business", "economy"] } }, LIST)
      .sort({ publishedAt: -1 })
      .limit(limit)
      .toArray();
  }
  const [maps, lang] = await Promise.all([categoryMaps(), requestLang()]);
  const stored = docs as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return stored.map((a) => present(a, maps, { lang }));
}

// Analysis = opinion and longform pieces touching this instrument or the
// markets desk — the tab is only rendered when something matches.
export async function fetchMarketAnalysis(slug: string, limit = 4): Promise<Article[]> {
  const inst = instrumentBySlug(slug);
  if (!inst) return [];
  await connect();
  await io();
  const rx = escapeRegex(inst.name);
  const docs = await collections.articles
    .find(
      {
        ...PUBLISHED(), $and: [RELEASED()],
        section: { $in: ["opinion", "longform"] },
        $or: [
          { tags: { $in: [inst.slug, inst.symbol.toLowerCase(), inst.name.toLowerCase(), "markets", "business", "economy"] } },
          { title: { $regex: rx, $options: "i" } },
          { dek: { $regex: rx, $options: "i" } },
        ],
      },
      LIST,
    )
    .sort({ publishedAt: -1 })
    .limit(limit)
    .toArray();
  const [maps, lang] = await Promise.all([categoryMaps(), requestLang()]);
  const stored = docs as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return stored.map((a) => present(a, maps, { lang }));
}

// Latest market-desk stories for the right sidebar.
export async function fetchMarketTrending(limit = 5): Promise<Article[]> {
  await connect();
  await io();
  const docs = await collections.articles
    .find({ ...PUBLISHED(), $and: [RELEASED()], section: { $in: ["markets", "business", "economy"] } }, LIST)
    .sort({ publishedAt: -1 })
    .limit(limit)
    .toArray();
  const [maps, lang] = await Promise.all([categoryMaps(), requestLang()]);
  const stored = docs as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return stored.map((a) => present(a, maps, { lang }));
}

const sectionNames = async () => new Map((await getSectionDocs()).map((s) => [s.slug, s.name]));

// Lookup tables shared by article presentation: slug→name for main sections
// and category-id→{slug,name} for subsections.
export type CategoryMaps = {
  names: Map<string, string>;
  subs: Map<string, { slug: string; name: string }>;
};
export const categoryMaps = async (): Promise<CategoryMaps> => {
  const docs = await getCategoryDocs();
  const maps: CategoryMaps = { names: new Map(), subs: new Map() };
  for (const doc of docs) {
    if (doc.parent) maps.subs.set(String(doc._id), { slug: doc.slug, name: doc.name });
    else maps.names.set(doc.slug, doc.name);
  }
  return maps;
};

// ── Locations ──────────────────────────────────────────────────────────────
// The static catalogue plus every active admin-added entry (extra cities,
// districts). Cached briefly — geo filters and the editor share the list.
const LOC_TTL = 60_000;
let locCache: { at: number; entries: LocationEntry[] } | null = null;

export function invalidateLocationCache() {
  locCache = null;
}

export async function allLocationEntries(): Promise<LocationEntry[]> {
  if (locCache && Date.now() - locCache.at < LOC_TTL) return locCache.entries;
  const custom = (await collections.locations
    .find({ active: { $ne: false } })
    .sort({ order: 1, name: 1 })
    .toArray()) as LocationDoc[];
  const seen = new Set<string>();
  const entries: LocationEntry[] = [];
  const builtins: LocationEntry[] = [
    ...COUNTRY_LOCATIONS,
    ...WORLD_REGION_LOCATIONS,
    ...INDIA_STATE_LOCATIONS,
    ...CITY_LOCATIONS,
  ];
  for (const loc of [...builtins, ...custom.map((d): LocationEntry => ({
    id: d.locId,
    name: d.name,
    kind: d.kind,
    ...(d.parentId ? { parentId: d.parentId } : {}),
  }))]) {
    if (seen.has(loc.id)) continue;
    seen.add(loc.id);
    entries.push(loc);
  }
  locCache = { at: Date.now(), entries };
  return entries;
}

// Dropdown-friendly shape for the editor: regions, countries, then India
// states/UTs, then every managed city grouped under its parent.
// Grouped option tree for the editor's cascading location dropdowns —
// static catalogue plus admin-managed entries, filtered to active rows.
export async function fetchLocationOptions(): Promise<LocationOptions> {
  await connect();
  const entries = await allLocationEntries();
  const options: LocationOptions = {
    countries: entries.filter((e) => e.kind === "country"),
    regions: entries.filter((e) => e.kind === "region"),
    statesByCountry: {},
    citiesByParent: {},
  };
  for (const e of entries) {
    if (e.kind === "state" || e.kind === "ut") {
      if (e.parentId) (options.statesByCountry[e.parentId] ??= []).push(e);
    } else if (e.kind === "city" || e.kind === "district") {
      if (e.parentId) (options.citiesByParent[e.parentId] ??= []).push(e);
    }
  }
  return options;
}

const toSection = (doc: CategoryDoc, parent?: CategoryDoc): Section => ({
  id: String(doc._id),
  slug: doc.slug,
  name: doc.name,
  blurb: doc.blurb ?? "",
  ...(parent ? { parentId: String(parent._id), parentSlug: parent.slug } : {}),
  order: doc.order ?? 0,
  ...(doc.navOrder !== undefined ? { navOrder: doc.navOrder } : {}),
  ...(doc.navGroup ? { navGroup: doc.navGroup } : {}),
  ...(doc.group ? { group: doc.group } : {}),
  ...(doc.parentSub ? { parentSubId: String(doc.parentSub) } : {}),
  active: doc.active !== false,
  showInNav: doc.showInNav !== false,
  showInMegaMenu: doc.showInMegaMenu !== false,
  showOnHomepage: doc.showOnHomepage !== false,
  showInFooter: doc.showInFooter !== false,
  newsletter: doc.newsletter !== false,
  ...(doc.icon ? { icon: doc.icon } : {}),
  featured: Boolean(doc.featured),
  ...(doc.archived ? { archived: true } : {}),
  ...(doc.seoTitle ? { seoTitle: doc.seoTitle } : {}),
  ...(doc.seoDescription ? { seoDescription: doc.seoDescription } : {}),
});

// The public attribution that actually applies to a stored doc — the stored
// authorType wins; on pre-migration docs it derives from whether an account
// is credited and whether the byline still matches that account's slug.
function effectiveAuthorType(article: StoredArticle): "registered" | "external" | "desk" {
  if (article.authorType) return article.authorType;
  if (!article.authorId) return "external";
  if (article.authorSlug && authorSlug(article.author) !== article.authorSlug) return "external";
  return "registered";
}

// Byline credits for the public article page — see lib/attribution.ts.
// Registered writers get their stored public slug; desks link to their
// section page; external authors are plain text unless an explicit
// profileUrl was supplied. Internal slugs are never minted from free text.
function articleCredits(article: StoredArticle): NonNullable<Article["credits"]> {
  const coNames = article.authors ?? [];
  const type = effectiveAuthorType(article);
  if (type === "desk") {
    const deskSlug = article.editorialDeskSlug ?? article.section;
    return [{ name: article.author, url: `/${deskSlug}`, kind: "desk" as const }];
  }
  if (type === "external") {
    const primary = article.externalAuthors?.length
      ? article.externalAuthors.map((a) => ({
          name: a.name,
          ...(a.profileUrl ? { url: a.profileUrl } : {}),
          kind: "external" as const,
        }))
      : [{ name: article.author, kind: "external" as const }];
    return [
      ...primary,
      ...coNames.map((name) => ({ name, kind: "external" as const })),
    ];
  }
  const slug = article.authorSlug ?? authorSlug(article.author);
  return [
    { name: article.author, slug, kind: "registered" as const },
    ...coNames.map((name, index) =>
      article.coAuthorSlugs?.[index]
        ? { name, slug: article.coAuthorSlugs[index], kind: "registered" as const }
        : { name, kind: "external" as const },
    ),
  ];
}

// Extra fields only the article page needs. Role chrome describes an account,
// so it must not decorate external names or desk bylines.
function details(article: StoredArticle, registered: boolean) {
  const role = ROLES[article.section] ?? "Staff writer";
  return {
    ...(registered ? { authorRole: role } : {}),
    ...(article.imageCaption ? { imageCaption: article.imageCaption } : {}),
    ...(article.imageCredit ? { imageCredit: article.imageCredit } : {}),
    ...(article.tags?.length ? { tags: article.tags } : {}),
  };
}

async function publicAuthorBio(article: StoredArticle): Promise<string | undefined> {
  if (
    !isRegisteredAttribution(article) ||
    !article.authorId ||
    !ObjectId.isValid(article.authorId)
  ) {
    return undefined;
  }
  const author = await collections.users.findOne(
    { _id: new ObjectId(article.authorId) },
    { projection: { "profile.bio": 1 } },
  );
  const bio = cleanPublicBio(author?.profile?.bio);
  return bio || undefined;
}

function timeAgo(date: Date) {
  const hours = Math.floor((Date.now() - date.getTime()) / HOUR);
  if (hours < 1) return "Just now";
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Covers uploaded through the news API are stored as paths on that server;
// absolute URLs and inline data URLs are used as-is. On Vercel the /uploads
// rewrite serves them same-origin, so no base URL is needed there.
const API_URL =
  process.env.NEWS_API_URL ?? (process.env.VERCEL ? "" : "http://localhost:4000");

// Stored image paths resolve against the news API host; missing images fall
// back to a seeded placeholder. Shared by present() and the analytics rows.
export function resolveArticleImage(image: unknown, slug: string): string {
  const value = typeof image === "string" ? image : "";
  if (!value) return `https://picsum.photos/seed/${slug}/1200/800`;
  return value.startsWith("/") ? `${API_URL}${value}` : value;
}

export function present(
  raw: StoredArticle,
  maps: CategoryMaps,
  { full = false, lang }: { full?: boolean; lang?: LanguageCode } = {},
): Article {
  const article = raw;
  const sectionName = maps.names.get(article.section) ?? article.section;
  const sub = article.subsectionId ? maps.subs.get(String(article.subsectionId)) : undefined;
  const image = resolveArticleImage(article.image, article.slug);
  const articleType = isArticleType(article.articleType)
    ? article.articleType
    : DEFAULT_ARTICLE_TYPE;
  // Cached translation for the request language — filled by localizeDocs
  // before present() runs; absent entries fall back to the English source.
  const tr = lang && lang !== "en" ? article.translations?.[lang] : undefined;
  return {
    slug: article.slug,
    section: article.section,
    sectionName,
    articleType,
    typeName: ARTICLE_TYPE_LABELS[articleType],
    ...(article.sponsored ? { sponsored: true } : {}),
    ...(article.topics?.length ? { topics: article.topics } : {}),
    ...(article.locations?.length ? { locations: article.locations.map((l) => l.name) } : {}),
    ...(article.seriesSlug && article.seriesName
      ? { seriesSlug: article.seriesSlug, seriesName: article.seriesName }
      : {}),
    ...(sub ? { subsection: sub.slug, subsectionName: sub.name } : {}),
    title: tr?.title ?? article.title,
    // Editorial display headline where the desk set one (≤70 chars); `title`
    // stays the canonical/original and is rendered when no override exists.
    ...(article.seo?.title ? { seoTitle: article.seo.title } : {}),
    dek: tr?.dek ?? article.dek,
    author: article.author,
    city: article.city,
    image,
    imageIsPlaceholder: !article.image,
    ...(article.imageAlt ? { imageAlt: article.imageAlt } : {}),
    publishedAt: article.publishedAt.toISOString(),
    publishedTime: timeFormat.format(article.publishedAt),
    ago: timeAgo(article.publishedAt),
    readMinutes: article.readMinutes,
    reads: article.reads,
    status: article.publishedAt.getTime() > Date.now() ? "scheduled" : "published",
    ...(article.featured ? { featured: true } : {}),
    ...(article.premium || article.exclusive ? { premium: true } : {}),
    accessLevel: accessLevelAt(article),
    ...(inEarlyAccessWindow(article) && article.earlyAccess?.releaseAt
      ? {
          earlyAccess: {
            releaseAt: new Date(article.earlyAccess.releaseAt).toISOString(),
          },
        }
      : {}),
    ...(article.photoCount ? { photoCount: article.photoCount } : {}),
    ...(full
      ? {
          body: article.lead ? [`<p>${escapeHtml(article.lead)}</p>`, ...article.body] : article.body,
          breaking: Boolean(article.breaking),
          // Only set by edits — fresh stories have nothing "updated" to show.
          ...(article.updatedAt
            ? {
                updatedAt: article.updatedAt.toISOString(),
                updatedTime: timeFormat.format(article.updatedAt),
              }
            : {}),
          seo: article.seo,
          sources: article.sources,
          ...(article.pullQuote !== undefined ? { pullQuote: article.pullQuote } : {}),
          // Deep-dive report extras — surfaced for every reader; the body
          // itself is truncated upstream when the viewer lacks access.
          ...(article.executiveSummary ? { executiveSummary: article.executiveSummary } : {}),
          ...(article.keyTakeaways?.length ? { keyTakeaways: article.keyTakeaways } : {}),
          previewBlocks: cleanPreviewBlocks(article.previewBlocks),
          // Everyone credited on the byline — resolved from the stored
          // attribution model, never from free text or the viewer's session.
          authorType: effectiveAuthorType(article),
          credits: articleCredits(article),
          ...details(article, isRegisteredAttribution(article)),
        }
      : {}),
  };
}

export const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const WEATHER_LOCATION = process.env.WEATHER_LOCATION || "Bengaluru";
const WEATHER_TTL = 10 * 60 * 1000;
let weatherCache: { at: number; data: Weather | null } = { at: 0, data: null };

async function getWeather(): Promise<Weather | null> {
  if (weatherCache.data && Date.now() - weatherCache.at < WEATHER_TTL) return weatherCache.data;
  if (!process.env.WEATHER_API_KEY) return null;

  const url = new URL("https://api.weatherapi.com/v1/forecast.json");
  url.search = new URLSearchParams({
    key: process.env.WEATHER_API_KEY,
    q: WEATHER_LOCATION,
    days: "3",
    aqi: "no",
    alerts: "yes",
  }).toString();

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`WeatherAPI responded ${response.status}`);
    const { location, current, forecast, alerts } = await response.json();
    const data: Weather = {
      city: location.name,
      temperature: `${Math.round(current.temp_c)}°C`,
      summary: `${current.condition.text}, wind ${current.wind_dir} ${Math.round(current.wind_kph)} km/h`,
      forecast: forecast.forecastday.map(
        ({
          date,
          day,
        }: {
          date: string;
          day: {
            maxtemp_c: number;
            mintemp_c: number;
            condition: { text: string };
            daily_chance_of_rain: number;
          };
        }) => ({
          date,
          high: Math.round(day.maxtemp_c),
          low: Math.round(day.mintemp_c),
          condition: day.condition.text,
          chanceOfRain: day.daily_chance_of_rain,
        }),
      ),
      alerts: (alerts?.alert ?? []).map((a: { headline: string; severity: string }) => ({ headline: a.headline, severity: a.severity })),
    };
    weatherCache = { at: Date.now(), data };
    return data;
  } catch (error) {
    console.error("Weather fetch failed:", (error as Error).message);
    return weatherCache.data;
  }
}

function editionName(hour: number) {
  if (hour < 12) return "Morning Edition";
  if (hour < 17) return "Afternoon Edition";
  return "Evening Edition";
}

// The full category tree cached briefly in-process — it backs the nav,
// section pages and the write form, and changes are rare. Category writes
// call invalidateCategoryCache so edits show on the next request.
const TREE_TTL = 60_000;
let treeCache: { at: number; tree: Section[] } | null = null;

export function invalidateCategoryCache() {
  treeCache = null;
}

// Active main sections, each with its active subsections (children), both
// sorted by display order. Inactive categories are hidden everywhere except
// the admin manager.
export async function fetchSectionTree(): Promise<Section[]> {
  await connect();
  if (treeCache && Date.now() - treeCache.at < TREE_TTL) return treeCache.tree;
  const docs = await getCategoryDocs();
  const byParent = new Map<string, CategoryDoc[]>();
  for (const doc of docs) {
    if (!doc.parent || doc.active === false || doc.archived) continue;
    const key = String(doc.parent);
    const list = byParent.get(key);
    if (list) list.push(doc);
    else byParent.set(key, [doc]);
  }
  const tree = docs
    .filter((doc) => !doc.parent && doc.active !== false && !doc.archived)
    .map((doc) => ({
      ...toSection(doc),
      children: (byParent.get(String(doc._id)) ?? []).map((child) => toSection(child, doc)),
    }));
  treeCache = { at: Date.now(), tree };
  return tree;
}

export async function fetchSections(): Promise<Section[]> {
  return fetchSectionTree();
}

// Main nav only lists sections marked for navigation, in header order —
// navOrder wins over the taxonomy order so admins can reorder the bar
// without reshuffling the whole tree.
export async function fetchNavSections(): Promise<Section[]> {
  return (await fetchSections())
    .filter((section) => section.showInNav !== false)
    .sort(
      (a, b) =>
        (a.navOrder ?? Number.MAX_SAFE_INTEGER) - (b.navOrder ?? Number.MAX_SAFE_INTEGER) ||
        (a.order ?? 0) - (b.order ?? 0),
    );
}

// Resolves a URL path to category docs. Returns null when the section or
// subsection doesn't exist or is inactive — callers render a 404.
async function resolveCategoryPath(
  sectionSlug: string,
  subsectionSlug?: string,
): Promise<{ parent: CategoryDoc; child?: CategoryDoc } | null> {
  const docs = await getCategoryDocs();
  const parent = docs.find((doc) => !doc.parent && doc.slug === sectionSlug);
  if (!parent || parent.active === false) return null;
  if (!subsectionSlug) return { parent };
  const child = docs.find(
    (doc) => doc.parent && String(doc.parent) === String(parent._id) && doc.slug === subsectionSlug,
  );
  if (!child || child.active === false) return null;
  return { parent, child };
}

export async function fetchCategoryPath(
  sectionSlug: string,
  subsectionSlug?: string,
): Promise<{ section: Section; subsection?: Section } | null> {
  await connect();
  const resolved = await resolveCategoryPath(sectionSlug, subsectionSlug);
  if (!resolved) return null;
  return {
    section: toSection(resolved.parent),
    ...(resolved.child ? { subsection: toSection(resolved.child, resolved.parent) } : {}),
  };
}

// Location ids the geography-indexed clauses of a subsection filter should
// match: an India state page also picks up stories geo-tagged to that state
// or its cities; a World country page picks up stories tagged to the country
// or its cities; a region page picks up the region itself and every member
// country. Same dedupe-by-slug applies downstream — one card per story.
async function geoClausesFor(child: CategoryDoc, parent: CategoryDoc): Promise<Record<string, unknown>[]> {
  const clauses: Record<string, unknown>[] = [];
  if (parent.slug === "india") {
    const stateId = INDIA_STATE_LOCATION_IDS[child.slug];
    if (stateId) {
      const cityIds = (await allLocationEntries())
        .filter((loc) => loc.parentId === stateId)
        .map((loc) => loc.id);
      clauses.push({ "locations.stateId": stateId }, { "locations.id": { $in: [stateId, ...cityIds] } });
    }
    return clauses;
  }
  if (parent.slug === "world") {
    const countryId = WORLD_COUNTRY_LOCATION_IDS[child.slug];
    if (countryId) {
      const cityIds = (await allLocationEntries())
        .filter((loc) => loc.parentId === countryId)
        .map((loc) => loc.id);
      clauses.push({ "locations.countryId": countryId }, { "locations.id": { $in: [countryId, ...cityIds] } });
      return clauses;
    }
    // A region subsection aggregates its member countries' geo tags plus
    // stories tagged to the region location itself.
    const memberCountryIds = Object.entries(WORLD_REGION_OF)
      .filter(([, region]) => region === child.slug)
      .map(([country]) => WORLD_COUNTRY_LOCATION_IDS[country])
      .filter(Boolean);
    if (memberCountryIds.length || child.slug in REGION_SLUG_SET) {
      clauses.push({ "locations.id": child.slug });
      if (memberCountryIds.length) clauses.push({ "locations.countryId": { $in: memberCountryIds } });
    }
  }
  return clauses;
}

const REGION_SLUG_SET: Record<string, true> = {
  "southeast-asia": true,
  "south-asia": true,
  "east-asia": true,
  europe: true,
  "middle-east": true,
  africa: true,
  "north-america": true,
  "latin-america": true,
  oceania: true,
};

// The Mongo filter matching stories filed under a category — a section
// covers its own stories plus every child's; a subsection covers its own
// plus its aggregated children (South Cinema, Cricket, World regions).
// Cross-filed stories surface via relatedSectionIds/relatedSubsectionIds;
// geographic tags surface via the locations index. Matches the id fields
// written by the editor as well as the plain `section` slug on older stories.
async function categoryFilter(
  parent: CategoryDoc,
  child?: CategoryDoc,
): Promise<Record<string, unknown>> {
  if (child) {
    // Subsections that aggregate others (parentSub → this child).
    const grandChildren = await collections.sections
      .find({ parentSub: child._id }, { projection: { slug: 1 } })
      .toArray();
    const subIds = [child._id, ...grandChildren.map((doc) => doc._id)];
    const subSlugs = [child.slug, ...grandChildren.map((doc) => doc.slug)];
    const geoClauses = await geoClausesFor(child, parent);
    return {
      ...PUBLISHED(), $and: [RELEASED()],
      $or: [
        { subsectionId: { $in: subIds } },
        { relatedSubsectionIds: { $in: subIds } },
        { subsection: { $in: subSlugs }, subsectionId: { $exists: false } },
        { relatedSubsections: { $in: subSlugs } },
        // Stories filed before subsection ids existed may carry the child
        // slug in the legacy `section` field.
        { section: { $in: subSlugs }, sectionId: { $exists: false } },
        ...geoClauses,
      ],
    };
  }
  const children = await collections.sections
    .find({ parent: parent._id }, { projection: { slug: 1 } })
    .toArray();
  const childIds = children.map((doc) => doc._id);
  const or: Record<string, unknown>[] = [
    { sectionId: parent._id },
    { relatedSectionIds: parent._id },
    { subsectionId: { $in: childIds } },
    { relatedSubsectionIds: { $in: childIds } },
    { section: { $in: [parent.slug, ...children.map((doc) => doc.slug)] }, sectionId: { $exists: false } },
    { relatedSections: parent.slug },
  ];
  // Geography-tagged stories: India pages pick up anything tagged inside
  // India; World picks up member-country and region tags.
  if (parent.slug === "india") {
    or.push({ "locations.countryId": INDIA_ID });
  } else if (parent.slug === "world") {
    or.push({
      "locations.countryId": { $in: Object.values(WORLD_COUNTRY_LOCATION_IDS) },
    });
    or.push({ "locations.id": { $in: Object.keys(REGION_SLUG_SET) } });
  }
  return { ...PUBLISHED(), $and: [RELEASED()], $or: or };
}

// Published stories for a section (its own plus every subsection's) or one
// subsection.
export async function fetchCategoryArticles(params: {
  sectionSlug: string;
  subsectionSlug?: string;
  limit?: number;
  offset?: number;
}): Promise<CategoryPage | null> {
  await connect();
  await io();
  const resolved = await resolveCategoryPath(params.sectionSlug, params.subsectionSlug);
  if (!resolved) return null;
  const { parent, child } = resolved;
  const limit = Math.min(params.limit || 25, 50);
  const offset = Math.max(params.offset || 0, 0);
  const filter = await categoryFilter(parent, child);

  const [maps, total, found, lang] = await Promise.all([
    categoryMaps(),
    collections.articles.countDocuments(filter),
    collections.articles.find(filter, LIST).sort({ publishedAt: -1 }).skip(offset).limit(limit).toArray(),
    requestLang(),
  ]);
  const stored = found as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return {
    section: toSection(parent),
    ...(child ? { subsection: toSection(child, parent) } : {}),
    total,
    articles: stored.map((a) => present(a, maps, { lang })),
  };
}

// The whole tree including inactive and archived categories, with each
// node's associated story counts — the data behind /admin/categories.
export async function fetchAdminCategories(): Promise<Section[]> {
  await connect();
  await io();
  const [docs, rows, letterTemplates, subscriberCounts] = await Promise.all([
    getCategoryDocs(),
    collections.articles
      .find(
        {},
        {
          projection: {
            section: 1,
            sectionId: 1,
            subsection: 1,
            subsectionId: 1,
            relatedSectionIds: 1,
            relatedSubsectionIds: 1,
            publishedAt: 1,
            "review.status": 1,
          },
        },
      )
      .toArray(),
    collections.letterTemplates
      .find({ deskSlug: { $type: "string" } }, { projection: { id: 1, deskSlug: 1 } })
      .toArray(),
    collections.subscribers
      .find({}, { projection: { letters: 1 } })
      .toArray(),
  ]);
  const now = Date.now();
  const idOf = (doc: CategoryDoc) => String(doc._id);
  // Newsletter subscriptions per section: a template's deskSlug points at a
  // section, and subscribers carry the template ids in their letters list.
  const lettersByDesk = new Map<string, Set<string>>();
  for (const tpl of letterTemplates) {
    const desk = String(tpl.deskSlug);
    lettersByDesk.set(desk, new Set([...(lettersByDesk.get(desk) ?? []), String(tpl.id)]));
  }
  const subsForDesk = (slug: string): number => {
    const ids = lettersByDesk.get(slug);
    if (!ids?.size) return 0;
    let count = 0;
    for (const sub of subscriberCounts) {
      const letters = Array.isArray(sub.letters) ? sub.letters : [];
      if (letters.some((id) => ids.has(id))) count += 1;
    }
    return count;
  };
  // An article "belongs" to a category through the stored ids, or — for
  // stories written before ids existed — a matching slug under the right
  // parent. Related classifications count too (the story shows on the page).
  const isPublished = (a: (typeof rows)[number]) =>
    a.publishedAt instanceof Date && a.publishedAt.getTime() <= now;
  const countFor = (doc: CategoryDoc, parent?: CategoryDoc) => {
    const id = idOf(doc);
    let published = 0;
    let drafts = 0;
    for (const article of rows) {
      const relatedSec = (article.relatedSectionIds ?? []).map(String);
      const relatedSub = (article.relatedSubsectionIds ?? []).map(String);
      let hit = false;
      if (doc.parent && parent) {
        const inParent =
          String(article.sectionId ?? "") === String(parent._id) || article.section === parent.slug;
        if (
          String(article.subsectionId ?? "") === id ||
          relatedSub.includes(id) ||
          (inParent && article.subsection === doc.slug) ||
          (!article.sectionId && !article.subsectionId && !article.subsection && article.section === doc.slug)
        ) {
          hit = true;
        }
      } else if (
        String(article.sectionId ?? "") === id ||
        relatedSec.includes(id) ||
        (!article.sectionId && article.section === doc.slug)
      ) {
        hit = true;
      }
      if (hit) {
        if (isPublished(article)) published += 1;
        else drafts += 1;
      }
    }
    return { published, drafts };
  };
  return docs
    .filter((doc) => !doc.parent)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((doc) => {
      const children = docs
        .filter((child) => child.parent && String(child.parent) === String(doc._id))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const counts = countFor(doc);
      return {
        ...toSection(doc),
        articleCount: counts.published + counts.drafts,
        publishedCount: counts.published,
        draftCount: counts.drafts,
        subsectionCount: children.length,
        newsletterSubs: subsForDesk(doc.slug),
        children: children.map((child) => {
          const childCounts = countFor(child, doc);
          return {
            ...toSection(child, doc),
            articleCount: childCounts.published + childCounts.drafts,
            publishedCount: childCounts.published,
            draftCount: childCounts.drafts,
          };
        }),
      };
    });
}

export type CategoryInput = {
  name: string;
  slug?: string;
  blurb?: string;
  parentSlug?: string | null;
  // Subsection-only: the slug of a sibling subsection that aggregates this
  // one (South Cinema, Cricket, a World region). null clears the link.
  parentSubSlug?: string | null;
  group?: string;
  active?: boolean;
  showInNav?: boolean;
  showInMegaMenu?: boolean;
  showOnHomepage?: boolean;
  showInFooter?: boolean;
  newsletter?: boolean;
  icon?: string;
  navGroup?: string;
  // Header position — sections only; blank leaves the current order.
  navOrder?: number;
  featured?: boolean;
  seoTitle?: string;
  seoDescription?: string;
};

const CATEGORY_GROUPS = new Set(["topics", "states", "countries", "regions", "cinema"]);

type PreparedCategory =
  | { error: string }
  | {
      fields: {
        name: string;
        slug: string;
        blurb: string;
        parent: CategoryDoc | null;
        parentSub: ObjectId | null;
        group: string | null;
        active: boolean;
        showInNav: boolean;
        showInMegaMenu: boolean;
        showOnHomepage: boolean;
        showInFooter: boolean;
        newsletter: boolean;
        icon: string;
        navGroup: string | null;
        navOrder: number | null;
        featured: boolean;
        seoTitle: string;
        seoDescription: string;
      };
    };

// Validates the shared category fields; `parentSlug` picks a main section as
// the parent — omit it to create/edit a top-level section. `parentSubSlug`
// picks a sibling subsection that aggregates this one.
async function prepareCategory(
  input: CategoryInput,
  selfId?: ObjectId,
): Promise<PreparedCategory> {
  const name = String(input.name ?? "").trim();
  if (name.length < 2 || name.length > 80) {
    return { error: "Give the category a name between 2 and 80 characters." };
  }
  const slug = slugify(String(input.slug ?? "") || name).slice(0, 80);
  if (!slug) {
    return { error: "Give the category a URL-friendly slug." };
  }
  let parent: CategoryDoc | null = null;
  if (input.parentSlug) {
    parent = await collections.sections.findOne({ parent: null, slug: String(input.parentSlug) });
    if (!parent) return { error: "Choose a main section as the parent." };
  }
  // Aggregating parent subsection — must be a sibling under the same section,
  // and following its chain must never circle back to this doc.
  let parentSub: ObjectId | null = null;
  if (parent && input.parentSubSlug) {
    const target = await collections.sections.findOne(
      { parent: parent._id, slug: slugify(input.parentSubSlug) },
      { projection: { _id: 1, parentSub: 1 } },
    );
    if (!target) return { error: "The parent subsection must exist in the same section." };
    if (selfId && String(target._id) === String(selfId)) {
      return { error: "A subsection can't aggregate itself." };
    }
    // Walk the chain — a loop means this link would create a cycle.
    let cursor: ObjectId | null | undefined = target.parentSub ?? null;
    for (let depth = 0; cursor && depth < 10; depth += 1) {
      if (selfId && String(cursor) === String(selfId)) {
        return { error: "That link would create a circular subsection group." };
      }
      const next: { parentSub?: ObjectId | null } | null = await collections.sections.findOne(
        { _id: cursor },
        { projection: { parentSub: 1 } },
      );
      cursor = next?.parentSub ?? null;
    }
    if (cursor) return { error: "That link would create a circular subsection group." };
    parentSub = target._id;
  }
  const group = String(input.group ?? "").trim();
  return {
    fields: {
      name,
      slug,
      blurb: String(input.blurb ?? "").trim().slice(0, 300),
      parent,
      parentSub,
      group: parent && CATEGORY_GROUPS.has(group) ? group : null,
      active: input.active !== false,
      showInNav: input.showInNav !== false,
      showInMegaMenu: input.showInMegaMenu !== false,
      showOnHomepage: input.showOnHomepage !== false,
      showInFooter: input.showInFooter !== false,
      newsletter: input.newsletter !== false,
      icon: String(input.icon ?? "").trim().slice(0, 40),
      navGroup: !parent && String(input.navGroup ?? "").trim()
        ? String(input.navGroup).trim().slice(0, 40)
        : null,
      navOrder:
        !parent && Number.isFinite(input.navOrder)
          ? Math.max(0, Math.floor(Number(input.navOrder)))
          : null,
      featured: Boolean(input.featured),
      seoTitle: String(input.seoTitle ?? "").trim().slice(0, 70),
      seoDescription: String(input.seoDescription ?? "").trim().slice(0, 160),
    },
  };
}

// Every taxonomy write lands in the audit log: who changed what, plus the
// new values for rollback. `actor` is the signed-in admin's id/email;
// auditing is best-effort so it never blocks a change.
async function auditTaxonomy(
  actor: { id?: string; email?: string } | null | undefined,
  action: string,
  target: { id: string; slug: string; name: string },
  detail?: Record<string, unknown>,
) {
  try {
    await collections.auditLog.insertOne({
      actorId: actor?.id,
      actorEmail: actor?.email,
      action,
      targetType: action.split(".")[0],
      targetId: target.id,
      slug: target.slug,
      name: target.name,
      ...(detail ? { detail } : {}),
      at: new Date(),
    } as never);
  } catch {
    /* best effort */
  }
}

export async function insertCategory(
  input: CategoryInput,
  actor?: { id?: string; email?: string } | null,
): Promise<{ id: string } | { error: string }> {
  await connect();
  const prepared = await prepareCategory(input);
  if ("error" in prepared) return prepared;
  const { parent, parentSub, group, navGroup, navOrder, icon, seoTitle, seoDescription, ...fields } =
    prepared.fields;
  const [eldest] = await collections.sections
    .find({ parent: parent ? parent._id : null }, { projection: { order: 1 } })
    .sort({ order: -1 })
    .limit(1)
    .toArray();
  const now = new Date();
  try {
    const result = await collections.sections.insertOne({
      ...fields,
      parent: parent ? parent._id : null,
      ...(parentSub ? { parentSub } : {}),
      ...(group ? { group } : {}),
      ...(navGroup ? { navGroup } : {}),
      ...(navOrder !== null ? { navOrder } : {}),
      ...(icon ? { icon } : {}),
      order: (eldest?.order ?? -1) + 1,
      ...(seoTitle ? { seoTitle } : {}),
      ...(seoDescription ? { seoDescription } : {}),
      createdAt: now,
      updatedAt: now,
    });
    invalidateCategoryCache();
    await auditTaxonomy(actor, "category.create", {
      id: String(result.insertedId),
      slug: fields.slug,
      name: fields.name,
    });
    return { id: String(result.insertedId) };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return { error: "A category with that slug already exists in this section." };
    }
    throw error;
  }
}

export async function updateCategory(
  id: string,
  input: CategoryInput,
  actor?: { id?: string; email?: string } | null,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown category." };
  const _id = new ObjectId(id);
  const doc = await collections.sections.findOne({ _id });
  if (!doc) return { error: "Unknown category." };
  const prepared = await prepareCategory(input, _id);
  if ("error" in prepared) return prepared;
  const { parent, parentSub, group, navGroup, navOrder, icon, seoTitle, seoDescription, ...fields } =
    prepared.fields;
  if (parent && String(parent._id) !== String(doc.parent ?? "")) {
    return { error: "A category can't be moved to a different parent." };
  }
  const update: Record<string, unknown> = {
    $set: {
      ...fields,
      ...(parentSub ? { parentSub } : {}),
      ...(group ? { group } : {}),
      ...(navGroup ? { navGroup } : {}),
      ...(navOrder !== null ? { navOrder } : {}),
      ...(icon ? { icon } : {}),
      ...(seoTitle ? { seoTitle } : {}),
      ...(seoDescription ? { seoDescription } : {}),
      updatedAt: new Date(),
    },
  };
  // Empty strings/nulls clear the overrides.
  const unset: Record<string, string> = {};
  if (!seoTitle) unset.seoTitle = "";
  if (!seoDescription) unset.seoDescription = "";
  if (!parentSub) unset.parentSub = "";
  if (!group) unset.group = "";
  if (!navGroup) unset.navGroup = "";
  if (!icon) unset.icon = "";
  if (Object.keys(unset).length) update.$unset = unset;
  try {
    await collections.sections.updateOne({ _id }, update as Parameters<typeof collections.sections.updateOne>[1]);
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return { error: "A category with that slug already exists in this section." };
    }
    throw error;
  }
  invalidateCategoryCache();
  await auditTaxonomy(actor, "category.update", { id, slug: fields.slug, name: fields.name });
  return { ok: true };
}

// Toggles individual flags without touching the rest of the category — used
// by the admin list's quick switches. `archived` is the soft delete: the doc
// stays so stored references keep working but disappears from every list.
export async function setCategoryStatus(
  id: string,
  flags: {
    active?: boolean;
    showInNav?: boolean;
    showInMegaMenu?: boolean;
    showOnHomepage?: boolean;
    showInFooter?: boolean;
    newsletter?: boolean;
    featured?: boolean;
    archived?: boolean;
  },
  actor?: { id?: string; email?: string } | null,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown category." };
  const sets: Record<string, unknown> = { updatedAt: new Date() };
  for (const key of [
    "active",
    "showInNav",
    "showInMegaMenu",
    "showOnHomepage",
    "showInFooter",
    "newsletter",
    "featured",
    "archived",
  ] as const) {
    if (typeof flags[key] === "boolean") sets[key] = flags[key];
  }
  const result = await collections.sections.updateOne({ _id: new ObjectId(id) }, { $set: sets });
  if (!result.matchedCount) return { error: "Unknown category." };
  invalidateCategoryCache();
  const target = await collections.sections.findOne(
    { _id: new ObjectId(id) },
    { projection: { slug: 1, name: 1 } },
  );
  if (target) {
    await auditTaxonomy(
      actor,
      "category.flags",
      { id, slug: target.slug, name: target.name },
      sets,
    );
  }
  return { ok: true };
}

// Swaps a category's order with the sibling `direction` steps away (-1 up,
// +1 down). A no-op at either edge. Top-level sections reorder navOrder too
// so the header follows the admin list.
export async function moveCategory(
  id: string,
  direction: -1 | 1,
  actor?: { id?: string; email?: string } | null,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown category." };
  const _id = new ObjectId(id);
  const doc = await collections.sections.findOne({ _id });
  if (!doc) return { error: "Unknown category." };
  const siblings = await collections.sections
    .find({ parent: doc.parent ?? null })
    .sort({ order: 1 })
    .toArray();
  const index = siblings.findIndex((sibling) => String(sibling._id) === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= siblings.length) return { ok: true };
  const now = new Date();
  await collections.sections.bulkWrite([
    {
      updateOne: {
        filter: { _id: siblings[index]._id },
        update: {
          $set: {
            order: siblings[target].order ?? index,
            updatedAt: now,
            ...(!doc.parent
              ? { navOrder: siblings[target].navOrder ?? siblings[target].order ?? index }
              : {}),
          },
        },
      },
    },
    {
      updateOne: {
        filter: { _id: siblings[target]._id },
        update: {
          $set: {
            order: siblings[index].order ?? target,
            updatedAt: now,
            ...(!doc.parent
              ? { navOrder: siblings[index].navOrder ?? siblings[index].order ?? target }
              : {}),
          },
        },
      },
    },
  ]);
  invalidateCategoryCache();
  await auditTaxonomy(actor, "category.reorder", {
    id,
    slug: doc.slug,
    name: doc.name,
  });
  return { ok: true };
}

// Removes a category only when nothing references it; categories with
// children or stories are deactivated instead so links keep working.
export async function deleteCategory(
  id: string,
  actor?: { id?: string; email?: string } | null,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown category." };
  const _id = new ObjectId(id);
  const doc = await collections.sections.findOne({ _id });
  if (!doc) return { error: "Unknown category." };
  const children = await collections.sections.countDocuments({ parent: _id });
  if (children > 0) {
    return { error: "This section still has subsections — remove or deactivate them first." };
  }
  const linked = await collections.articles.countDocuments({
    $or: [
      { sectionId: _id },
      { subsectionId: _id },
      { section: doc.slug },
      { subsection: doc.slug },
      { relatedSectionIds: _id },
      { relatedSubsectionIds: _id },
    ],
  });
  if (linked > 0) {
    return {
      error: `${linked} ${linked === 1 ? "story is" : "stories are"} filed under this category — deactivate or archive it instead.`,
    };
  }
  await collections.sections.deleteOne({ _id });
  invalidateCategoryCache();
  await auditTaxonomy(actor, "category.delete", { id, slug: doc.slug, name: doc.name });
  return { ok: true };
}

export async function fetchEdition(): Promise<Edition> {
  await connect();
  await io();
  const now = new Date();
  const [stories, weather, quote] = await Promise.all([
    collections.articles.countDocuments(PUBLIC()),
    getWeather(),
    // The header chip shows Nifty 50 — the same 5-minute-cached provider call
    // the markets strip uses.
    snapshot(instrumentBySlug("nifty-50")!),
  ]);
  return {
    name: editionName(now.getHours()),
    date: dateFormat.format(now),
    updated: timeFormat.format(now),
    stories,
    weather,
    market: {
      name: "Nifty 50",
      change: quote?.change != null ? Number(quote.change.toFixed(2)) : null,
      value: quote?.price != null ? formatAmount(quote.price) : "—",
      stale: quote?.stale ?? false,
    },
  };
}

export async function fetchMarkets(): Promise<Market[]> {
  await io();
  return marketViews();
}

export async function fetchTicker(): Promise<TickerItem[]> {
  await connect();
  await io();
  const items = await collections.articles
    .find(
      { $and: [PUBLISHED(), RELEASED(), { $or: [{ tickerOrder: { $exists: true } }, { breaking: true }] }] },
      { projection: { slug: 1, title: 1, dek: 1, translations: 1, publishedAt: 1, tickerOrder: 1, breaking: 1 } },
    )
    .toArray();
  const lang = await requestLang();
  await localizeDocs(items as unknown as StoredArticle[], lang);
  // Breaking stories pin to the front, newest first; curated items keep their set order.
  items.sort((a, b) =>
    Number(Boolean(b.breaking)) - Number(Boolean(a.breaking)) ||
    (a.breaking ? b.publishedAt.getTime() - a.publishedAt.getTime() : (a.tickerOrder ?? 0) - (b.tickerOrder ?? 0)),
  );
  const seen = new Set<string>();
  return items.flatMap((a) => {
    if (seen.has(a.slug)) return [];
    seen.add(a.slug);
    const tr = lang !== "en" ? (a as StoredArticle).translations?.[lang] : undefined;
    return [
      {
        slug: a.slug,
        title: tr?.title ?? a.title,
        time: timeFormat.format(a.publishedAt),
        // Only breaking-flagged stories make the strip a "live" strip.
        ...(a.breaking ? { live: true } : {}),
      },
    ];
  });
}

export async function fetchHome(): Promise<HomeData> {
  await connect();
  await io();
  const [sections, newest, maps, lang, layout] = await Promise.all([
    fetchSectionTree(),
    collections.articles.find(PUBLIC(), LIST).sort({ publishedAt: -1 }).toArray(),
    categoryMaps(),
    requestLang(),
    fetchPageLayoutConfig("home"),
  ]);
  const used = new Set<StoredArticle>();
  // Takes the newest unused stories from a pool so nothing appears twice on the page.
  const take = (pool: StoredArticle[], count: number, excludePreviouslyDisplayed = true) => {
    const picked = (excludePreviouslyDisplayed ? pool.filter((a) => !used.has(a)) : pool).slice(0, count);
    if (excludePreviouslyDisplayed) picked.forEach((a) => used.add(a));
    return picked;
  };
  const docs = newest as unknown as StoredArticle[];
  const inSection = (slug: string) => docs.filter((a) => a.section === slug);
  const deskSections = sections.filter((s) => s.slug !== "world" && s.slug !== "longform");
  const selected = (block: LayoutBlock) =>
    (block.selectedArticles ?? []).flatMap((slug) => docs.filter((article) => article.slug === slug));
  const takeBlock = (block: LayoutBlock, pool: StoredArticle[], count: number) => {
    const priority = [...pool].sort((a, b) => {
      if (block.sort === "oldest") return a.publishedAt.getTime() - b.publishedAt.getTime();
      if (block.sort === "most-read") return b.reads - a.reads;
      return Number(Boolean(b.breaking || b.featured)) - Number(Boolean(a.breaking || a.featured)) ||
        b.publishedAt.getTime() - a.publishedAt.getTime();
    });
    return take([...selected(block), ...priority], count, block.excludePreviouslyDisplayedArticles !== false);
  };
  const blockCount = (block: LayoutBlock, fallback: number) => block.articleCount || fallback;
  const orderedBlocks = [...layout.blocks]
    .filter((block) => block.enabled)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  let leadDocs: StoredArticle[] = [];
  let briefDocs: StoredArticle[] = [];
  let briefsFallback = false;
  let topDocs: StoredArticle[] = [];
  let acrossDocs: StoredArticle[] = [];
  let weekDocs: StoredArticle[] = [];
  const claimedDeskCollectionSlugs = new Set<string>();
  const deskCollections: Record<
    string,
    { section: Section; feature: StoredArticle; list: StoredArticle[] }[]
  > = {};
  let mostReadDocs: StoredArticle[] = [];

  for (const block of orderedBlocks) {
    const count = blockCount(block, 5);
    switch (block.homepageBlockType) {
      case "main-hero":
        leadDocs = takeBlock(block, inSection("world"), 1);
        if (!leadDocs.length) leadDocs = takeBlock(block, docs, 1);
        break;
      case "latest-news":
        briefDocs = takeBlock(block, inSection("world"), count);
        briefsFallback = !briefDocs.length;
        if (briefsFallback) briefDocs = takeBlock(block, docs, count);
        break;
      case "more-top-stories":
        topDocs = takeBlock(block, [
          ...inSection("longform"),
          ...docs.filter((article) => article.section !== "world" && article.section !== "longform"),
        ], count);
        break;
      case "across-desks":
        acrossDocs = deskSections
          .filter((section) => section.slug !== "world")
          .flatMap((section) => takeBlock(block, inSection(section.slug), 1))
          .slice(0, count);
        break;
      case "news-this-week": {
        const cutoff = Date.now() - 7 * 24 * HOUR;
        weekDocs = takeBlock(block, docs.filter((article) => article.publishedAt.getTime() >= cutoff), count);
        break;
      }
      case "desk-collections": {
        const selectedDeskSlugs = new Set(
          block.deskCollectionSlugs?.length
            ? block.deskCollectionSlugs
            : deskSections.map((section) => section.slug),
        );
        deskCollections[block.id] = deskSections
          .filter((section) =>
            selectedDeskSlugs.has(section.slug) &&
            !claimedDeskCollectionSlugs.has(section.slug)
          )
          .flatMap((section) => {
            claimedDeskCollectionSlugs.add(section.slug);
            const articles = inSection(section.slug);
            const sectionBlock = {
              ...block,
              selectedArticles: (block.selectedArticles ?? [])
                .filter((slug) => articles.some((article) => article.slug === slug)),
            };
            const freshArticles = takeBlock(sectionBlock, articles, count);
            const collectionArticles = freshArticles.length
              ? freshArticles
              : takeBlock({ ...sectionBlock, excludePreviouslyDisplayedArticles: false }, articles, 1);
            const [feature, ...list] = collectionArticles;
            return feature ? [{ section, feature, list }] : [];
          });
        break;
      }
      case "most-read": {
        const ranked = [...docs].sort((a, b) => b.reads - a.reads);
        mostReadDocs = take([...selected(block), ...ranked], count, true);
        break;
      }
      case "web-stories":
        break;
    }
  }
  const storyBlock = orderedBlocks.find((block) => block.homepageBlockType === "web-stories");
  const storyFilter: Record<string, unknown> = { status: "published" };
  if (storyBlock?.webStoriesDeskSlugs?.length) storyFilter.deskSlug = { $in: storyBlock.webStoriesDeskSlugs };
  const webStoryDocs = storyBlock
    ? await collections.webStories.find(storyFilter)
        .sort(storyBlock.webStoriesSort === "featured" ? { featured: -1, publishedAt: -1 } : { publishedAt: -1 })
        .limit(Math.min(24, Math.max(1, storyBlock.articleCount || 6)))
        .toArray()
    : [];
  if (!leadDocs.length) leadDocs = take(docs, 1);
  const opinionDocs = take(inSection("opinion"), 4);
  const picturesDocs = take(inSection("in-pictures"), 5);

  // Translate only the stories this page actually renders — the pool holds
  // every published article, far more than the ~30 shown.
  await localizeDocs(
    [
      ...leadDocs,
      ...briefDocs,
      ...topDocs,
      ...acrossDocs,
      ...weekDocs,
      ...Object.values(deskCollections).flatMap((desks) =>
        desks.flatMap((desk) => [desk.feature, ...desk.list]),
      ),
      ...mostReadDocs,
      ...opinionDocs,
      ...picturesDocs,
    ],
    lang,
  );
  const show = (a: StoredArticle) => present(a, maps, { lang });

  return {
    lead: leadDocs.map(show)[0],
    briefs: briefDocs.map(show),
    briefsFallback,
    top: topDocs.map(show),
    across: acrossDocs.map(show),
    week: weekDocs.map(show),
    deskCollections: Object.fromEntries(
      Object.entries(deskCollections).map(([blockId, desks]) => [
        blockId,
        desks.map((desk) => ({
          section: desk.section,
          feature: show(desk.feature),
          list: desk.list.map(show),
        })),
      ]),
    ),
    mostRead: mostReadDocs.map(show),
    markets: await marketViews(),
    opinion: opinionDocs.map(show),
    pictures: picturesDocs.map(show),
    webStories: webStoryDocs as unknown as import("./webStories").WebStory[],
  };
}

export async function fetchArticles(params: {
  section?: string;
  subsection?: string;
  q?: string;
  limit?: number;
  offset?: number;
  olderThanDays?: number;
  newerThanDays?: number;
  // Premium archive filters — the API route only passes these after the
  // premium-archives entitlement check; public callers leave them unset.
  from?: string;
  to?: string;
  author?: string;
  articleType?: string;
  sort?: "newest" | "oldest" | "most-read";
}): Promise<{ total: number; articles: Article[] }> {
  await connect();
  await io();
  const limit = Math.min(params.limit || 20, 50);
  const offset = Math.max(params.offset || 0, 0);

  const filter: Record<string, unknown> = { ...PUBLISHED() };
  const and: unknown[] = [RELEASED()];
  // Desk filters honour related classifications too — a cross-filed story
  // answers to every desk it belongs to.
  if (params.section) {
    and.push({
      $or: [
        { section: String(params.section) },
        { relatedSections: String(params.section) },
      ],
    });
  }
  if (params.subsection) {
    and.push({
      $or: [
        { subsection: String(params.subsection) },
        { "relatedSubsections.slug": String(params.subsection) },
      ],
    });
  }
  if (params.articleType) {
    and.push({ articleType: String(params.articleType).slice(0, 40) });
  }
  if (params.author) {
    const rx = { $regex: `^${escapeRegex(String(params.author).trim().slice(0, 80))}$`, $options: "i" };
    and.push({ $or: [{ author: rx }, { authors: rx }] });
  }
  filter.$and = and;
  const window: Record<string, Date> = { ...PUBLISHED().publishedAt };
  if (params.olderThanDays && params.olderThanDays > 0) window.$lte = new Date(Date.now() - params.olderThanDays * 24 * HOUR);
  if (params.newerThanDays) window.$gt = new Date(Date.now() - params.newerThanDays * 24 * HOUR);
  if (params.from) {
    const from = new Date(params.from);
    if (!Number.isNaN(from.getTime())) window.$gte = from;
  }
  if (params.to) {
    const to = new Date(params.to);
    if (!Number.isNaN(to.getTime())) window.$lte = to;
  }
  filter.publishedAt = window;
  const terms = params.q ? String(params.q).split(/\s+/).filter(Boolean) : [];
  // Every term must appear somewhere in the story, matching the old substring search.
  if (terms.length) {
    filter.$and = [
      ...(filter.$and as unknown[]),
      ...terms.map((term) => ({
        $or: SEARCH_FIELDS.map((field) => ({ [field]: { $regex: escapeRegex(term), $options: "i" } })),
      })),
    ];
  }

  const sort: Record<string, 1 | -1> =
    params.sort === "oldest"
      ? { publishedAt: 1 }
      : params.sort === "most-read"
        ? { reads: -1, publishedAt: -1 }
        : { publishedAt: -1 };
  const [maps, total, found, lang] = await Promise.all([
    categoryMaps(),
    collections.articles.countDocuments(filter),
    collections.articles.find(filter, LIST).sort(sort).skip(offset).limit(limit).toArray(),
    requestLang(),
  ]);
  const stored = found as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return { total, articles: stored.map((a) => present(a, maps, { lang })) };
}

type TopicArticleCandidate = Document & {
  _id: ObjectId;
  slug: string;
  title: string;
  publishedAt: Date;
  updatedAt?: Date;
  reads: number;
  tags?: string[];
  topics?: string[];
};

export async function fetchTopicPage(
  slug: string,
  page = 1,
  sort: "latest" | "most-read" = "latest",
): Promise<{
  name: string;
  total: number;
  pages: number;
  page: number;
  updatedAt: string;
  articles: Article[];
  relatedTopics: { name: string; count: number }[];
} | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  const topicPattern = new RegExp(
    `^${slug.split("-").map(escapeRegex).join("[\\s_-]+")}$`,
    "i",
  );
  const filter = {
    ...PUBLISHED(),
    $and: [
      RELEASED(),
      { $or: [{ tags: { $regex: topicPattern } }, { topics: { $regex: topicPattern } }] },
    ],
  };
  const pageSize = 20;
  const currentPage = Math.max(1, Math.floor(page));
  const order: Sort =
    sort === "most-read"
      ? { reads: -1, publishedAt: -1 }
      : { publishedAt: -1 };
  await connect();
  await io();
  const [maps, candidates, lang] = await Promise.all([
    categoryMaps(),
    collections.articles
      .find<TopicArticleCandidate>(filter, {
        projection: {
          _id: 1,
          slug: 1,
          title: 1,
          publishedAt: 1,
          updatedAt: 1,
          reads: 1,
          tags: 1,
          topics: 1,
        },
      })
      .sort(order)
      .toArray(),
    requestLang(),
  ]);
  const uniqueCandidates = dedupeTopicArticles(
    candidates.map((candidate) => ({
      ...candidate,
      id: candidate._id.toHexString(),
    })),
  );
  const total = uniqueCandidates.length;
  if (!total) return null;
  const name = uniqueCandidates
    .flatMap((article) => [...(article.tags ?? []), ...(article.topics ?? [])])
    .find((value) => topicSlug(value) === slug);
  if (!name) return null;

  const relatedTopicCounts = new Map<string, { name: string; count: number }>();
  for (const article of uniqueCandidates) {
    const tags = new Set([...(article.tags ?? []), ...(article.topics ?? [])]);
    for (const tag of tags) {
      if (topicSlug(tag) === slug) continue;
      const current = relatedTopicCounts.get(tag);
      relatedTopicCounts.set(tag, { name: tag, count: (current?.count ?? 0) + 1 });
    }
  }
  const relatedTopics = [...relatedTopicCounts.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 8);
  const latestUpdate = uniqueCandidates.reduce(
    (latest, article) => {
      const date = article.updatedAt ?? article.publishedAt;
      return date > latest ? date : latest;
    },
    uniqueCandidates[0].publishedAt,
  );

  const pageCandidates = uniqueCandidates.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const docs = await collections.articles
    .find({ _id: { $in: pageCandidates.map((article) => article._id) } }, LIST)
    .toArray();
  const docsById = new Map(docs.map((article) => [article._id.toHexString(), article]));
  const stored = pageCandidates
    .map((candidate) => docsById.get(candidate._id.toHexString()))
    .filter((article): article is StoredArticle => Boolean(article));
  if (!stored.length) return null;
  await localizeDocs(stored, lang);
  return {
    name,
    total,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    page: currentPage,
    updatedAt: latestUpdate.toISOString(),
    articles: stored.map((article) => ({
      ...present(article, maps, { lang }),
      ...(article.tags?.length ? { tags: article.tags } : {}),
      ...(article.updatedAt ? { updatedAt: article.updatedAt.toISOString() } : {}),
    })),
    relatedTopics,
  };
}

// Fetches articles for an explicit slug list (saved stories, reading history),
// preserving the input order. Missing slugs are dropped silently.
export async function fetchArticlesBySlugs(slugs: string[]): Promise<Article[]> {
  await io();
  if (!slugs.length) return [];
  await connect();
  const [maps, docs, lang] = await Promise.all([
    categoryMaps(),
    // Published + publicly released only — a slug stashed in a saved list or
    // history row must never hydrate an embargoed story.
    collections.articles
      .find({ slug: { $in: slugs }, ...PUBLISHED(), $and: [RELEASED()] }, LIST)
      .toArray(),
    requestLang(),
  ]);
  const bySlug = new Map((docs as unknown as StoredArticle[]).map((a) => [a.slug, a]));
  const ordered = slugs
    .map((slug) => bySlug.get(slug))
    .filter((a): a is StoredArticle => Boolean(a));
  await localizeDocs(ordered, lang);
  return ordered.map((a) => present(a, maps, { lang }));
}

// ── Editor's picks ─────────────────────────────────────────────────────────
// Homepage feature: up to 12 hand-picked story slugs in the settings
// collection (_id "editorsPicks", same shape as the notification settings).
// Only slugs are stored — stories resolve live, so edits, scheduling and
// deletes are reflected automatically and nothing is duplicated.

export type { EditorsPicksConfig } from "./editorsPicks";

export async function fetchEditorsPicksConfig(): Promise<EditorsPicksConfig> {
  await connect();
  const doc = await collections.settings.findOne({ _id: "editorsPicks" });
  try {
    const parsed = JSON.parse(doc?.value ?? "") as Partial<EditorsPicksConfig>;
    return {
      enabled: parsed.enabled !== false,
      slugs: (Array.isArray(parsed.slugs) ? parsed.slugs : [])
        .map((slug) => String(slug).trim().toLowerCase())
        .filter(Boolean)
        .slice(0, EDITORS_PICKS_LIMIT),
    };
  } catch {
    return { enabled: false, slugs: [] };
  }
}

export async function saveEditorsPicksConfig(input: {
  enabled: boolean;
  slugs: string[];
}): Promise<EditorsPicksConfig> {
  await connect();
  const clean: EditorsPicksConfig = {
    enabled: Boolean(input.enabled),
    slugs: input.slugs
      .map((slug) => String(slug).trim().toLowerCase())
      .filter(Boolean)
      .slice(0, EDITORS_PICKS_LIMIT),
  };
  await collections.settings.updateOne(
    { _id: "editorsPicks" },
    { $set: { value: JSON.stringify(clean) } },
    { upsert: true },
  );
  return clean;
}

// Resolves a slug list to published stories in display order. Anything
// deleted, scheduled or otherwise unpublished drops out silently.
export async function fetchPicksArticles(slugs: string[]): Promise<Article[]> {
  await io();
  if (!slugs.length) return [];
  await connect();
  const [maps, docs, lang] = await Promise.all([
    categoryMaps(),
    collections.articles.find({ ...PUBLISHED(), $and: [RELEASED()], slug: { $in: slugs } }, LIST).toArray(),
    requestLang(),
  ]);
  const bySlug = new Map((docs as unknown as StoredArticle[]).map((a) => [a.slug, a]));
  const ordered = slugs
    .map((slug) => bySlug.get(slug))
    .filter((a): a is StoredArticle => Boolean(a));
  await localizeDocs(ordered, lang);
  return ordered.map((a) => present(a, maps, { lang }));
}

export async function fetchEditorsPicks(): Promise<{ enabled: boolean; articles: Article[] }> {
  const config = await fetchEditorsPicksConfig();
  if (!config.slugs.length) return { enabled: config.enabled, articles: [] };
  return { enabled: config.enabled, articles: await fetchPicksArticles(config.slugs) };
}

export async function fetchArticle(
  slug: string,
  viewer?: {
    id?: string;
    role?: string;
    desks?: string[];
    plan?: string;
    flags?: Partial<PremiumPlusFlags>;
  },
): Promise<{
  article: Article;
  related: Article[];
  ownerId: string | null;
  stats: { views: number; readers: number; saved: number } | null;
  // True when the returned body is the public preview — the full text was
  // withheld because the viewer's plan doesn't cover the access level.
  bodyGated: boolean;
} | null> {
  await connect();
  await io();
  const found = (await collections.articles.findOne({ slug })) as unknown as StoredArticle | null;
  if (!found) return null;

  // Unpublished work must never surface on the public article route. Stories
  // that were never published have no publishedAt at all; scheduled ones
  // only open to the author and reviewers of that desk.
  if (!found.publishedAt) return null;
  // "Author" here means the story's owner — the filer, tracked by createdBy
  // (authorId on legacy docs), independent of the public byline credit.
  const ownerId = storyOwnerId(found);
  const isAuthor = Boolean(viewer?.id && ownerId === viewer.id);
  const isReviewer =
    viewer?.role === "admin" ||
    (viewer?.role === "editor" &&
      (!viewer.desks?.length || viewer.desks.includes(found.section)));
  if (found.publishedAt.getTime() > Date.now()) {
    if (!isAuthor && !isReviewer) return null;
  }

  // Feature switches are enforced at the content layer too: a disabled
  // deep-dives feature 404s the report for ordinary readers — editorial and
  // the author keep their preview so they can still manage it.
  const flags = viewer?.flags ?? (await getPremiumPlusFlags());
  if (
    found.articleType === "deep-dive" &&
    flags["deep-dives"] === false &&
    !isAuthor &&
    !isEditorial(viewer?.role)
  ) {
    return null;
  }

  const viewerId = viewer?.id;

  // Entitlement check — the same rule every surface applies. The protected
  // body never leaves this function for an under-entitled viewer: the HTML,
  // hydration payload and RSC stream all carry the truncated copy only.
  const level = accessLevelAt(found);
  const required = level === "public" ? "free" : level;
  const bodyGated = !(
    isAuthor ||
    isEditorial(viewer?.role) ||
    planAtLeast(viewer?.plan ?? "free", required)
  );

  // Hand-picked related stories win; otherwise take the newest from the same
  // desk. Both branches apply the public release window — an embargoed
  // early-access story must never be recommended to a general reader.
  const relatedQuery: Record<string, unknown> = found.related?.length
    ? { $and: [PUBLISHED(), RELEASED(), { slug: { $in: found.related } }] }
    : { $and: [PUBLISHED(), RELEASED()], section: found.section, slug: { $ne: found.slug } };
  const [maps, relatedDocs, lang, authorBio] = await Promise.all([
    categoryMaps(),
    collections.articles
      .find(relatedQuery, LIST)
      .sort({ publishedAt: -1 })
      .limit(3)
      .toArray(),
    requestLang(),
    publicAuthorBio(found),
  ]);
  const related = relatedDocs as unknown as StoredArticle[];
  await localizeDocs([found, ...related], lang);
  if (found.related?.length) {
    const order = new Map(found.related.map((s, i) => [s, i]));
    related.sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0));
  }
  // Engagement stats are only computed for the story's author; other viewers
  // never receive them in the page payload.
  let stats: { views: number; readers: number; saved: number } | null = null;
  if (viewerId && ownerId === viewerId) {
    const [readers, saved] = await Promise.all([
      collections.reads.countDocuments({ slug }),
      collections.bookmarks.countDocuments({ slug }),
    ]);
    stats = { views: found.views ?? 0, readers, saved };
  }

  // Gated readers get the preview cut: the lead plus the configured number
  // of body blocks, so the paywall sells a real opening rather than a gap.
  const shown = bodyGated
    ? {
        ...found,
        body: found.body.slice(0, cleanPreviewBlocks(found.previewBlocks)),
        // Sources are part of the protected report.
        sources: [],
      }
    : found;
  return {
    article: {
      ...present(shown, maps, { full: true, lang }),
      ...(authorBio ? { authorBio } : {}),
    },
    related: related.map((a) => present(a, maps, { lang })),
    ownerId: ownerId ?? null,
    stats,
    bodyGated,
  };
}

export async function searchArticles(
  q: string,
): Promise<{ slug: string; title: string; sectionName: string }[]> {
  await connect();
  await io();
  const filter: Record<string, unknown> = { ...PUBLISHED(), $and: [RELEASED()] };
  const terms = q.split(/\s+/).filter(Boolean);
  if (terms.length) {
    filter.$and = [
      ...(filter.$and as unknown[]),
      ...terms.map((term) => ({
        $or: ["title", "dek"].map((field) => ({ [field]: { $regex: escapeRegex(term), $options: "i" } })),
      })),
    ];
  }
  const [names, found] = await Promise.all([
    sectionNames(),
    collections.articles
      .find(filter, { projection: { slug: 1, title: 1, section: 1 } })
      .sort({ publishedAt: -1 })
      .limit(8)
      .toArray(),
  ]);
  return found.map((a) => ({
    slug: a.slug,
    title: a.title,
    sectionName: names.get(a.section) ?? a.section,
  }));
}

const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const stripHtml = (html: string) => html.replace(/<[^>]*>/g, " ");
// A block with no text still matters when it carries media (image, video, table, rule).
const hasMedia = (html: string) =>
  /<(img|iframe|table|hr|video|audio|embed|object)[\s>]/i.test(html);

export type ArticleInput = {
  title: string;
  slug?: string;
  section: string;
  // Optional subsection slug belonging to `section`.
  subsection?: string;
  // Cross-desk filing — other sections the story also appears on. Each is a
  // top-level section slug; capped at MAX_RELATED_SECTIONS.
  relatedSections?: string[];
  // Cross-filed subsections — each must belong to a section that's also
  // listed in relatedSections.
  relatedSubsections?: { section: string; slug: string }[];
  // Editorial form — see ARTICLE_TYPES. Defaults to "news".
  articleType?: string;
  // Geographic tags — picks of {countryId, stateId?, cityId?} or {regionId},
  // resolved against the locations catalogue at prepare time.
  locations?: { countryId?: string; stateId?: string; cityId?: string; regionId?: string; district?: string }[];
  topics?: string[];
  // Editorial series slug — the collection the story belongs to.
  series?: string;
  // Paid placement — labelled, never styled as editorial news.
  sponsored?: boolean;
  commentsEnabled?: boolean;
  commentModeration?: "pre" | "post" | "inherit";
  commentCount?: number;
  dek: string;
  // Rendered byline — always derived server-side from the author type; the
  // client may echo a stored value back but it never wins for registered or
  // desk authorship.
  author: string;
  // Attribution: "registered" (default — a real account), "external" (manual
  // names) or "desk" (an editorial desk). Registered picks the account by
  // authorId — only admins may credit someone other than themselves.
  authorType?: string;
  authorId?: string;
  externalAuthors?: ExternalAuthor[];
  editorialDeskId?: string;
  // The dateline is optional — no city is a valid story.
  city?: string;
  lead: string;
  body: string[];
  tags?: string[];
  sources?: { label: string; url: string }[];
  // Internal handoff from News Discovery — used to mark the lead converted;
  // never persisted as article content.
  discoveryId?: string;
  sourceType?: "staff" | "rss" | "web-story";
  related?: string[];
  seo?: { title?: string; description?: string };
  breaking?: boolean;
  premium?: boolean;
  // Explicit reader access level; when unset the premium flag decides
  // (premium → "premium", else "public"). Deep-dive reports default to
  // "premium-plus".
  accessLevel?: string;
  // Deep-dive report extras — honoured when articleType is "deep-dive".
  executiveSummary?: string;
  keyTakeaways?: string[];
  previewBlocks?: number;
  // Members-first release window; breaking news can't take one.
  earlyAccess?: EarlyAccessInput;
  // undefined leaves the stored value; null restores the automatic pick;
  // false hides the pull quote; a string shows that line.
  pullQuote?: string | false | null;
  publishAt?: string | null;
  image?: { data: string } | null;
  imageAlt?: string;
  imageCaption?: string;
  imageCredit?: string;
  // Discovery-picker provenance; null clears the stored record.
  imageMeta?: ImageMeta | null;
  notify?: NotifyOnPublish;
  // Extra credited writers shown alongside the byline (up to four names).
  coAuthors?: string[];
};

export type ArticleFields = {
  title: string;
  section: string;
  sectionId: ObjectId;
  subsection?: string;
  subsectionId?: ObjectId;
  // Extended classification — cross-filed desks, form, geography, series.
  relatedSections?: string[];
  relatedSectionIds?: ObjectId[];
  relatedSubsections?: string[];
  relatedSubsectionIds?: ObjectId[];
  articleType: ArticleType;
  locations?: ArticleLocation[];
  topics?: string[];
  seriesId?: ObjectId;
  seriesSlug?: string;
  seriesName?: string;
  sponsored?: boolean;
  commentsEnabled?: boolean;
  commentModeration?: "pre" | "post" | "inherit";
  dek: string;
  author: string;
  authorType?: "registered" | "external" | "desk";
  authorId?: string;
  authorSlug?: string;
  externalAuthors?: ExternalAuthor[];
  editorialDeskId?: ObjectId;
  editorialDeskSlug?: string;
  city: string;
  lead: string;
  body: string[];
  tags: string[];
  sources: { label: string; url: string }[];
  related: string[];
  seo: { title?: string; description?: string };
  breaking: boolean;
  premium: boolean;
  // Reader access level + members-first release window (premium-plus).
  accessLevel: AccessLevel;
  earlyAccess?: EarlyAccess;
  // Deep-dive report extras.
  executiveSummary?: string;
  keyTakeaways?: string[];
  previewBlocks?: number;
  pullQuote?: string | false | null;
  readMinutes: number;
  publishedAt?: Date;
  notifyOnPublish?: NotifyOnPublish;
  authors?: string[];
  authorIds?: string[];
  coAuthorSlugs?: string[];
  // undefined keeps the stored image, null removes it, a string is the hosted URL.
  image?: string | null;
  imageAlt?: string;
  imageCaption?: string;
  imageCredit?: string;
  imageMeta?: ImageMeta;
};

// Probes a pasted image link — used only when Cloudinary can't take it. The
// body is cancelled right after the headers so no image data is downloaded.
async function checkRemoteImage(url: string): Promise<"ok" | "not-image" | "unreachable"> {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(10_000),
    });
    const type = res.headers.get("content-type") ?? "";
    await res.body?.cancel().catch(() => {});
    if (!res.ok) return "unreachable";
    return type.startsWith("image/") ? "ok" : "not-image";
  } catch {
    return "unreachable";
  }
}

// Validates and normalizes a story submission shared by create and edit.
// Exported for the review service, which snapshots the same field set into
// articleRevisions when a story is submitted for approval.
export async function prepareArticle(
  input: ArticleInput,
  // The account filing the story — decides who "registered: self" resolves
  // to and whether crediting another account is allowed (admin only).
  actor: { id: string; role?: string },
  opts: { draft?: boolean } = {},
): Promise<{ error: string } | { fields: ArticleFields }> {
  const title = String(input.title ?? "").trim();
  const section = String(input.section ?? "").trim();
  const dek = String(input.dek ?? "").trim();
  // The dateline is optional — `author` is derived in the attribution block
  // below, not taken from the client.
  const city = String(input.city ?? "").trim();
  const lead = String(input.lead ?? "").trim();
  const rawBody = (Array.isArray(input.body) ? input.body : [])
    .map((block) => String(block).trim())
    .filter(
      (block) =>
        stripHtml(block).replace(/&nbsp;/g, " ").trim() || hasMedia(block) || isDatavizBlock(block),
    );
  // Data-visualization blocks carry a JSON config attribute — it is decoded,
  // re-validated and re-encoded so only canonical configs reach storage.
  const rewritten = rewriteDatavizBlocks(rawBody);
  if ("error" in rewritten) return { error: rewritten.error };
  const body = rewritten.blocks.map((block) => sanitizeArticleHtml(block));

  if (title.length < 10 || title.length > 200) {
    return { error: "Give the story a headline between 10 and 200 characters." };
  }
  const desk = await collections.sections.findOne({ slug: section, parent: null });
  if (!desk || desk.active === false) {
    return { error: "Choose a desk for the story." };
  }
  // A subsection must belong to the chosen section and be active.
  const subsectionSlug = String(input.subsection ?? "").trim();
  let subsection: string | undefined;
  let subsectionId: ObjectId | undefined;
  if (subsectionSlug) {
    const sub = await collections.sections.findOne({ parent: desk._id, slug: subsectionSlug });
    if (!sub || sub.active === false) {
      return { error: "The chosen subsection doesn't belong to the selected section." };
    }
    subsection = sub.slug;
    subsectionId = sub._id;
  }

  // ── Extended classification ──────────────────────────────────────────
  // Structural checks run through the pure validator; id resolution happens
  // against the live category docs below.
  const activeSlugs = await collections.sections
    .find({ active: { $ne: false } }, { projection: { slug: 1, parent: 1 } })
    .toArray();
  const childrenOf = (sectionSlug: string) => {
    const parentDoc = activeSlugs.find((doc) => !doc.parent && doc.slug === sectionSlug);
    if (!parentDoc) return [];
    return activeSlugs
      .filter((doc) => doc.parent && String(doc.parent) === String(parentDoc._id))
      .map((doc) => doc.slug);
  };
  const classificationProblems = validateClassification(
    {
      section,
      subsection: subsectionSlug || undefined,
      relatedSections: input.relatedSections,
      relatedSubsections: input.relatedSubsections,
      articleType: input.articleType,
      topics: input.topics,
      sponsored: input.sponsored,
    },
    childrenOf,
  );
  if (classificationProblems.length) {
    return { error: classificationProblems[0] };
  }
  const articleType: ArticleType = isArticleType(input.articleType)
    ? input.articleType
    : DEFAULT_ARTICLE_TYPE;

  // Related sections resolve to docs — an unknown or inactive slug is dropped
  // loudly so editors notice rather than silently losing a filing.
  const relatedSectionSlugs = [
    ...new Set((input.relatedSections ?? []).map((s) => String(s).trim()).filter(Boolean)),
  ].slice(0, MAX_RELATED_SECTIONS);
  const relatedSectionDocs = relatedSectionSlugs.length
    ? await collections.sections
        .find({ parent: null, slug: { $in: relatedSectionSlugs }, active: { $ne: false } })
        .toArray()
    : [];
  if (relatedSectionDocs.length !== relatedSectionSlugs.length) {
    return { error: "One of the related sections doesn't exist or isn't active." };
  }
  const relatedSubsectionSlugs = (input.relatedSubsections ?? [])
    .map((s) => ({ section: String(s.section ?? "").trim(), slug: String(s.slug ?? "").trim() }))
    .filter((s) => s.section && s.slug)
    .slice(0, MAX_RELATED_SUBSECTIONS);
  // Each pair must resolve under its own declared section — same-named subs
  // in different desks must not cross-resolve.
  const parentIdBySlug = new Map(relatedSectionDocs.map((doc) => [doc.slug, doc._id]));
  const relatedSubsectionDocs = [];
  for (const pair of relatedSubsectionSlugs) {
    const doc = await collections.sections.findOne(
      { slug: pair.slug, parent: parentIdBySlug.get(pair.section), active: { $ne: false } },
      { projection: { _id: 1, slug: 1 } },
    );
    if (!doc) {
      return { error: `The related subsection "${pair.slug}" doesn't exist under "${pair.section}".` };
    }
    relatedSubsectionDocs.push(doc);
  }

  // Locations: each pick normalises against the catalogue + admin-managed
  // entries; anything unresolvable is rejected rather than silently stored.
  // The static builder covers the built-in list; the merged entry list
  // (catalogue + `locations` collection) catches admin-added cities and
  // districts.
  const rawLocations = Array.isArray(input.locations) ? input.locations : [];
  const locEntries = rawLocations.length ? await allLocationEntries() : [];
  const locById = new Map(locEntries.map((e) => [e.id, e]));
  const resolvePick = (pick: {
    countryId?: string;
    stateId?: string;
    cityId?: string;
    regionId?: string;
    district?: string;
  }): (ArticleLocation & { district?: string }) | null => {
    const built = buildArticleLocation(pick);
    if (built) {
      // A city pick can only point at a city the merged list knows —
      // buildArticleLocation validates the static catalogue.
      if (!pick.cityId || locById.has(built.id) || staticLocation(built.id)) return built;
      return built;
    }
    // Custom managed entries — resolve each id independently.
    if (pick.regionId) return null; // regions live in the static list only
    const country = pick.countryId ? locById.get(pick.countryId) : undefined;
    if (!country || country.kind !== "country") return null;
    const out: ArticleLocation & { district?: string } = {
      id: country.id,
      name: country.name,
      kind: "country",
      countryId: country.id,
      country: country.name,
    };
    if (pick.district?.trim()) out.district = pick.district.trim().slice(0, 80);
    if (pick.stateId) {
      const state = locById.get(pick.stateId);
      if (!state || (state.kind !== "state" && state.kind !== "ut") || state.parentId !== country.id)
        return null;
      out.stateId = state.id;
      out.state = state.name;
      out.id = state.id;
      out.name = state.name;
      out.kind = state.kind;
    }
    if (pick.cityId) {
      const city = locById.get(pick.cityId);
      const want = pick.stateId ? pick.stateId : country.id;
      if (!city || city.kind !== "city" || city.parentId !== want) return null;
      out.id = city.id;
      out.name = city.name;
      out.kind = "city";
      if (!pick.stateId && city.parentId?.startsWith("in-")) {
        const state = locById.get(city.parentId);
        if (state) {
          out.stateId = state.id;
          out.state = state.name;
        }
      }
    }
    return out;
  };
  const locations: ArticleLocation[] = [];
  for (const pick of rawLocations.slice(0, MAX_LOCATIONS)) {
    const built = resolvePick(pick);
    if (!built) return { error: "One of the locations couldn't be matched." };
    if (!locations.some((existing) => existing.id === built.id)) {
      locations.push(built);
    }
  }

  const topics = [...new Set(
    (input.topics ?? []).map((topic) => String(topic).trim().toLowerCase()).filter(Boolean),
  )].slice(0, MAX_TOPICS);

  // Series membership — the slug must resolve to an active series. Slug and
  // name are denormalised onto the article so lists render without a join.
  let seriesId: ObjectId | undefined;
  let seriesName: string | undefined;
  let seriesSlugOut: string | undefined;
  const seriesInput = String(input.series ?? "").trim();
  if (seriesInput) {
    const series = await collections.series.findOne(
      { slug: slugify(seriesInput), active: { $ne: false } },
      { projection: { _id: 1, slug: 1, name: 1 } },
    );
    if (!series) return { error: "That series doesn't exist or isn't active." };
    seriesId = series._id;
    seriesName = series.name;
    seriesSlugOut = series.slug;
  }

  if (dek.length < 10 || dek.length > 300) {
    return { error: "Write a standfirst between 10 and 300 characters." };
  }

  // ── Attribution ──────────────────────────────────────────────────────
  // `author` (the byline) is always derived here — the client submits an
  // author type plus its picks, never a free-form name that could mint an
  // internal profile link or borrow the wrong account's identity.
  const authorType = isAuthorType(input.authorType) ? input.authorType : "registered";
  let author = "";
  let authorId: string | undefined;
  let authorSlugStored: string | undefined;
  let externalAuthors: ExternalAuthor[] | undefined;
  let editorialDeskId: ObjectId | undefined;
  let editorialDeskSlug: string | undefined;

  if (authorType === "registered") {
    const requested = String(input.authorId ?? "").trim();
    const pickSelf = !requested || requested === actor.id;
    if (!pickSelf && actor.role !== "admin") {
      return { error: "Only admins can file a story under another author." };
    }
    const pickedId = pickSelf ? actor.id : requested;
    if (!ObjectId.isValid(pickedId)) return { error: "Pick a registered author." };
    const picked = await collections.users.findOne({ _id: new ObjectId(pickedId) });
    if (!picked) return { error: "That author account doesn't exist." };
    if (!isEditorial(normalizeRole(picked.role as string | undefined, picked.plan as string | undefined))) {
      return { error: "Only editorial accounts can take a story byline." };
    }
    author = String(picked.name ?? "").trim();
    if (!author) return { error: "That author account has no display name." };
    authorId = pickedId;
    authorSlugStored = canonicalAuthorSlug(picked as { username?: unknown; name?: unknown });
  } else if (authorType === "external") {
    const cleaned = cleanExternalAuthors(input.externalAuthors);
    if ("error" in cleaned) return cleaned;
    externalAuthors = cleaned.externalAuthors;
    author = joinByline(externalAuthors.map((a) => a.name));
  } else {
    const deskId = String(input.editorialDeskId ?? "").trim();
    if (!ObjectId.isValid(deskId)) return { error: "Pick an editorial desk." };
    const deskDoc = await collections.sections.findOne({
      _id: new ObjectId(deskId),
      parent: null,
    });
    if (!deskDoc || deskDoc.active === false) {
      return { error: "That editorial desk doesn't exist." };
    }
    editorialDeskId = deskDoc._id;
    editorialDeskSlug = String(deskDoc.slug);
    author = String(deskDoc.name ?? deskDoc.slug);
  }
  if (!author || author.length > 160) {
    return { error: "Add a byline." };
  }
  if (city.length > 80) {
    return { error: "The dateline city is too long." };
  }
  if (lead.length < 30) {
    return { error: "The lead needs at least 30 characters." };
  }
  if (!body.length) {
    return { error: "Write at least one body block after the lead." };
  }

  // Co-authors share the byline and the follow/notify credit. Limited to four
  // extra names — registered-author bylines only — each subject to the same
  // length rule as the primary byline. Names that match an editorial account
  // also record the account id so the story joins their public profile.
  const authors =
    authorType === "registered"
      ? (Array.isArray(input.coAuthors) ? input.coAuthors : [])
          .map((name) => String(name).trim().slice(0, 80))
          .filter((name) => name && authorSlug(name) !== authorSlug(author))
          .slice(0, 4)
      : [];
  let authorIds: string[] | undefined;
  let coAuthorSlugs: string[] | undefined;
  if (authors.length) {
    const candidates = await collections.users
      .find({ role: { $in: EDITORIAL_DB_ROLES } }, { projection: { name: 1, username: 1 } })
      .toArray();
    const bySlug = new Map(
      candidates.map((u) => {
        const user = u as { username?: unknown; name?: unknown };
        const slug = canonicalAuthorSlug(user);
        const name = typeof user.name === "string" ? user.name : "";
        return [authorSlug(name), { id: String(u._id), slug }];
      }),
    );
    const matches = authors.map((name) => bySlug.get(authorSlug(name)));
    const matched = matches
      .map((match) => match?.id)
      .filter((id): id is string => Boolean(id));
    if (matched.length) authorIds = matched;
    coAuthorSlugs = matches.map((match) => match?.slug ?? "");
  }

  const tags = (input.tags ?? [])
    .map((tag) => String(tag).trim())
    .filter(Boolean)
    .slice(0, 8);
  const sources = (input.sources ?? [])
    .map((source) => ({ label: String(source?.label ?? "").trim(), url: String(source?.url ?? "").trim() }))
    .filter((source) => source.label && /^https?:\/\//i.test(source.url))
    .slice(0, 8);
  const related = (input.related ?? []).map((slug) => String(slug)).filter(Boolean).slice(0, 3);
  const seo = {
    ...(input.seo?.title?.trim() ? { title: input.seo.title.trim() } : {}),
    ...(input.seo?.description?.trim() ? { description: input.seo.description.trim() } : {}),
  };
  // Pull quote: false hides it, null restores the automatic pick, a non-empty
  // string becomes the shown line, undefined leaves the stored value alone.
  const pullQuote =
    input.pullQuote === undefined
      ? undefined
      : input.pullQuote === false || input.pullQuote === null
        ? input.pullQuote
        : String(input.pullQuote).trim().slice(0, 200) || null;
  if (hasAdultWords([title, dek, lead, ...body, ...tags, seo.title ?? "", seo.description ?? ""].join(" "))) {
    return { error: ADULT_WORDS_MESSAGE };
  }

  // Featured images go to Cloudinary; the article stores the hosted URL.
  let image: string | null | undefined;
  if (input.image === null) {
    image = null;
  } else if (input.image?.data && isHostedImage(input.image.data, "gmi/articles")) {
    image = input.image.data;
  } else if (input.image?.data && /^data:image\//.test(input.image.data)) {
    if (input.image.data.length > 12_000_000) {
      return { error: "The featured image is too large — use one under ~9 MB." };
    }
    const uploaded = await uploadImage(input.image.data, "gmi/articles");
    if (!uploaded) return { error: "The featured image couldn't be uploaded. Try again." };
    image = uploaded;
  } else if (input.image?.data && /^https:\/\//i.test(input.image.data)) {
    // A pasted link is fetched into Cloudinary so the story doesn't hotlink;
    // when hosting can't take it the link itself is stored — after checking
    // it actually serves an image.
    const uploaded = await uploadImage(input.image.data, "gmi/articles");
    if (uploaded) {
      image = uploaded;
    } else {
      const check = await checkRemoteImage(input.image.data);
      if (check === "ok") {
        image = input.image.data;
      } else if (check === "not-image") {
        return { error: "That link doesn't point to an image — paste its direct URL." };
      } else {
        return { error: "That image URL couldn't be fetched — check the link and try again." };
      }
    }
  } else if (input.image?.data) {
    return { error: "Use an https image URL or upload an image file." };
  }
  if (image && typeof image === "string") image = featureImageUrl(image);

  // Featured-image caption/credit and picker provenance. `imageMeta` records
  // reuse rights for imported images — an unverified one can't be submitted
  // or published until an editor clears or replaces it.
  const imageCaption = String(input.imageCaption ?? "").trim().slice(0, 300);
  const imageCredit = String(input.imageCredit ?? "").trim().slice(0, 200);
  let imageMeta: ImageMeta | undefined;
  if (input.imageMeta && typeof input.imageMeta === "object") {
    const meta = input.imageMeta;
    const usageStatus =
      meta.usageStatus === "unverified" || meta.usageStatus === "cleared" || meta.usageStatus === "rejected"
        ? meta.usageStatus
        : "";
    const cleaned: ImageMeta = {
      ...(String(meta.provider ?? "").trim()
        ? { provider: String(meta.provider).trim().slice(0, 40) }
        : {}),
      ...(String(meta.providerLabel ?? "").trim()
        ? { providerLabel: String(meta.providerLabel).trim().slice(0, 80) }
        : {}),
      ...(/^https:\/\//i.test(String(meta.sourceUrl ?? "").trim())
        ? { sourceUrl: String(meta.sourceUrl).trim().slice(0, 1000) }
        : {}),
      ...(String(meta.license ?? "").trim()
        ? { license: String(meta.license).trim().slice(0, 120) }
        : {}),
      ...(/^https?:\/\//i.test(String(meta.licenseUrl ?? "").trim())
        ? { licenseUrl: String(meta.licenseUrl).trim().slice(0, 500) }
        : {}),
      ...(usageStatus ? { usageStatus } : {}),
    };
    if (Object.keys(cleaned).length) imageMeta = cleaned;
  }
  // Private draft saves stay lenient; submit and publish paths are strict.
  if (!opts.draft && image !== null && imageMeta?.usageStatus === "unverified") {
    return {
      error: "Resolve the featured image's usage rights first — mark it cleared or pick another image.",
    };
  }

  const publishDate = input.publishAt ? new Date(input.publishAt) : null;
  const publishedAt = publishDate && !Number.isNaN(publishDate.getTime()) ? publishDate : undefined;

  // Paid access level. A deep-dive defaults to Premium Plus; explicit
  // accessLevel values win. The premium flag remains the legacy signal and
  // is kept in sync so older premium surfaces behave identically.
  const accessLevel: AccessLevel = isAccessLevel(input.accessLevel)
    ? input.accessLevel
    : articleType === "deep-dive"
      ? "premium-plus"
      : input.premium
        ? "premium"
        : "public";
  const premium = Boolean(input.premium) || accessLevel !== "public";

  // Members-first window — validated against the requested publish date;
  // stored as UTC instants on the article.
  const earlyAccessResult = sanitizeEarlyAccess(input.earlyAccess, {
    publishAt: publishedAt,
    breaking: Boolean(input.breaking),
  });
  if (earlyAccessResult.error) return { error: earlyAccessResult.error };
  const earlyAccess = earlyAccessResult.earlyAccess;

  // Deep-dive report extras.
  const executiveSummary = String(input.executiveSummary ?? "").trim().slice(0, 1200);
  const keyTakeaways = cleanKeyTakeaways(input.keyTakeaways);
  const previewBlocks = cleanPreviewBlocks(input.previewBlocks);

  const words = (stripHtml(body.join(" ")) + " " + lead).split(/\s+/).filter(Boolean).length;
  return {
    fields: {
      title,
      section,
      sectionId: desk._id,
      ...(subsection ? { subsection, subsectionId } : {}),
      articleType,
      accessLevel,
      ...(earlyAccess ? { earlyAccess } : {}),
      ...(articleType === "deep-dive" && executiveSummary ? { executiveSummary } : {}),
      ...(articleType === "deep-dive" && keyTakeaways.length ? { keyTakeaways } : {}),
      ...(articleType === "deep-dive" ? { previewBlocks } : {}),
      ...(relatedSectionDocs.length
        ? {
            relatedSections: relatedSectionDocs.map((doc) => doc.slug),
            relatedSectionIds: relatedSectionDocs.map((doc) => doc._id),
          }
        : {}),
      ...(relatedSubsectionDocs.length
        ? {
            relatedSubsections: relatedSubsectionSlugs.map((pair) => pair.slug),
            relatedSubsectionIds: relatedSubsectionDocs.map((doc) => doc._id),
          }
        : {}),
      ...(locations.length ? { locations } : {}),
      ...(topics.length ? { topics } : {}),
      ...(seriesId ? { seriesId, seriesSlug: seriesSlugOut, seriesName } : {}),
      ...(input.sponsored ? { sponsored: true } : {}),
      commentsEnabled: input.commentsEnabled !== false,
      commentModeration:
        input.commentModeration === "pre" || input.commentModeration === "post"
          ? input.commentModeration
          : "inherit",
      dek,
      author,
      authorType,
      ...(authorId ? { authorId } : {}),
      ...(authorSlugStored ? { authorSlug: authorSlugStored } : {}),
      ...(externalAuthors ? { externalAuthors } : {}),
      ...(editorialDeskId && editorialDeskSlug
        ? { editorialDeskId, editorialDeskSlug }
        : {}),
      city,
      lead,
      body,
      tags,
      sources,
      related,
      seo,
      breaking: Boolean(input.breaking),
      premium,
      pullQuote,
      ...(authors.length ? { authors } : {}),
      ...(authorIds?.length ? { authorIds } : {}),
      ...(coAuthorSlugs?.some(Boolean) ? { coAuthorSlugs } : {}),
      ...(String(input.imageAlt ?? "").trim()
        ? { imageAlt: String(input.imageAlt ?? "").trim().slice(0, 200) }
        : {}),
      ...(imageCaption ? { imageCaption } : {}),
      ...(imageCredit ? { imageCredit } : {}),
      ...(imageMeta ? { imageMeta } : {}),
      readMinutes: Math.max(1, Math.round(words / 60)),
      publishedAt,
      ...(input.notify?.enabled
        ? {
            notifyOnPublish: {
              enabled: true,
              ...(input.notify.title?.trim() ? { title: input.notify.title.trim().slice(0, 120) } : {}),
              ...(input.notify.body?.trim() ? { body: input.notify.body.trim().slice(0, 320) } : {}),
              ...(input.notify.image?.trim() ? { image: input.notify.image.trim() } : {}),
              audience: input.notify.audience,
              channels: input.notify.channels?.length ? input.notify.channels : ["IN_APP"],
              breaking: Boolean(input.notify.breaking),
            } satisfies NotifyOnPublish,
          }
        : {}),
      image,
    },
  };
}

export async function insertArticle(
  input: ArticleInput,
  // The account filing the story — recorded as `createdBy` for editorial
  // accountability; the public authorship comes from the prepared fields.
  creatorId: string,
): Promise<{ slug: string; scheduled: boolean } | { error: string }> {
  await connect();
  // The direct-publish path is admin-only, so crediting another account is
  // permitted here.
  const prepared = await prepareArticle(input, { id: creatorId, role: "admin" });
  if ("error" in prepared) return prepared;
  const { image, pullQuote, ...fields } = prepared.fields;
  // An early-access start instant doubles as the go-live time — the story
  // enters its members-only window the moment it publishes.
  const publishedAt = fields.earlyAccess?.startAt ?? fields.publishedAt ?? new Date();

  // Headlines often repeat, so the slug gets a numeric suffix until it is free.
  const base = slugify(input.slug?.trim() || fields.title) || "story";
  let slug = base;
  for (let n = 2; await collections.articles.findOne({ slug }, { projection: { _id: 1 } }); n += 1) {
    slug = `${base}-${n}`;
  }

  await collections.articles.insertOne({
    ...fields,
    slug,
    sourceType:
      input.sourceType === "rss" || input.sourceType === "web-story"
        ? input.sourceType
        : input.discoveryId
          ? "rss"
          : "staff",
    createdBy: creatorId,
    publishedAt,
    reads: 0,
    // Admin direct-publish path — already live, so stamp the review block
    // immediately; the approval queue never sees this story.
    review: {
      status: publishedAt.getTime() > Date.now() ? "scheduled" : "published",
      revision: 0,
      updatedAt: new Date(),
    },
    ...(image ? { image } : {}),
    ...(pullQuote === false || typeof pullQuote === "string" ? { pullQuote } : {}),
  });
  return { slug, scheduled: publishedAt.getTime() > Date.now() };
}

// Only the author can change a story. The slug stays fixed, and the publish date and
// image are kept unless the submission changes them.
export async function updateArticle(
  slug: string,
  input: ArticleInput,
  userId: string,
): Promise<{ slug: string } | { error: string }> {
  await connect();
  const existing = await collections.articles.findOne(
    { slug },
    { projection: { authorId: 1, createdBy: 1, publishedAt: 1 } },
  );
  if (storyOwnerId(existing ?? {}) !== userId) {
    return { error: "You can only edit your own stories." };
  }
  if (!existing?.publishedAt) {
    return { error: "Only published stories can be published directly. Submit this story for review instead." };
  }
  // The direct publish-edit path is admin-only (saveStoryEdits).
  const prepared = await prepareArticle(input, { id: userId, role: "admin" });
  if ("error" in prepared) return prepared;
  const {
    image,
    publishedAt,
    notifyOnPublish,
    pullQuote,
    authors,
    authorIds,
    coAuthorSlugs,
    imageAlt,
    imageCaption,
    imageCredit,
    imageMeta,
    ...fields
  } = prepared.fields;
  const unset: Record<string, string> = {};
  if (image === null) unset.image = "";
  // Cleared alt text removes the field; a non-empty value is set below.
  if (!imageAlt) unset.imageAlt = "";
  // Caption/credit/provenance clear the same way; removing the image strips
  // all of them even if the form still carries stale metadata.
  if (!imageCaption || image === null) unset.imageCaption = "";
  if (!imageCredit || image === null) unset.imageCredit = "";
  if (!imageMeta || image === null) unset.imageMeta = "";
  // Clearing the stored quote restores the automatic pick on the next read.
  if (pullQuote === null) unset.pullQuote = "";
  // An emptied co-author list removes the stored names and matched ids.
  if (!authors?.length) {
    unset.authors = "";
    unset.authorIds = "";
    unset.coAuthorSlugs = "";
  }
  // Switching author type clears the fields of the type being left behind —
  // public authorship and internal accountability stay independent. Saving a
  // real author type also resolves any migration review flag.
  unset.attributionFlagged = "";
  if (fields.authorType !== "registered") {
    unset.authorId = "";
    unset.authorSlug = "";
    unset.authors = "";
    unset.authorIds = "";
    unset.coAuthorSlugs = "";
  }
  if (fields.authorType !== "external") unset.externalAuthors = "";
  if (fields.authorType !== "desk") {
    unset.editorialDeskId = "";
    unset.editorialDeskSlug = "";
  }
  // A cleared subsection removes both fields from the stored story.
  if (!fields.subsection) {
    unset.subsection = "";
    unset.subsectionId = "";
  }
  // Disabling reader notifications removes the marker so a later publish
  // can't fire a stale alert.
  if (!notifyOnPublish) unset.notifyOnPublish = "";
  // Cleared classification fields remove the stored copies entirely.
  if (!fields.relatedSectionIds?.length) {
    unset.relatedSections = "";
    unset.relatedSectionIds = "";
  }
  if (!fields.relatedSubsectionIds?.length) {
    unset.relatedSubsections = "";
    unset.relatedSubsectionIds = "";
  }
  if (!fields.locations?.length) unset.locations = "";
  if (!fields.topics?.length) unset.topics = "";
  if (!fields.seriesId) {
    unset.seriesId = "";
    unset.seriesSlug = "";
    unset.seriesName = "";
  }
  if (!fields.sponsored) unset.sponsored = "";
  // Turning off early access removes the window entirely.
  if (!fields.earlyAccess) unset.earlyAccess = "";
  // Leaving the deep-dive type clears its report-only extras.
  if (fields.articleType !== "deep-dive" || !fields.executiveSummary) {
    unset.executiveSummary = "";
  }
  if (fields.articleType !== "deep-dive" || !fields.keyTakeaways?.length) {
    unset.keyTakeaways = "";
  }
  if (fields.articleType !== "deep-dive") unset.previewBlocks = "";
  await collections.articles.updateOne(
    { slug, ...storyOwnerFilter(userId) },
    {
      $set: {
        ...fields,
        updatedAt: new Date(),
        // Legacy docs pick up their `createdBy` stamp on the first edit.
        ...(existing && !existing.createdBy ? { createdBy: userId } : {}),
        ...(publishedAt ? { publishedAt } : {}),
        ...(image ? { image } : {}),
        ...(pullQuote === false || typeof pullQuote === "string" ? { pullQuote } : {}),
        ...(notifyOnPublish ? { notifyOnPublish } : {}),
        ...(authors?.length ? { authors } : {}),
        ...(authorIds?.length ? { authorIds } : {}),
        ...(coAuthorSlugs?.some(Boolean) ? { coAuthorSlugs } : {}),
        ...(imageAlt ? { imageAlt } : {}),
        ...(imageCaption ? { imageCaption } : {}),
        ...(imageCredit ? { imageCredit } : {}),
        ...(imageMeta ? { imageMeta } : {}),
      },
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    },
  );
  // An edited story makes existing narration stale — recompute the hash
  // against the new text and flag the audio doc when it no longer matches.
  import("./audio/service")
    .then(({ flagAudioIfChanged }) =>
      flagAudioIfChanged(slug, {
        title: fields.title,
        dek: fields.dek,
        lead: fields.lead,
        body: fields.body,
      }),
    )
    .catch(() => {});
  return { slug };
}

export async function deleteArticle(slug: string, userId: string): Promise<{ ok: true } | { error: string }> {
  await connect();
  const result = await collections.articles.deleteOne({ slug, ...storyOwnerFilter(userId) });
  return result.deletedCount ? { ok: true } : { error: "You can only delete your own stories." };
}

// Stored early-access instants → the datetime-local strings the form binds.
// datetime-local carries no zone, so instants are rendered in server-local
// time — the same convention publishAt uses on the way back in.
const toLocalInput = (value: Date | string | null | undefined) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

function editableEarlyAccess(ea?: {
  enabled?: boolean;
  startAt?: Date | string | null;
  releaseAt?: Date | string | null;
  finalAccess?: string;
} | null): EditableArticle["earlyAccess"] | undefined {
  if (!ea?.enabled) return undefined;
  return {
    enabled: true,
    startAt: toLocalInput(ea.startAt),
    releaseAt: toLocalInput(ea.releaseAt),
    finalAccess: isAccessLevel(ea.finalAccess) ? ea.finalAccess : "public",
  };
}

export async function fetchEditableArticle(slug: string, userId: string): Promise<EditableArticle | null> {
  await connect();
  await io();
  const doc = (await collections.articles.findOne({
    slug,
    ...storyOwnerFilter(userId),
  })) as unknown as StoredArticle | null;
  if (!doc) return null;

  // A live story's edits live in articleRevisions, not the public document —
  // the form must open the pending revision's content, not the published one.
  // Priority: the saved draft revision, then the revision under review.
  const revToLoad = doc.review?.draftRev ?? doc.review?.revision;
  const revision =
    doc.publishedAt && revToLoad
      ? await collections.articleRevisions.findOne({ articleId: doc._id, rev: revToLoad })
      : null;
  const source = (revision?.content ?? null) as
    | {
        title: string;
        dek: string;
        lead: string;
        body: string[];
        author: string;
        authorType?: string;
        authorId?: string;
        externalAuthors?: ExternalAuthor[];
        editorialDeskId?: ObjectId | string;
        editorialDeskSlug?: string;
        authors?: string[];
        city: string;
        section: string;
        subsection?: string;
        relatedSections?: string[];
        relatedSectionIds?: (ObjectId | string)[];
        relatedSubsections?: string[];
        relatedSubsectionIds?: (ObjectId | string)[];
        articleType?: string;
        locations?: ArticleLocation[];
        topics?: string[];
        seriesId?: ObjectId;
        sponsored?: boolean;
        tags?: string[];
        sources?: { label: string; url: string }[];
        related?: string[];
        seo?: { title?: string; description?: string };
        breaking?: boolean;
        premium?: boolean;
        accessLevel?: string;
        earlyAccess?: {
          enabled?: boolean;
          startAt?: Date | string | null;
          releaseAt?: Date | string;
          finalAccess?: string;
        };
        executiveSummary?: string;
        keyTakeaways?: string[];
        previewBlocks?: number;
        pullQuote?: string | false | null;
        image?: string | null;
        imageAlt?: string;
        imageCaption?: string;
        imageCredit?: string;
        imageMeta?: ImageMeta;
        notifyOnPublish?: unknown;
      }
    | null;

  // Rebuild the editor's classification fields from whatever the live doc or
  // the open revision carries — ids resolve back to slugs through the tree.
  const pickLocation = (loc: ArticleLocation) =>
    loc.kind === "region"
      ? { regionId: loc.id, district: loc.district }
      : {
          countryId: loc.countryId ?? loc.id,
          ...(loc.stateId ? { stateId: loc.stateId } : {}),
          ...(loc.kind === "city" ? { cityId: loc.id } : {}),
          ...(loc.district ? { district: loc.district } : {}),
        };
  const classifyFrom = async (fields: {
    relatedSections?: string[];
    relatedSubsections?: string[];
    relatedSectionIds?: (ObjectId | string)[];
    relatedSubsectionIds?: (ObjectId | string)[];
    articleType?: string;
    locations?: ArticleLocation[];
    topics?: string[];
    seriesId?: ObjectId;
    seriesSlug?: string;
    sponsored?: boolean;
  }) => {
    // Revision snapshots store ids — resolve their slugs so the form can
    // show names. Older docs may store slugs only; either way we land on
    // section+slug pairs the editor understands.
    const subDocIds = (fields.relatedSubsectionIds ?? []).map(String).filter(ObjectId.isValid);
    const subDocs = subDocIds.length
      ? await collections.sections
          .find({ _id: { $in: subDocIds.map((id) => new ObjectId(id)) } })
          .toArray()
      : // Slug storage — look up each sub among the related sections' children.
        (fields.relatedSubsections ?? []).length && (fields.relatedSections ?? []).length
        ? await collections.sections
            .find({ slug: { $in: fields.relatedSubsections } })
            .toArray()
            .then((docs) =>
              docs.filter((d) => d.parent),
            )
        : [];
    const parentDocs = subDocs.length
      ? await collections.sections
          .find({
            _id: {
              $in: subDocs
                .map((d) => d.parent)
                .filter((p): p is ObjectId => Boolean(p)),
            },
          })
          .toArray()
      : [];
    const parentSlugById = new Map(parentDocs.map((d) => [String(d._id), d.slug]));
    const relatedSubsections = subDocs
      .map((sub) => ({
        section: parentSlugById.get(String(sub.parent)) ?? "",
        slug: sub.slug,
      }))
      .filter(
        (pair) =>
          pair.section &&
          (fields.relatedSubsections?.length
            ? fields.relatedSubsections.includes(pair.slug)
            : true) &&
          (fields.relatedSections?.length
            ? fields.relatedSections.includes(pair.section)
            : false),
      );
    const seriesSlug =
      fields.seriesSlug ??
      (fields.seriesId
        ? (
            await collections.series.findOne(
              { _id: fields.seriesId },
              { projection: { slug: 1 } },
            )
          )?.slug
        : undefined);
    return {
      articleType: isArticleType(fields.articleType) ? fields.articleType : DEFAULT_ARTICLE_TYPE,
      relatedSections: fields.relatedSections ?? [],
      relatedSubsections,
      locations: (fields.locations ?? []).map(pickLocation),
      topics: fields.topics ?? [],
      series: seriesSlug ?? "",
      sponsored: Boolean(fields.sponsored),
    };
  };

  const related = await fetchArticlesBySlugs(source ? (source.related ?? []) : (doc.related ?? []));
  if (source) {
    const classification = await classifyFrom(source);
    return {
      slug: doc.slug,
      publishedAt: doc.publishedAt?.toISOString(),
      title: source.title,
      dek: source.dek,
      lead: source.lead,
      body: source.body,
      section: source.section,
      subsection: source.subsection ?? "",
      author: source.author,
      authorType: isAuthorType(source.authorType) ? source.authorType : "registered",
      authorId: source.authorId ?? "",
      externalAuthors: source.externalAuthors ?? [],
      editorialDeskId: source.editorialDeskId ? String(source.editorialDeskId) : "",
      editorialDeskSlug: source.editorialDeskSlug ?? "",
      city: source.city,
      tags: source.tags ?? [],
      sources: source.sources ?? [],
      related: related.map(({ slug, title, sectionName }) => ({ slug, title, sectionName })),
      seo: source.seo ?? {},
      breaking: Boolean(source.breaking),
      premium: Boolean(source.premium),
      accessLevel: source.accessLevel,
      earlyAccess: editableEarlyAccess(source.earlyAccess),
      executiveSummary: source.executiveSummary ?? "",
      keyTakeaways: source.keyTakeaways ?? [],
      previewBlocks: source.previewBlocks,
      pullQuote: source.pullQuote ?? undefined,
      image: typeof source.image === "string" ? source.image : null,
      imageAlt: source.imageAlt ?? "",
      imageCaption: source.imageCaption ?? "",
      imageCredit: source.imageCredit ?? "",
      imageMeta: source.imageMeta ?? undefined,
      notify: (source.notifyOnPublish as EditableArticle["notify"]) ?? undefined,
      coAuthors: source.authors ?? [],
      ...classification,
    };
  }
  const classification = await classifyFrom(doc);
  return {
    slug: doc.slug,
    publishedAt: doc.publishedAt?.toISOString(),
    title: doc.title,
    dek: doc.dek,
    lead: doc.lead ?? "",
    body: doc.body,
    section: doc.section,
    subsection: doc.subsection ?? "",
    author: doc.author,
    authorType: doc.authorType ?? "registered",
    authorId: doc.authorId ?? "",
    externalAuthors: doc.externalAuthors ?? [],
    editorialDeskId: doc.editorialDeskId ? String(doc.editorialDeskId) : "",
    editorialDeskSlug: doc.editorialDeskSlug ?? "",
    city: doc.city,
    tags: doc.tags ?? [],
    sources: doc.sources ?? [],
    related: related.map(({ slug, title, sectionName }) => ({ slug, title, sectionName })),
    seo: doc.seo ?? {},
    breaking: Boolean(doc.breaking),
    premium: Boolean(doc.premium),
    accessLevel: doc.accessLevel,
    earlyAccess: editableEarlyAccess(doc.earlyAccess),
    executiveSummary: doc.executiveSummary ?? "",
    keyTakeaways: doc.keyTakeaways ?? [],
    previewBlocks: doc.previewBlocks,
    pullQuote: doc.pullQuote ?? undefined,
    image: doc.image ?? null,
    imageAlt: doc.imageAlt ?? "",
    imageCaption: doc.imageCaption ?? "",
    imageCredit: doc.imageCredit ?? "",
    imageMeta: doc.imageMeta ?? undefined,
    notify: (doc.notifyOnPublish as EditableArticle["notify"]) ?? undefined,
    coAuthors: doc.authors ?? [],
    ...classification,
  };
}

const VALID_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const newsletterId = (letter: string) =>
  NEWSLETTERS.some((item) => item.id === letter) ? letter : "briefing";

// Records an email on the subscribers list and enrols it in one newsletter.
// `added` tells callers the letter is new — used to send the confirmation
// email only once, not on every repeat click.
export async function insertSubscriber(
  emailField: unknown,
  letter = "briefing",
): Promise<{ ok: true; added: boolean } | { error: string }> {
  await connect();
  const email = String(emailField || "").trim().toLowerCase();
  if (!VALID_EMAIL.test(email)) {
    return { error: "Enter a valid email address." };
  }

  try {
    const result = await collections.subscribers.updateOne(
      { email },
      {
        $addToSet: { letters: newsletterId(letter) },
        $setOnInsert: { email, subscribedAt: new Date() },
      },
      { upsert: true },
    );
    return { ok: true, added: result.upsertedCount > 0 || result.modifiedCount > 0 };
  } catch (error) {
    // Two simultaneous sign-ups for one address: the other request already saved it.
    if ((error as { code?: number }).code !== 11000) throw error;
    return { ok: true, added: false };
  }
}

// The newsletters an address is subscribed to. Missing docs / older docs
// without a letters array simply have none.
export async function fetchSubscriberLetters(emailField: unknown): Promise<string[]> {
  await connect();
  await io();
  const email = String(emailField || "").trim().toLowerCase();
  if (!email) return [];
  const doc = await collections.subscribers.findOne(
    { email },
    { projection: { letters: 1 } },
  );
  return Array.isArray(doc?.letters)
    ? doc.letters.filter((id): id is string => typeof id === "string")
    : [];
}

// Adds or removes one newsletter on the address' subscription. Unsubscribing
// never creates a doc; subscribing upserts so guest sign-ups work too.
// `added` is true only when a subscribe actually changed the stored list.
export async function setNewsletterSubscription(
  emailField: unknown,
  letter: string,
  on: boolean,
): Promise<{ ok: true; added?: boolean } | { error: string }> {
  await connect();
  const email = String(emailField || "").trim().toLowerCase();
  if (!VALID_EMAIL.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (!NEWSLETTERS.some((item) => item.id === letter)) {
    return { error: "Unknown newsletter." };
  }
  const result = await collections.subscribers.updateOne(
    { email },
    on
      ? { $addToSet: { letters: letter }, $setOnInsert: { email, subscribedAt: new Date() } }
      : { $pull: { letters: letter } },
    { upsert: on },
  );
  return { ok: true, added: on && (result.upsertedCount > 0 || result.modifiedCount > 0) };
}

// The email formats an address picked on /newsletters, keyed by newsletter id.
export async function fetchSubscriberFormats(emailField: unknown): Promise<Record<string, string>> {
  await connect();
  await io();
  const email = String(emailField || "").trim().toLowerCase();
  if (!email) return {};
  const doc = await collections.subscribers.findOne(
    { email },
    { projection: { letterFormats: 1 } },
  );
  // Stored values may be legacy ids ("daily", "classic", …) — normalise on
  // read so existing preferences map onto the new format set.
  return Object.fromEntries(
    Object.entries(doc?.letterFormats ?? {})
      .filter(
        ([id, fmt]) =>
          NEWSLETTERS.some((item) => item.id === id) &&
          EMAIL_FORMATS.some((f) => f.id === normalizeFormatId(String(fmt))),
      )
      .map(([id, fmt]) => [id, normalizeFormatId(String(fmt))]),
  );
}

// Stores one newsletter's email format. Entitlement is checked by the caller
// (server action) against the reader's plan.
export async function setSubscriberFormat(
  emailField: unknown,
  letter: string,
  format: string,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  const email = String(emailField || "").trim().toLowerCase();
  if (!VALID_EMAIL.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (!NEWSLETTERS.some((item) => item.id === letter)) {
    return { error: "Unknown newsletter." };
  }
  const formatId = normalizeFormatId(format);
  if (!EMAIL_FORMATS.some((item) => item.id === formatId)) {
    return { error: "Unknown format." };
  }
  await collections.subscribers.updateOne(
    { email },
    {
      $set: { [`letterFormats.${letter}`]: formatId },
      $setOnInsert: { email, subscribedAt: new Date() },
    },
    { upsert: true },
  );
  return { ok: true };
}

// Delivery times the address picked per newsletter, keyed by letter id.
export async function fetchSubscriberTimes(emailField: unknown): Promise<Record<string, string>> {
  await connect();
  await io();
  const email = String(emailField || "").trim().toLowerCase();
  if (!email) return {};
  const doc = await collections.subscribers.findOne(
    { email },
    { projection: { letterTimes: 1 } },
  );
  const times = doc?.letterTimes;
  if (!times || typeof times !== "object") return {};
  return Object.fromEntries(
    Object.entries(times).filter(
      ([id, time]) => NEWSLETTERS.some((item) => item.id === id) && typeof time === "string",
    ),
  );
}

// Stores (or clears, with null) one newsletter's delivery time, plus the IANA
// zone that time is expressed in so the delivery cron can evaluate it locally.
export async function setSubscriberLetterTime(
  emailField: unknown,
  letter: string,
  time: string | null,
  timeZone?: string,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  const email = String(emailField || "").trim().toLowerCase();
  if (!VALID_EMAIL.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (!NEWSLETTERS.some((item) => item.id === letter)) {
    return { error: "Unknown newsletter." };
  }
  const sets: Record<string, string> = {};
  if (time) sets[`letterTimes.${letter}`] = time;
  if (timeZone) sets.timeZone = timeZone;
  await collections.subscribers.updateOne(
    { email },
    {
      ...(Object.keys(sets).length ? { $set: sets } : {}),
      ...(!time ? { $unset: { [`letterTimes.${letter}`]: "" } } : {}),
      $setOnInsert: { email, subscribedAt: new Date() },
    },
    { upsert: true },
  );
  return { ok: true };
}

// The reader's single global delivery time — one "HH:MM" that applies to
// every newsletter, expressed in timeZone. Null when they use the default.
export async function fetchSubscriberSendTime(
  emailField: unknown,
): Promise<{ time: string | null; timeZone: string | null }> {
  await connect();
  await io();
  const email = String(emailField || "").trim().toLowerCase();
  if (!email) return { time: null, timeZone: null };
  const doc = await collections.subscribers.findOne(
    { email },
    { projection: { sendTime: 1, timeZone: 1 } },
  );
  return {
    time: typeof doc?.sendTime === "string" && doc.sendTime ? doc.sendTime : null,
    timeZone: typeof doc?.timeZone === "string" && doc.timeZone ? doc.timeZone : null,
  };
}

// Stores (or clears, with null) the reader's global delivery time and the
// IANA zone it's expressed in. Cleared means "back to the default send time".
export async function setSubscriberSendTime(
  emailField: unknown,
  time: string | null,
  timeZone?: string,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  const email = String(emailField || "").trim().toLowerCase();
  if (!VALID_EMAIL.test(email)) {
    return { error: "Enter a valid email address." };
  }
  const sets: Record<string, string> = {};
  if (time) sets.sendTime = time;
  if (timeZone) sets.timeZone = timeZone;
  await collections.subscribers.updateOne(
    { email },
    {
      ...(Object.keys(sets).length ? { $set: sets } : {}),
      ...(!time ? { $unset: { sendTime: "" } } : {}),
      $setOnInsert: { email, subscribedAt: new Date() },
    },
    { upsert: true },
  );
  return { ok: true };
}

// Logs one attempted newsletter email. Called by the email layer after each
// send so the admin dashboard can show whether a reader actually got it.
export async function recordDelivery(
  emailField: unknown,
  letter: string,
  status: "sent" | "skipped" | "failed",
  kind: "confirm" | "issue" = "confirm",
): Promise<void> {
  await connect();
  const email = String(emailField || "").trim().toLowerCase();
  if (!VALID_EMAIL.test(email)) return;
  await collections.deliveries.insertOne({
    email,
    letter,
    kind,
    status,
    sentAt: new Date(),
  });
}

export type AdminLetterStatus = {
  id: string;
  name: string;
  cadence: string;
  formatName: string;
  // "pending" means no issue was ever recorded for this reader/letter pair;
  // "confirmed" means the subscribe email went out but no issue has yet.
  status: "sent" | "skipped" | "failed" | "confirmed" | "pending";
  sentAt?: string;
};

export type AdminSubscriber = {
  email: string;
  name?: string;
  subscribedAt?: string;
  sendTime?: string;
  timeZone?: string;
  letters: AdminLetterStatus[];
};

// Every subscriber row for the admin dashboard, joined with the newest
// delivery per letter and the reader's account name when one exists.
export async function fetchSubscriberDashboard(): Promise<AdminSubscriber[]> {
  await connect();
  await io();
  const [subs, deliveries] = await Promise.all([
    collections.subscribers.find({}).sort({ subscribedAt: -1 }).toArray(),
    collections.deliveries
      .find({}, { projection: { email: 1, letter: 1, kind: 1, status: 1, sentAt: 1 } })
      .sort({ sentAt: -1 })
      .toArray(),
  ]);
  const users = await collections.users
    .find({ email: { $in: subs.map((sub) => sub.email) } }, { projection: { email: 1, name: 1 } })
    .toArray();
  const names = new Map(users.map((user) => [user.email, user.name as string | undefined]));

  // Deliveries arrive newest-first, so the first hit per pair+kind is the
  // latest. Issue sends and confirmation sends are tracked separately — a
  // letter only counts as "sent" once an actual issue went out.
  const latest = new Map<string, { status: AdminLetterStatus["status"]; sentAt: Date }>();
  for (const d of deliveries) {
    const key = `${d.email} ${d.letter} ${d.kind}`;
    if (!latest.has(key)) latest.set(key, { status: d.status, sentAt: d.sentAt });
  }

  const letterById = new Map(NEWSLETTERS.map((letter) => [letter.id, letter]));
  return subs.map((sub) => ({
    email: sub.email,
    name: names.get(sub.email),
    subscribedAt: sub.subscribedAt?.toISOString(),
    sendTime: sub.sendTime,
    timeZone: sub.timeZone,
    letters: (Array.isArray(sub.letters) ? sub.letters : [])
      .filter((id): id is string => typeof id === "string")
      .map((id) => {
        const letter = letterById.get(id);
        const key = `${sub.email} ${id}`;
        const issue = latest.get(`${key} issue`);
        const markedDate = sub.letterLastSent?.[id];
        // Issues sent before delivery logging was added only left a
        // letterLastSent date — still counts as sent.
        const status: AdminLetterStatus["status"] = issue
          ? issue.status
          : markedDate
            ? "sent"
            : latest.has(`${key} confirm`)
              ? "confirmed"
              : "pending";
        const fmtId = sub.letterFormats?.[id];
        return {
          id,
          name: letter?.name ?? id,
          cadence: letter?.cadence ?? "",

          formatName:
            EMAIL_FORMATS.find((item) => item.id === (fmtId ? normalizeFormatId(fmtId) : EMAIL_FORMATS[0].id))
              ?.name ?? EMAIL_FORMATS[0].name,
          status,
          ...(issue
            ? { sentAt: issue.sentAt.toISOString() }
            : markedDate
              ? { sentAt: markedDate }
              : {}),
        };
      }),
  }));
}

export type DeliveryDay = {
  date: string; // "YYYY-MM-DD", UTC
  label: string; // "11/24"
  sent: number;
  failed: number;
  skipped: number;
};

// Per-day newsletter email counts for the admin dashboard. Days with no sends
// still get a row so the chart shows the full window.
export async function fetchDailyDeliveries(days = 14): Promise<DeliveryDay[]> {
  await connect();
  await io();
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const since = new Date(today.getTime() - (days - 1) * 86_400_000);
  const rows = await collections.deliveries
    .aggregate<{ _id: string; sent: number; failed: number; skipped: number }>([
      { $match: { sentAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$sentAt" } },
          sent: { $sum: { $cond: [{ $eq: ["$status", "sent"] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
          skipped: { $sum: { $cond: [{ $eq: ["$status", "skipped"] }, 1, 0] } },
        },
      },
    ])
    .toArray();
  const byDate = new Map(rows.map((row) => [row._id, row]));
  const out: DeliveryDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(today.getTime() - i * 86_400_000);
    const date = day.toISOString().slice(0, 10);
    const row = byDate.get(date);
    out.push({
      date,
      label: `${String(day.getUTCMonth() + 1).padStart(2, "0")}/${String(day.getUTCDate()).padStart(2, "0")}`,
      sent: row?.sent ?? 0,
      failed: row?.failed ?? 0,
      skipped: row?.skipped ?? 0,
    });
  }
  return out;
}

export type DeliveryRow = {
  email: string;
  letter: string;
  kind: "confirm" | "issue";
  status: "sent" | "skipped" | "failed";
  sentAt: string;
};

// Every delivery attempt logged on one UTC date ("YYYY-MM-DD") — the per-day
// drill-down under the "Emails sent" chart on the admin dashboard.
export async function fetchDeliveriesForDay(date: string): Promise<DeliveryRow[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  await connect();
  await io();
  const start = new Date(`${date}T00:00:00.000Z`);
  const end = new Date(start.getTime() + 86_400_000);
  const rows = await collections.deliveries
    .find({ sentAt: { $gte: start, $lt: end } })
    .sort({ sentAt: -1 })
    .limit(500)
    .toArray();
  return rows.map((row) => ({
    email: row.email,
    letter: NEWSLETTERS.find((item) => item.id === row.letter)?.name ?? row.letter,
    kind: row.kind,
    status: row.status,
    sentAt: row.sentAt.toISOString(),
  }));
}

// ── Editorial layouts ──────────────────────────────────────────────────────
// Section/subsection pages are assembled from a `layouts` document: ordered
// content blocks resolved against one pooled article query, plus
// auto-generated collections for featured subsections.

const LAYOUT_POOL_LIMIT = 150;

const layoutDocs = () => collections.layouts;

function isUntouchedMarketSeed(doc: Pick<LayoutDoc, "blocks" | "createdAt" | "updatedAt" | "adminCustomized">) {
  return (
    doc.adminCustomized !== true &&
    doc.blocks.every((block) => block.id !== "market-pulse") &&
    doc.createdAt instanceof Date &&
    doc.updatedAt instanceof Date &&
    doc.createdAt.getTime() === doc.updatedAt.getTime()
  );
}

export async function fetchLayoutConfig(
  sectionSlug: string,
  subsectionSlug?: string,
): Promise<SectionLayoutConfig | null> {
  await connect();
  await io();
  // Subsection overrides win, then the section's own program, else defaults.
  if (subsectionSlug) {
    const own = await layoutDocs().findOne({ sectionSlug, subsectionSlug });
    if (own) {
      return {
        sectionSlug,
        subsectionSlug,
        blocks: own.blocks,
        collections: own.collections,
        ...(own.sportsExplore ? { sportsExplore: own.sportsExplore } : {}),
        ...(own.heroBanner ? { heroBanner: own.heroBanner } : {}),
      };
    }
  }
  const doc = await layoutDocs().findOne({ sectionSlug, subsectionSlug: null });
  if (doc) {
    if (!subsectionSlug && sectionSlug === "markets" && isUntouchedMarketSeed(doc)) {
      return defaultSectionConfig(sectionSlug, sectionSlug);
    }
    return {
      sectionSlug,
      ...(subsectionSlug ? { subsectionSlug } : {}),
      blocks: doc.blocks,
      collections: doc.collections,
      ...(doc.sportsExplore ? { sportsExplore: doc.sportsExplore } : {}),
      ...(doc.heroBanner ? { heroBanner: doc.heroBanner } : {}),
    };
  }
  const config = defaultSectionConfig(sectionSlug, sectionSlug);
  if (subsectionSlug) config.subsectionSlug = subsectionSlug;
  return config;
}

// Every stored config keyed "section" or "section/subsection" — the admin
// editor merges this over the stock defaults.
export async function fetchLayoutDocs(): Promise<Record<string, SectionLayoutConfig>> {
  await connect();
  await io();
  const docs = await layoutDocs().find({}).toArray();
  const out: Record<string, SectionLayoutConfig> = {};
  for (const doc of docs) {
    if (doc.pageSlug) {
      out[`page:${doc.pageSlug}`] = {
        sectionSlug: `page:${doc.pageSlug}`,
        blocks: doc.blocks,
        collections: doc.collections,
      };
      continue;
    }
    const key = doc.subsectionSlug ? `${doc.sectionSlug}/${doc.subsectionSlug}` : doc.sectionSlug;
    if (
      doc.sectionSlug === "markets" &&
      !doc.subsectionSlug &&
      isUntouchedMarketSeed(doc)
    ) {
      out[key] = defaultSectionConfig(doc.sectionSlug, doc.sectionSlug);
      continue;
    }
    out[key] = {
      sectionSlug: doc.sectionSlug,
      ...(doc.subsectionSlug ? { subsectionSlug: doc.subsectionSlug } : {}),
      blocks: doc.blocks,
      collections: doc.collections,
      ...(doc.sportsExplore ? { sportsExplore: doc.sportsExplore } : {}),
      ...(doc.heroBanner ? { heroBanner: doc.heroBanner } : {}),
    };
  }
  return out;
}

export async function fetchPageLayoutConfig(page: PageLayoutSlug): Promise<SectionLayoutConfig> {
  await connect();
  await io();
  const doc = await layoutDocs().findOne({ pageSlug: page });
  if (!doc) return defaultPageConfig(page);
  return {
    sectionSlug: `page:${page}`,
    blocks: doc.blocks,
    collections: doc.collections,
  };
}

export async function savePageLayoutConfig(
  page: PageLayoutSlug,
  input: { blocks: LayoutBlock[]; collections: CollectionsConfig },
): Promise<{ ok: true }> {
  await connect();
  await layoutDocs().updateOne(
    { pageSlug: page },
    {
      $set: {
        sectionSlug: `page:${page}`,
        subsectionSlug: null,
        pageSlug: page,
        blocks: input.blocks,
        collections: input.collections,
        updatedAt: new Date(),
      },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true },
  );
  return { ok: true };
}

export async function resetPageLayoutConfig(page: PageLayoutSlug): Promise<{ ok: true }> {
  await connect();
  await layoutDocs().deleteOne({ pageSlug: page });
  return { ok: true };
}

// The stored document for the admin editor — null means "on defaults".
export async function fetchLayoutDoc(
  sectionSlug: string,
  subsectionSlug?: string,
): Promise<SectionLayoutConfig | null> {
  await connect();
  await io();
  const doc = await layoutDocs().findOne({ sectionSlug, subsectionSlug: subsectionSlug ?? null });
  if (!doc) return null;
  if (!subsectionSlug && sectionSlug === "markets" && isUntouchedMarketSeed(doc)) return null;
  return {
    sectionSlug,
    ...(doc.subsectionSlug ? { subsectionSlug: doc.subsectionSlug } : {}),
    blocks: doc.blocks,
    collections: doc.collections,
  };
}

// Upserts a validated block program for a section or subsection.
export async function saveLayoutConfig(
  sectionSlug: string,
  subsectionSlug: string | null,
  input: Pick<SectionLayoutConfig, "blocks" | "collections" | "sportsExplore" | "heroBanner">,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  const parent = await collections.sections.findOne({ parent: null, slug: sectionSlug });
  if (!parent) return { error: "Unknown section." };
  if (subsectionSlug) {
    const child = await collections.sections.findOne({ parent: parent._id, slug: subsectionSlug });
    if (!child) return { error: "Unknown subsection." };
  }
  const set: Record<string, unknown> = {
    sectionSlug,
    subsectionSlug,
    blocks: input.blocks,
    collections: input.collections,
    adminCustomized: true,
    updatedAt: new Date(),
  };
  const unset: Record<string, ""> = {};
  if (input.sportsExplore) set.sportsExplore = input.sportsExplore;
  else unset.sportsExplore = "";
  if (input.heroBanner) set.heroBanner = input.heroBanner;
  else unset.heroBanner = "";
  await layoutDocs().updateOne(
    { sectionSlug, subsectionSlug },
    {
      $set: set,
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true },
  );
  return { ok: true };
}

// Deletes a stored config so the section falls back to the stock program.
export async function resetLayoutConfig(
  sectionSlug: string,
  subsectionSlug: string | null,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  await layoutDocs().deleteOne({ sectionSlug, subsectionSlug });
  return { ok: true };
}

// Slugs the signed-in reader has bookmarked — one lookup for the whole page.
export async function fetchSavedSlugs(userId: string, slugs: string[]): Promise<string[]> {
  if (!slugs.length) return [];
  await connect();
  await io();
  const rows = await collections.bookmarks
    .find({ userId, slug: { $in: slugs } }, { projection: { slug: 1 } })
    .toArray();
  return rows.map((row) => row.slug as string);
}

export type ResolvedBlock = {
  block: LayoutBlock;
  articles: Article[];
  subsections?: ResolvedBlock[];
  // Set on generated subsection collections — the "View all" target.
  viewAll?: string;
  // Marks blocks generated from the collections config (not editable rows).
  collection?: boolean;
};

export type SectionBundle = {
  section: Section;
  subsection?: Section;
  config: SectionLayoutConfig;
  // Ordered non-feed blocks (subsection collections already merged in).
  blocks: ResolvedBlock[];
  // The "all"-source block paginated by ?page= — the archive feed.
  feed: { block: LayoutBlock; articles: Article[]; total: number } | null;
};

// Resolves a whole section/subsection page in two Mongo queries: one pooled
// list of the newest stories (blocks pick from it in-process, deduplicated)
// plus the paginated archive slice behind the "all" feed.
export async function fetchSectionBundle(params: {
  sectionSlug: string;
  subsectionSlug?: string;
  page?: number;
  // Optional program to resolve instead of the stored one — the admin
  // editor uses it to preview unsaved drafts.
  config?: SectionLayoutConfig;
}): Promise<SectionBundle | null> {
  await connect();
  await io();
  const resolved = await resolveCategoryPath(params.sectionSlug, params.subsectionSlug);
  if (!resolved) return null;
  const { parent, child } = resolved;

  const [stored, filter, maps, children, lang] = await Promise.all([
    params.config ? Promise.resolve(null) : fetchLayoutConfig(parent.slug, child?.slug),
    categoryFilter(parent, child),
    categoryMaps(),
    collections.sections
      .find(
        { parent: parent._id, active: { $ne: false } },
        { projection: { featured: 1, order: 1, slug: 1, name: 1 } },
      )
      .sort({ order: 1 })
      .toArray() as Promise<CategoryDoc[]>,
    requestLang(),
  ]);
  const resolvedConfig = params.config ?? stored;
  const config = resolvedConfig && parent.slug === "sports"
    ? ensureSportsEditorialBlocks(resolvedConfig, child?.name ?? parent.name)
    : resolvedConfig;
  if (!config) return null;

  const page = Math.max(1, params.page || 1);
  // `enabled` may be absent on configs stored before the flag existed —
  // treat missing as enabled so older docs still render.
  const feedBlock = config.blocks.find((block) => block.enabled !== false && block.source === "all");
  const perPage = parent.slug === "sports"
    ? 10
    : feedBlock?.pageSize ?? feedBlock?.articleCount ?? FEED_PAGE_SIZE;

  const flattenBlocks = (blocks: LayoutBlock[]): LayoutBlock[] =>
    blocks.flatMap((block) => [block, ...flattenBlocks(block.subsections ?? [])]);
  const manualSlugs = flattenBlocks(config.blocks).flatMap((block) => block.selectedArticles ?? []);

  const [poolDocs, manualDocs, feedTotal, feedDocs] = await Promise.all([
    collections.articles.find(filter, LIST).sort({ publishedAt: -1 }).limit(LAYOUT_POOL_LIMIT).toArray(),
    manualSlugs.length
      ? collections.articles.find({ ...PUBLISHED(), $and: [RELEASED()], slug: { $in: manualSlugs } }, LIST).toArray()
      : Promise.resolve([]),
    feedBlock ? collections.articles.countDocuments(filter) : Promise.resolve(0),
    feedBlock
      ? collections.articles
          .find(filter, LIST)
          .sort({ publishedAt: -1 })
          .skip((page - 1) * perPage)
          .limit(perPage)
          .toArray()
      : Promise.resolve([]),
  ]);

  const pool = poolDocs as unknown as StoredArticle[];
  const manualBySlug = new Map(
    (manualDocs as unknown as StoredArticle[]).map((article) => [article.slug, article]),
  );
  const feedStored = feedDocs as unknown as StoredArticle[];

  // A story belongs to a subsection by id — primary or related — or, for
  // stories written before ids existed, by matching slug under the right
  // parent.
  const matchesSub = (article: StoredArticle, sub: CategoryDoc) =>
    String(article.subsectionId ?? "") === String(sub._id) ||
    (article.relatedSubsectionIds ?? []).some((id) => String(id) === String(sub._id)) ||
    (!article.subsectionId && article.subsection === sub.slug) ||
    (!article.subsectionId && !article.subsection && article.section === sub.slug);

  const used = new Set<string>();
  const take = (candidates: StoredArticle[], count: number, excludePreviouslyDisplayed = true) => {
    const picked = (excludePreviouslyDisplayed
      ? candidates.filter((article) => !used.has(article.slug))
      : candidates
    ).slice(0, count);
    if (excludePreviouslyDisplayed) picked.forEach((article) => used.add(article.slug));
    return picked;
  };

  const orderFor = (block: LayoutBlock, candidates: StoredArticle[]) => {
    if (block.sort === "oldest") {
      return [...candidates].sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());
    }
    if (block.sort === "most-read" || block.source === "most-read") {
      return [...candidates].sort((a, b) => b.reads - a.reads);
    }
    return candidates;
  };

  const resolveBlock = (block: LayoutBlock): StoredArticle[] => {
    let candidates = orderFor(block, pool);
    if (block.timeRangeDays) {
      const since = Date.now() - block.timeRangeDays * 24 * HOUR;
      candidates = candidates.filter((article) => article.publishedAt.getTime() >= since);
    }
    switch (block.source) {
      case "manual":
        return (block.selectedArticles ?? [])
          .map((slug) => manualBySlug.get(slug))
          .filter((article): article is StoredArticle => Boolean(article));
      case "featured": {
        const picked = (block.selectedArticles ?? [])
          .map((slug) => manualBySlug.get(slug))
          .filter((article): article is StoredArticle => Boolean(article));
        const flagged = candidates.filter((article) => article.featured || article.breaking);
        const rest = candidates.filter((article) => !article.featured && !article.breaking);
        return [...picked, ...flagged, ...rest];
      }
      case "subsection": {
        const sub = children.find((doc) => doc.slug === block.subsectionSlug);
        if (!sub) return [];
        return candidates.filter((article) => matchesSub(article, sub));
      }
      case "premium":
        return candidates.filter((article) => article.premium || article.exclusive);
      default:
        return candidates;
    }
  };

  const resolveSubsections = (block: LayoutBlock) => {
    if (!block.subsections?.length || (block.structureType ?? "single") === "single") return [];
    return [...block.subsections]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .flatMap((subsection) => {
        if (subsection.enabled === false) return [];
        if (child && subsection.source === "subsection" && subsection.subsectionSlug !== child.slug) return [];
        const deduplicate =
          subsection.excludePreviouslyDisplayedArticles !== false &&
          subsection.source !== "most-read";
        const docs = take(resolveBlock(subsection), subsection.articleCount, deduplicate);
        if (docs.length < (subsection.minArticleCount ?? 0)) return [];
        if (
          subsection.sportsWidgetType ||
          docs.length ||
          subsection.hideEmptyBlocks === false ||
          subsection.layout === "market-pulse"
        ) {
          return [{ block: subsection, docs }];
        }
        return [];
      });
  };

  // Blocks resolve to stored docs first so translations can be filled for
  // exactly the stories this page renders before present() runs.
  type PendingBlock = {
    block: LayoutBlock;
    docs: StoredArticle[];
    viewAll?: string;
    collection?: boolean;
    subsections?: PendingBlock[];
  };
  const pending: PendingBlock[] = [];
  const tasks: Array<{
    block: LayoutBlock;
    collectionSub?: CategoryDoc;
  }> = [...config.blocks]
    .filter((block) => block.enabled !== false && block.source !== "all")
    .map((block) => ({ block }));

  // Generated collections participate in the same display-order resolution
  // pass so their article exclusions respect the configured block sequence.
  if (!child && config.collections.enabled) {
    const subs = [...children]
      .sort(
        (a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || (a.order ?? 0) - (b.order ?? 0),
      )
      .slice(0, config.collections.max);
    for (const sub of subs) {
      tasks.push({
        block: {
          id: `collection-${sub.slug}`,
          title: sub.name,
          layout: config.collections.layout,
          source: "subsection",
          subsectionSlug: sub.slug,
          articleCount: config.collections.articleCount,
          displayOrder: config.collections.displayOrder,
          enabled: true,
        },
        collectionSub: sub,
      });
    }
  }

  for (const task of tasks.sort((a, b) => a.block.displayOrder - b.block.displayOrder)) {
    const { block } = task;
    const collectionSub = task.collectionSub;
    if (collectionSub) {
      const docs = take(pool.filter((article) => matchesSub(article, collectionSub)), block.articleCount);
      if (docs.length) pending.push({
        block,
        docs,
        viewAll: `/${parent.slug}/${collectionSub.slug}`,
        collection: true,
      });
      continue;
    }
    // On a subsection page the pool is already scoped; subsection blocks
    // only make sense when they name the subsection being viewed.
    if (child && block.source === "subsection" && block.subsectionSlug !== child.slug) continue;
    const subsections = resolveSubsections(block);
    if ((block.structureType ?? "single") !== "single") {
      if (
        subsections.length ||
        block.hideEmptyBlocks === false ||
        block.layout === "market-pulse"
      ) {
        pending.push({ block, docs: [], subsections });
      }
      continue;
    }
    const deduplicate = block.excludePreviouslyDisplayedArticles !== false && block.source !== "most-read";
    const docs = take(resolveBlock(block), block.articleCount, deduplicate);
    if (docs.length < (block.minArticleCount ?? 0)) continue;
    if (
      block.sportsWidgetType ||
      docs.length ||
      block.hideEmptyBlocks === false ||
      block.layout === "market-pulse"
    ) {
      pending.push({ block, docs });
    }
  }

  const flattenPending = (entries: PendingBlock[]): PendingBlock[] =>
    entries.flatMap((entry) => [entry, ...flattenPending(entry.subsections ?? [])]);
  await localizeDocs(
    [...flattenPending(pending).flatMap((entry) => entry.docs), ...feedStored],
    lang,
  );
  const show = (doc: StoredArticle) => present(doc, maps, { lang });
  const resolvePending = (entry: PendingBlock): ResolvedBlock => ({
    block: entry.block,
    articles: entry.docs.map(show),
    ...(entry.viewAll ? { viewAll: entry.viewAll } : {}),
    ...(entry.collection ? { collection: true } : {}),
    ...(entry.subsections?.length
      ? { subsections: entry.subsections.map(resolvePending) }
      : {}),
  });
  const blocks: ResolvedBlock[] = pending.map(resolvePending);

  blocks.sort((a, b) => a.block.displayOrder - b.block.displayOrder);
  const visibleFeed = feedBlock?.excludePreviouslyDisplayedArticles === false
    ? feedStored
    : feedStored.filter((article) => !used.has(article.slug));

  let feedTitle = feedBlock?.title ?? "All Articles";
  if (child && /^all .+ news$/i.test(feedTitle)) feedTitle = `All ${child.name} News`;

  return {
    section: toSection(parent),
    ...(child ? { subsection: toSection(child, parent) } : {}),
    config,
    blocks,
    feed: feedBlock && feedTotal >= (feedBlock.minArticleCount ?? 0)
      ? {
          block: { ...feedBlock, title: feedTitle },
          articles: visibleFeed.map(show),
          total: feedTotal,
        }
      : null,
  };
}

// ── Public author profiles (/author/[slug]) ────────────────────────────────
// Authors resolve from either a users document (username or slugified name)
// or a byline `author` string on articles. Only public-safe fields are read:
// `user.profile` — an explicit, opt-in public block — plus article-derived
// fallbacks. The login `email` is never exposed.

// "Priya Nair" → "priya-nair" — re-exported from ./text (the shared
// client-safe module); kept here so existing imports keep working.

export type AuthorProfile = {
  slug: string;
  name: string;
  designation?: string;
  desk?: string;
  // The desks this writer files under, most-filed first (section slugs+names).
  desks: { slug: string; name: string }[];
  location?: string;
  email?: string; // public professional address only
  bio?: string;
  experience?: string;
  expertise: string[];
  languages: string[];
  photo?: string;
  avatarSeed?: string;
  avatarStyle?: import("./generateAvatarSvg").AvatarStyle;
  articleCount: number;
  totalViews?: number;
  since?: number;
  // Set when the byline resolves to a registered account — used for follow
  // wiring (self-follow prevention) and reader↔writer matching.
  userId?: string;
  // True when the profile belongs to a journalist/editor account readers may
  // follow. Byline-only writers without an account stay read-only.
  followable: boolean;
};

export type AuthorSort = "latest" | "popular";

type UserProfileBlock = {
  title?: string;
  designation?: string;
  desk?: string;
  location?: string;
  email?: string;
  publicEmail?: string;
  bio?: string;
  experience?: string;
  expertise?: unknown;
  languages?: unknown;
  photo?: string;
};

const str = (value: unknown, max = 300): string | undefined => {
  const text = typeof value === "string" ? value.trim() : "";
  return text ? text.slice(0, max) : undefined;
};

const strList = (value: unknown, max = 12): string[] =>
  Array.isArray(value)
    ? value.map((item) => str(item, 60)).filter((item): item is string => Boolean(item)).slice(0, max)
    : [];

// Resolves a public author slug to a registered account — users.username
// first, then the slugified display name. Article byline text is never used:
// an /author page exists only for a real account, and its article list joins
// exclusively through stored ids (never createdBy, never free text).
async function resolveAuthor(
  slug: string,
): Promise<{ name: string; authorId: string } | null> {
  const user = await collections.users.findOne(
    {
      username: { $regex: `^${escapeRegex(slug)}$`, $options: "i" },
      role: { $in: EDITORIAL_DB_ROLES },
    },
    { projection: { name: 1, username: 1 } },
  );
  if (user?.name) return { name: String(user.name), authorId: String(user._id) };

  const candidates = await collections.users
    .find(
      { role: { $in: EDITORIAL_DB_ROLES } },
      { projection: { name: 1, username: 1 } },
    )
    .toArray();
  const named = candidates.find((u) => authorSlug(String(u.name ?? "")) === slug);
  if (named?.name) return { name: String(named.name), authorId: String(named._id) };
  return null;
}

// Articles belong to a registered author through stored ids only — the
// public attribution fields, never the internal createdBy/accountability
// fields and never the byline string. Migration-flagged mismatches stay out
// until an editor reclassifies them.
function authorFilter(author: { authorId: string }) {
  return {
    $or: [{ authorId: author.authorId }, { authorIds: author.authorId }],
    attributionFlagged: { $ne: true },
  };
}

export async function fetchAuthorPage(
  slug: string,
  opts: { page?: number; sort?: AuthorSort; pageSize?: number; beat?: string },
): Promise<{ profile: AuthorProfile; total: number; pages: number; articles: Article[] } | null> {
  await connect();
  await io();
  const author = await resolveAuthor(slug);
  if (!author) return null;

  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const pageSize = Math.min(Math.max(Math.floor(opts.pageSize ?? 12), 1), 50);
  const sort: AuthorSort = opts.sort === "popular" ? "popular" : "latest";
  const globalFilter = { ...PUBLISHED(), $and: [RELEASED()], ...authorFilter(author) };
  const filter = opts.beat ? { ...globalFilter, section: opts.beat } : globalFilter;

  const [maps, user, total, globalTotal, docs, stats, lang] = await Promise.all([
    categoryMaps(),
    author.authorId && ObjectId.isValid(author.authorId)
      ? collections.users.findOne({ _id: new ObjectId(author.authorId) })
      : Promise.resolve(null),
    collections.articles.countDocuments(filter),
    opts.beat ? collections.articles.countDocuments(globalFilter) : null,
    collections.articles
      .find(filter, LIST)
      .sort(sort === "popular" ? { views: -1, publishedAt: -1 } : { publishedAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    collections.articles
      .aggregate<{ totalViews: number; since: Date }>([
        { $match: globalFilter },
        {
          $group: {
            _id: null,
            totalViews: { $sum: { $ifNull: ["$views", 0] } },
            since: { $min: "$publishedAt" },
          },
        },
      ])
      .toArray(),
    requestLang(),
  ]);

  const authorDocs = docs as unknown as StoredArticle[];
  await localizeDocs(authorDocs, lang);

  const block = (user?.profile ?? {}) as UserProfileBlock;
  const articles = authorDocs.map((a) => present(a, maps, { lang }));
  const views = stats[0]?.totalViews;
  const since = stats[0]?.since;
  // Desks this writer files under, most-filed first — the "associated desks"
  // shown on the profile and in the directory.
  const deskCounts = new Map<string, number>();
  for (const doc of authorDocs) {
    deskCounts.set(doc.section, (deskCounts.get(doc.section) ?? 0) + 1);
  }
  const desks = [...deskCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([slug]) => ({ slug, name: maps.names.get(slug) ?? slug }));
  // Desk fallback: the section the writer files most often.
  const desk = str(block.desk) ?? (desks[0]?.name);
  // Only the opt-in public block — the account's private country/state fields
  // must never surface on a public profile.
  const location = str(block.location);
  const photo = str(block.photo) ??
    (user && user.avatar !== "none"
      ? str(user.avatarUrl) ?? str(user.avatar) ?? str(user.picture)
      : undefined);
  const avatar = user
    ? resolveAvatarDetails(user.avatarSeed, user.avatarStyle, String(user.email ?? user._id))
    : undefined;

  return {
    profile: {
      slug,
      name: author.name,
      ...(str(block.designation) || str(block.title)
        ? { designation: str(block.designation) ?? str(block.title) }
        : {}),
      ...(desk ? { desk } : {}),
      ...(location ? { location } : {}),
      // Only the explicitly public address — never the account login email.
      ...(str(block.publicEmail) ? { email: str(block.publicEmail) } : {}),
      ...(cleanPublicBio(block.bio) ? { bio: cleanPublicBio(block.bio) } : {}),
      ...(str(block.experience, 1200) ? { experience: str(block.experience, 1200) } : {}),
      expertise: strList(block.expertise),
      languages: strList(block.languages),
      ...(photo ? { photo } : {}),
      ...(avatar ? avatar : {}),
      desks,
      articleCount: globalTotal ?? total,
      ...(views ? { totalViews: views } : {}),
      ...(since ? { since: new Date(since).getFullYear() } : {}),
      ...(author.authorId ? { userId: author.authorId } : {}),
      followable: Boolean(user && isEditorial(normalizeRole(user.role, user.plan))),
    },
    total,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    articles,
  };
}

// ── Author follows support ─────────────────────────────────────────────────
// Follow targets are author slugs, but only writers backed by an editorial
// account (journalist/editor/admin) are followable. These resolvers map a
// public slug to its account without leaking any private fields.

export type EditorialAuthor = {
  slug: string;
  name: string;
  userId: string;
  role: "admin" | "editor" | "journalist";
  designation?: string;
  photo?: string;
  avatarSeed: string;
  avatarStyle: import("./generateAvatarSvg").AvatarStyle;
  bio?: string;
};

const EDITORIAL_DB_ROLES = ["admin", "editor", "journalist", "editorial"];

function toEditorialAuthor(user: { [key: string]: unknown }): EditorialAuthor | null {
  const role = normalizeRole(user.role as string | undefined, user.plan as string | undefined);
  if (!isEditorial(role)) return null;
  const block = (user.profile ?? {}) as UserProfileBlock;
  const slug = str(user.username as string, 80)?.toLowerCase() ?? authorSlug(String(user.name ?? ""));
  const name = str(user.name as string, 120);
  if (!slug || !name) return null;
  const photo =
    str(block.photo) ??
    (user.avatar !== "none"
      ? str(user.avatarUrl as string) ?? str(user.avatar as string) ?? str(user.picture as string)
      : undefined);
  const avatar = resolveAvatarDetails(
    user.avatarSeed,
    user.avatarStyle,
    typeof user.email === "string" ? user.email : String(user._id),
  );
  return {
    slug,
    name,
    userId: String(user._id),
    role: role as EditorialAuthor["role"],
    ...(str(block.designation) || str(block.title)
      ? { designation: str(block.designation) ?? str(block.title) }
      : {}),
    ...(photo ? { photo } : {}),
    ...avatar,
    ...(str(block.bio, 600) ? { bio: str(block.bio, 600) } : {}),
  };
}

// The display title used when a writer hasn't set a public designation.
export function deskRole(sectionSlug?: string): string | undefined {
  return sectionSlug ? ROLES[sectionSlug] : undefined;
}

// Slugs are matched on username (case-insensitive) or the slugified display
// name — the same precedence /author/[slug] uses.
export async function resolveEditorialAuthors(slugs: string[]): Promise<Map<string, EditorialAuthor>> {
  await connect();
  const wanted = new Set(slugs.map((s) => s.toLowerCase()));
  const map = new Map<string, EditorialAuthor>();
  if (!wanted.size) return map;
  const users = await collections.users
    .find({ role: { $in: EDITORIAL_DB_ROLES } })
    .toArray();
  for (const user of users) {
    const author = toEditorialAuthor(user as { [key: string]: unknown });
    if (author && wanted.has(author.slug)) map.set(author.slug, author);
  }
  return map;
}

export async function resolveEditorialAuthor(slug: string): Promise<EditorialAuthor | null> {
  const map = await resolveEditorialAuthors([slug]);
  return map.get(slug.toLowerCase()) ?? null;
}

// Every editorial account that can carry a registered byline — the form's
// "credit another author" picker (admin-only path lists these).
export async function listRegisteredAuthors(): Promise<EditorialAuthor[]> {
  await connect();
  const users = await collections.users
    .find({ role: { $in: EDITORIAL_DB_ROLES } })
    .sort({ name: 1 })
    .toArray();
  return users
    .map((u) => toEditorialAuthor(u as { [key: string]: unknown }))
    .filter((a): a is EditorialAuthor => Boolean(a));
}

// Generic published-article listing shared by the following feed and other
// filtered views. Always scoped to PUBLISHED() — scheduled stories stay out.
export async function fetchArticlesFiltered(
  filter: Record<string, unknown>,
  opts: { page?: number; pageSize?: number; sort?: "newest" | "oldest" } = {},
): Promise<{ articles: Article[]; total: number; page: number; pages: number }> {
  await connect();
  await io();
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const pageSize = Math.min(Math.max(Math.floor(opts.pageSize ?? 12), 1), 50);
  const where = { ...PUBLISHED(), $and: [RELEASED()], ...filter };
  const [maps, total, docs, lang] = await Promise.all([
    categoryMaps(),
    collections.articles.countDocuments(where),
    collections.articles
      .find(where, LIST)
      .sort({ publishedAt: opts.sort === "oldest" ? 1 : -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    requestLang(),
  ]);
  const stored = docs as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return {
    articles: stored.map((a) => present(a, maps, { lang })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// ── Discovery pages ─────────────────────────────────────────────────────────
// Non-desk destinations that aggregate existing articles by type, flags,
// recency and real engagement (the views/reads counters). No story is ever
// duplicated — these are filters over the same collection.

const DISCOVERY_PAGE_SIZE = 24;

export type DiscoveryResult = {
  kind: DiscoveryKind;
  articles: Article[];
  total: number;
  page: number;
  pages: number;
};

export async function fetchLatestPage(params: {
  desk?: string;
  page?: number;
  pageSize?: number;
} = {}): Promise<DiscoveryResult | null> {
  await connect();
  await io();
  const requestedPage = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = Math.max(1, Math.min(50, Math.floor(params.pageSize ?? 10)));
  let where: Record<string, unknown> = PUBLIC();
  if (params.desk) {
    const resolved = await resolveCategoryPath(params.desk);
    if (!resolved) return null;
    where = await categoryFilter(resolved.parent);
  }

  const total = await collections.articles.countDocuments(where);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pages);
  const [maps, docs, lang] = await Promise.all([
    categoryMaps(),
    collections.articles
      .find(where, LIST)
      .sort({ publishedAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    requestLang(),
  ]);
  const stored = docs as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return {
    kind: "latest",
    articles: stored.map((article) => present(article, maps, { lang })),
    total,
    page,
    pages,
  };
}

export async function fetchDiscovery(
  kind: DiscoveryKind,
  page = 1,
): Promise<DiscoveryResult> {
  await connect();
  await io();
  const pageSize = DISCOVERY_PAGE_SIZE;
  const now = Date.now();
  const day = 24 * HOUR;
  const week = 7 * day;

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  let where: Record<string, unknown> = PUBLIC();
  let sort: Record<string, -1 | 1> = { publishedAt: -1 };

  switch (kind) {
    case "latest":
      break;
    case "briefing":
      // Today's briefing window — everything filed since midnight, newest
      // first, capped by the shared pagination.
      where = { ...PUBLISHED(), $and: [RELEASED()], publishedAt: { $gte: startOfToday, $lte: new Date() } };
      break;
    case "trending":
      // Real engagement over the last week — views opened by anyone, reads
      // logged by signed-in readers. Nothing is invented: sort by the two
      // counters that actually exist.
      where = { ...PUBLISHED(), $and: [RELEASED()], publishedAt: { $gte: new Date(now - week), $lte: new Date() } };
      sort = { views: -1, reads: -1, publishedAt: -1 };
      break;
    case "most-read":
      sort = { reads: -1, views: -1, publishedAt: -1 };
      break;
    case "explainers":
      where = {
        ...PUBLISHED(), $and: [RELEASED()],
        $or: [
          { articleType: "explainer" },
          // Legacy longform explainers keep appearing until reclassified.
          { section: "longform", subsection: "explainers" },
        ],
      };
      break;
    case "fact-check":
      where = { ...PUBLISHED(), $and: [RELEASED()], articleType: "fact-check" };
      break;
    case "data-stories":
      where = { ...PUBLISHED(), $and: [RELEASED()], articleType: "data-story" };
      break;
    case "polls":
      where = {
        ...PUBLISHED(), $and: [RELEASED()],
        $or: [{ topics: "reader-poll" }, { topics: "poll" }],
      };
      break;
    case "live":
      where = {
        ...PUBLISHED(), $and: [RELEASED()],
        publishedAt: { $gte: new Date(now - 3 * day), $lte: new Date() },
        $or: [{ breaking: true }, { articleType: { $in: ["live-blog", "breaking-news"] } }],
      };
      break;
    case "deep-dives": {
      // The feature switch kills the landing page as well as the bodies.
      const flags = await getPremiumPlusFlags();
      if (flags["deep-dives"] === false) {
        return { kind, articles: [], total: 0, page, pages: 1 };
      }
      where = { ...PUBLISHED(), $and: [RELEASED()], articleType: "deep-dive" };
      break;
    }
  }

  const [maps, total, docs, lang] = await Promise.all([
    categoryMaps(),
    collections.articles.countDocuments(where),
    collections.articles
      .find(where, LIST)
      .sort(sort)
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    requestLang(),
  ]);
  const stored = docs as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return {
    kind,
    articles: stored.map((a) => present(a, maps, { lang })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// Articles filed under a series, newest first.
export async function fetchSeriesPage(
  slug: string,
  page = 1,
): Promise<{ series: { slug: string; name: string; description?: string } | null; articles: Article[]; total: number; pages: number }> {
  await connect();
  await io();
  const series = await collections.series.findOne({ slug, active: { $ne: false } });
  if (!series) return { series: null, articles: [], total: 0, pages: 0 };
  const where = { ...PUBLISHED(), $and: [RELEASED()], seriesId: series._id };
  const [maps, total, docs, lang] = await Promise.all([
    categoryMaps(),
    collections.articles.countDocuments(where),
    collections.articles
      .find(where, LIST)
      .sort({ publishedAt: -1 })
      .skip((page - 1) * DISCOVERY_PAGE_SIZE)
      .limit(DISCOVERY_PAGE_SIZE)
      .toArray(),
    requestLang(),
  ]);
  const stored = docs as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return {
    series: { slug: series.slug, name: series.name, description: series.description },
    articles: stored.map((a) => present(a, maps, { lang })),
    total,
    pages: Math.max(1, Math.ceil(total / DISCOVERY_PAGE_SIZE)),
  };
}

// ── Series management ──────────────────────────────────────────────────────

export type SeriesInput = { name: string; slug?: string; description?: string };

export async function fetchSeries(includeInactive = false): Promise<
  { id: string; slug: string; name: string; description?: string; active: boolean; storyCount: number }[]
> {
  await connect();
  await io();
  const [docs, counts] = await Promise.all([
    collections.series.find(includeInactive ? {} : { active: { $ne: false } }).sort({ name: 1 }).toArray(),
    collections.articles
      .aggregate([{ $match: { seriesId: { $exists: true } } }, { $group: { _id: "$seriesId", n: { $sum: 1 } } }])
      .toArray(),
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.n]));
  return docs.map((doc) => ({
    id: String(doc._id),
    slug: doc.slug,
    name: doc.name,
    ...(doc.description ? { description: doc.description } : {}),
    active: doc.active !== false,
    storyCount: byId.get(String(doc._id)) ?? 0,
  }));
}

export async function insertSeries(
  input: SeriesInput,
  actor?: { id?: string; email?: string } | null,
): Promise<{ id: string } | { error: string }> {
  await connect();
  const name = String(input.name ?? "").trim();
  if (name.length < 2 || name.length > 80) return { error: "Give the series a name." };
  const slug = slugify(String(input.slug ?? "") || name).slice(0, 80);
  if (!slug) return { error: "Give the series a URL-friendly slug." };
  const now = new Date();
  try {
    const result = await collections.series.insertOne({
      slug,
      name,
      ...(String(input.description ?? "").trim()
        ? { description: String(input.description).trim().slice(0, 300) }
        : {}),
      active: true,
      createdAt: now,
      updatedAt: now,
    } as never);
    await auditTaxonomy(actor, "series.create", { id: String(result.insertedId), slug, name });
    return { id: String(result.insertedId) };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return { error: "A series with that slug already exists." };
    }
    throw error;
  }
}

export async function updateSeries(
  id: string,
  input: SeriesInput,
  actor?: { id?: string; email?: string } | null,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown series." };
  const name = String(input.name ?? "").trim();
  if (name.length < 2 || name.length > 80) return { error: "Give the series a name." };
  const slug = slugify(String(input.slug ?? "") || name).slice(0, 80);
  try {
    const result = await collections.series.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          slug,
          name,
          ...(String(input.description ?? "").trim()
            ? { description: String(input.description).trim().slice(0, 300) }
            : {}),
          updatedAt: new Date(),
        },
      },
    );
    if (!result.matchedCount) return { error: "Unknown series." };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return { error: "A series with that slug already exists." };
    }
    throw error;
  }
  await auditTaxonomy(actor, "series.update", { id, slug, name });
  return { ok: true };
}

export async function setSeriesStatus(
  id: string,
  active: boolean,
  actor?: { id?: string; email?: string } | null,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown series." };
  const result = await collections.series.updateOne(
    { _id: new ObjectId(id) },
    { $set: { active: Boolean(active), updatedAt: new Date() } },
  );
  if (!result.matchedCount) return { error: "Unknown series." };
  const doc = await collections.series.findOne({ _id: new ObjectId(id) }, { projection: { slug: 1, name: 1 } });
  if (doc) await auditTaxonomy(actor, "series.status", { id, slug: doc.slug, name: doc.name }, { active });
  return { ok: true };
}

// ── Location management ────────────────────────────────────────────────────
// Admin-managed locations extend the built-in catalogue — mostly extra
// cities/districts under a state or country.

export type LocationInput = {
  name: string;
  locId?: string;
  kind: "city" | "district";
  parentId: string;
};

export async function fetchAdminLocations(): Promise<
  { id: string; locId: string; name: string; kind: string; parentId?: string; active: boolean }[]
> {
  await connect();
  await io();
  const docs = await collections.locations.find({}).sort({ kind: 1, name: 1 }).toArray();
  return docs.map((doc) => ({
    id: String(doc._id),
    locId: doc.locId,
    name: doc.name,
    kind: doc.kind,
    ...(doc.parentId ? { parentId: doc.parentId } : {}),
    active: doc.active !== false,
  }));
}

export async function insertLocation(
  input: LocationInput,
  actor?: { id?: string; email?: string } | null,
): Promise<{ id: string } | { error: string }> {
  await connect();
  const name = String(input.name ?? "").trim();
  if (name.length < 2 || name.length > 80) return { error: "Give the location a name." };
  const kind = input.kind === "district" ? "district" : "city";
  const parentId = String(input.parentId ?? "").trim();
  // The parent must exist — a state/UT for Indian cities, a country for
  // foreign ones, or a city for districts.
  const entries = await allLocationEntries();
  if (!parentId || !entries.some((e) => e.id === parentId)) {
    return { error: "Choose a valid parent state or country." };
  }
  const locId = input.locId
    ? String(input.locId).trim().slice(0, 80)
    : `${kind === "district" ? "dist" : "city"}-${slugify(name)}`;
  if (!locId || staticLocation(locId)) {
    return { error: "That location id is already used." };
  }
  const now = new Date();
  try {
    const result = await collections.locations.insertOne({
      locId,
      name,
      kind,
      parentId,
      active: true,
      order: Date.now() % 100000,
      createdAt: now,
      updatedAt: now,
    } as LocationDoc);
    invalidateLocationCache();
    await auditTaxonomy(actor, "location.create", { id: String(result.insertedId), slug: locId, name });
    return { id: String(result.insertedId) };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return { error: "That location id is already used." };
    }
    throw error;
  }
}

export async function updateLocation(
  id: string,
  input: LocationInput,
  actor?: { id?: string; email?: string } | null,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown location." };
  const name = String(input.name ?? "").trim();
  if (name.length < 2 || name.length > 80) return { error: "Give the location a name." };
  const result = await collections.locations.updateOne(
    { _id: new ObjectId(id) },
    { $set: { name, updatedAt: new Date() } },
  );
  if (!result.matchedCount) return { error: "Unknown location." };
  invalidateLocationCache();
  const doc = await collections.locations.findOne({ _id: new ObjectId(id) }, { projection: { locId: 1 } });
  if (doc) await auditTaxonomy(actor, "location.update", { id, slug: doc.locId, name });
  return { ok: true };
}

export async function setLocationStatus(
  id: string,
  active: boolean,
  actor?: { id?: string; email?: string } | null,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown location." };
  const result = await collections.locations.updateOne(
    { _id: new ObjectId(id) },
    { $set: { active: Boolean(active), updatedAt: new Date() } },
  );
  if (!result.matchedCount) return { error: "Unknown location." };
  invalidateLocationCache();
  const doc = await collections.locations.findOne(
    { _id: new ObjectId(id) },
    { projection: { locId: 1, name: 1 } },
  );
  if (doc) {
    await auditTaxonomy(actor, "location.status", { id, slug: doc.locId, name: doc.name }, { active });
  }
  return { ok: true };
}
