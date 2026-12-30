// Archive search: one module that backs the /search page, /api/search and
// /api/search/suggest. Article matching uses the weighted `article_search_text`
// index created in db.ts (title 10, tags 8, standfirst 6, lead 5, author 3,
// body 2); when the index isn't available the query falls back to the older
// per-term regex AND so the page never hard-fails.
//
// People results come from the author directory — only editorial accounts
// (journalist/editor/admin) ever resolve, so private reader accounts are never
// discoverable through search.
import { ObjectId } from "mongodb";
import { io } from "next/cache";
import type { Article, Section } from "./api";
import { collections, connect, type CategoryDoc } from "./db";
import { authorsDirectory, cleanSlug, type AuthorCard } from "./follows";
import {
  categoryMaps,
  escapeRegex,
  PUBLISHED,
  RELEASED,
  present,
  resolveArticleImage,
  resolveEditorialAuthors,
  type StoredArticle,
} from "./queries";
import { requestLang } from "./requestLang";
import { localizeDocs } from "./translate";

// ── Search state ────────────────────────────────────────────────────────────

export const SEARCH_TABS = ["all", "articles", "journalists", "editors", "desks"] as const;
export type SearchTab = (typeof SEARCH_TABS)[number];

export const SEARCH_SORTS = ["relevance", "newest", "oldest", "most-read"] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];
export const SORT_LABELS: Record<SearchSort, string> = {
  relevance: "Relevance",
  newest: "Newest first",
  oldest: "Oldest first",
  "most-read": "Most read",
};

export const DATE_PRESETS = ["any", "day", "week", "month", "year", "custom"] as const;
export type DatePreset = (typeof DATE_PRESETS)[number];
export const DATE_LABELS: Record<DatePreset, string> = {
  any: "Any time",
  day: "Past 24 hours",
  week: "Past week",
  month: "Past month",
  year: "Past year",
  custom: "Custom range",
};
const DATE_DAYS: Partial<Record<DatePreset, number>> = { day: 1, week: 7, month: 31, year: 366 };

// Content types map onto the special-format desks; "News" is everything else.
export const KIND_IDS = ["news", "opinion", "longform", "pictures"] as const;
export type ContentKind = (typeof KIND_IDS)[number];
export const KIND_LABELS: Record<ContentKind, string> = {
  news: "News",
  opinion: "Opinion",
  longform: "Longform",
  pictures: "In Pictures",
};
const KIND_SECTIONS: Record<Exclude<ContentKind, "news">, string> = {
  opinion: "opinion",
  longform: "longform",
  pictures: "in-pictures",
};
const SPECIAL_SECTIONS = Object.values(KIND_SECTIONS);

export const MAX_QUERY_LENGTH = 160;
export const SEARCH_PAGE_SIZE = 12;
export const PEOPLE_PAGE_SIZE = 15;
export const DESK_PAGE_SIZE = 15;
export const PREVIEW_SIZE = 3;

export type SearchState = {
  q: string;
  tab: SearchTab;
  desks: string[]; // validated top-level desk slugs
  kinds: ContentKind[];
  authors: string[]; // author slugs (/author/[slug])
  date: DatePreset;
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD
  sort: SearchSort;
  page: number;
};

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const list = (value: string | string[] | undefined, max: number): string[] =>
  (Array.isArray(value) ? value : value ? [value] : [])
    .flatMap((item) => String(item).split(","))
    .map(cleanSlug)
    .filter(Boolean)
    .slice(0, max);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Validates and sanitises raw URL params into a SearchState. Anything
// unrecognised is dropped rather than trusted.
export function parseSearchState(raw: Record<string, string | string[] | undefined>): SearchState {
  const q = String(first(raw.q) ?? "")
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
  const tabParam = first(raw.type);
  const dateParam = first(raw.date);
  const sortParam = first(raw.sort);
  const fromParam = first(raw.from);
  const toParam = first(raw.to);
  const from = fromParam && DATE_RE.test(fromParam) ? fromParam : undefined;
  const to = toParam && DATE_RE.test(toParam) ? toParam : undefined;
  let date: DatePreset = DATE_PRESETS.includes(dateParam as DatePreset)
    ? (dateParam as DatePreset)
    : "any";
  // An explicit range implies custom even when the preset param is missing.
  if ((from || to) && date === "any") date = "custom";
  if (date !== "custom") {
    return {
      q,
      tab: SEARCH_TABS.includes(tabParam as SearchTab) ? (tabParam as SearchTab) : "all",
      desks: list(raw.desk, 6),
      kinds: list(raw.kind, 4).filter((k): k is ContentKind =>
        KIND_IDS.includes(k as ContentKind),
      ),
      authors: list(raw.author, 4),
      date,
      sort: SEARCH_SORTS.includes(sortParam as SearchSort) ? (sortParam as SearchSort) : "relevance",
      page: Math.max(1, Math.min(200, Math.trunc(Number(first(raw.page)) || 1))),
    };
  }
  return {
    q,
    tab: SEARCH_TABS.includes(tabParam as SearchTab) ? (tabParam as SearchTab) : "all",
    desks: list(raw.desk, 6),
    kinds: list(raw.kind, 4).filter((k): k is ContentKind => KIND_IDS.includes(k as ContentKind)),
    authors: list(raw.author, 4),
    date,
    from,
    to,
    sort: SEARCH_SORTS.includes(sortParam as SearchSort) ? (sortParam as SearchSort) : "relevance",
    page: Math.max(1, Math.min(200, Math.trunc(Number(first(raw.page)) || 1))),
  };
}

// Serialises a state back to URL params — the inverse of parseSearchState.
export function stateToParams(state: SearchState): Record<string, string | string[]> {
  const params: Record<string, string | string[]> = {};
  if (state.q) params.q = state.q;
  if (state.tab !== "all") params.type = state.tab;
  if (state.desks.length) params.desk = state.desks;
  if (state.kinds.length) params.kind = state.kinds;
  if (state.authors.length) params.author = state.authors;
  if (state.date !== "any") params.date = state.date;
  if (state.date === "custom") {
    if (state.from) params.from = state.from;
    if (state.to) params.to = state.to;
  }
  if (state.sort !== "relevance") params.sort = state.sort;
  if (state.page > 1) params.page = String(state.page);
  return params;
}

export function searchHref(state: SearchState, over: Partial<SearchState> = {}): string {
  const next = { ...state, ...over };
  const params = stateToParams(next);
  const qs = Object.entries(params)
    .flatMap(([key, value]) =>
      (Array.isArray(value) ? value : [value]).map(
        (v) => `${key}=${encodeURIComponent(v)}`,
      ),
    )
    .join("&");
  return `/search${qs ? `?${qs}` : ""}`;
}

// Highlight terms: the query words, with quoted phrases split into words —
// every matched token is marked, phrases included.
export function highlightTerms(q: string): string[] {
  return [
    ...new Set(
      q
        .replace(/"/g, " ")
        .split(/\s+/)
        .map((term) => term.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
        .filter((term) => term.length >= 2)
        .slice(0, 8),
    ),
  ];
}

// ── Article search ──────────────────────────────────────────────────────────

export type SearchHit = Article & { excerpt: string; score?: number };

export type ArticleResults = {
  items: SearchHit[];
  total: number;
  page: number;
  pages: number;
};

export type DeskHit = {
  slug: string;
  name: string;
  blurb: string;
  articleCount: number;
};

export type PeopleResults = {
  items: AuthorCard[];
  total: number;
  page: number;
  pages: number;
};

export type DeskResults = {
  items: DeskHit[];
  total: number;
  page: number;
  pages: number;
};

// Fields the fallback matcher scans when the text index can't serve a query.
const FALLBACK_FIELDS = ["title", "dek", "author", "tags", "lead", "section", "body"];
// body stays out of the page projection — excerpts use dek and lead.
const SEARCH_PROJECTION = { body: 0 };

function hasShortSearchTerm(query: string): boolean {
  return query.split(/\s+/).some((term) => term.length < 3);
}

// Clauses shared by every article query: desk/kind/author/date restrictions
// layered on top of the published window.
async function articleClauses(state: SearchState): Promise<Record<string, unknown>[]> {
  const clauses: Record<string, unknown>[] = [];

  if (state.desks.length) {
    const desks = await collections.sections
      .find({ parent: null, slug: { $in: state.desks } }, { projection: { slug: 1 } })
      .toArray();
    const ids = desks.map((doc) => doc._id);
    const children = await collections.sections
      .find({ parent: { $in: ids } }, { projection: { slug: 1 } })
      .toArray();
    const slugs = [...desks.map((d) => d.slug), ...children.map((d) => d.slug)];
    clauses.push({
      $or: [
        { sectionId: { $in: ids } },
        { subsectionId: { $in: children.map((d) => d._id) } },
        { section: { $in: slugs } },
      ],
    });
  }

  if (state.kinds.length) {
    const or: Record<string, unknown>[] = [];
    if (state.kinds.includes("news")) or.push({ section: { $nin: SPECIAL_SECTIONS } });
    const specific = state.kinds
      .filter((kind): kind is Exclude<ContentKind, "news"> => kind !== "news")
      .map((kind) => KIND_SECTIONS[kind]);
    if (specific.length) or.push({ section: { $in: specific } });
    if (or.length) clauses.push({ $or: or });
  }

  if (state.authors.length) {
    const resolved = await resolveEditorialAuthors(state.authors);
    const or: Record<string, unknown>[] = [];
    for (const slug of state.authors) {
      const author = resolved.get(slug);
      if (author) {
        or.push(
          { authorId: author.userId },
          { authorIds: author.userId },
          { author: author.name },
          { authors: author.name },
        );
      } else {
        // Unknown slugs match nothing — safer than silently widening results.
        or.push({ author: `__unknown__${slug}` });
      }
    }
    clauses.push({ $or: or });
  }

  return clauses;
}

function dateWindow(state: SearchState): Record<string, Date> {
  const window: Record<string, Date> = { $lte: new Date() };
  const days = DATE_DAYS[state.date];
  if (days) window.$gte = new Date(Date.now() - days * 86_400_000);
  if (state.date === "custom") {
    if (state.from) window.$gte = new Date(`${state.from}T00:00:00`);
    if (state.to) window.$lte = new Date(`${state.to}T23:59:59.999`);
  }
  return window;
}

const stripTags = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

// A two-to-three-line excerpt centred on the first matched term, preferring
// the standfirst then the lead. Plain text only — article HTML never reaches
// the results page.
function excerptFor(doc: StoredArticle, terms: string[]): string {
  const fields = [doc.dek, stripTags(doc.lead ?? ""), doc.title];
  const lowered = terms.map((term) => term.toLowerCase());
  for (const field of fields) {
    const text = field.trim();
    if (!text) continue;
    const at = lowered
      .map((term) => text.toLowerCase().indexOf(term))
      .filter((index) => index >= 0)
      .sort((a, b) => a - b)[0];
    if (at === undefined) continue;
    const start = Math.max(0, at - 60);
    const end = Math.min(text.length, at + 160);
    return `${start > 0 ? "… " : ""}${text.slice(start, end).trim()}${end < text.length ? " …" : ""}`;
  }
  const fallback = doc.dek.trim() || stripTags(doc.lead ?? "");
  return fallback.length > 200 ? `${fallback.slice(0, 200).trim()} …` : fallback;
}

// Runs the weighted text search; throws to the caller when the index is
// missing so the caller can fall back to regex matching.
async function textSearch(
  base: Record<string, unknown>,
  state: SearchState,
  skip: number,
  limit: number,
): Promise<{ total: number; docs: StoredArticle[] }> {
  const query = { ...base, $text: { $search: state.q } };
  const sort: Record<string, unknown> =
    state.sort === "oldest"
      ? { publishedAt: 1 }
      : state.sort === "most-read"
        ? { reads: -1, publishedAt: -1 }
        : state.sort === "newest"
          ? { publishedAt: -1 }
          : { score: { $meta: "textScore" }, publishedAt: -1 };
  const [total, docs] = await Promise.all([
    collections.articles.countDocuments(query),
    collections.articles
      .find(query, { projection: { ...SEARCH_PROJECTION, score: { $meta: "textScore" } } })
      .sort(sort as never)
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);
  return { total, docs: docs as unknown as StoredArticle[] };
}

function regexQuery(base: Record<string, unknown>, query: string): Record<string, unknown> {
  const terms = query.split(/\s+/).filter(Boolean).slice(0, 8);
  const search: Record<string, unknown> = { ...base };
  const and = [...((base.$and as Record<string, unknown>[]) ?? [])];
  for (const term of terms) {
    const rx = { $regex: escapeRegex(term), $options: "i" };
    and.push({ $or: FALLBACK_FIELDS.map((field) => ({ [field]: rx })) });
  }
  if (and.length) search.$and = and;
  return search;
}

async function regexSearch(
  base: Record<string, unknown>,
  state: SearchState,
  skip: number,
  limit: number,
): Promise<{ total: number; docs: StoredArticle[] }> {
  const query = regexQuery(base, state.q);
  const sort: Record<string, 1 | -1> =
    state.sort === "oldest"
      ? { publishedAt: 1 }
      : state.sort === "most-read"
        ? { reads: -1, publishedAt: -1 }
        : { publishedAt: -1 };
  const [total, docs] = await Promise.all([
    collections.articles.countDocuments(query),
    collections.articles
      .find(query, { projection: SEARCH_PROJECTION })
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);
  return { total, docs: docs as unknown as StoredArticle[] };
}

// Counts only — used for tab badges without fetching a page of results.
async function articleCount(state: SearchState): Promise<number> {
  const and = await articleClauses(state);
  const base: Record<string, unknown> = { publishedAt: dateWindow(state), $and: [RELEASED()] };
  if (and.length) (base.$and as Record<string, unknown>[]).push(...and);
  if (!state.q) return collections.articles.countDocuments(base);
  if (hasShortSearchTerm(state.q)) {
    return collections.articles.countDocuments(regexQuery(base, state.q));
  }
  try {
    return await collections.articles.countDocuments({ ...base, $text: { $search: state.q } });
  } catch {
    return collections.articles.countDocuments(regexQuery(base, state.q));
  }
}

export async function searchArticleDocs(
  state: SearchState,
  pageSize = SEARCH_PAGE_SIZE,
): Promise<ArticleResults> {
  await connect();
  await io();
  const page = Math.max(1, state.page);
  const size = Math.min(Math.max(pageSize, 1), 25);
  const skip = (page - 1) * size;

  const and = await articleClauses(state);
  const base: Record<string, unknown> = { publishedAt: dateWindow(state), $and: [RELEASED()] };
  if (and.length) (base.$and as Record<string, unknown>[]).push(...and);

  let total: number;
  let docs: StoredArticle[];
  let scores = new Map<string, number>();
  if (state.q && hasShortSearchTerm(state.q)) {
    const found = await regexSearch(base, state, skip, size);
    total = found.total;
    docs = found.docs;
  } else if (state.q) {
    try {
      const found = await textSearch(base, state, skip, size);
      total = found.total;
      docs = found.docs;
      scores = new Map(docs.map((d) => [d.slug, (d as { score?: number }).score ?? 0]));
    } catch {
      const found = await regexSearch(base, state, skip, size);
      total = found.total;
      docs = found.docs;
    }
  } else {
    const sort: Record<string, 1 | -1> =
      state.sort === "oldest"
        ? { publishedAt: 1 }
        : state.sort === "most-read"
          ? { reads: -1, publishedAt: -1 }
          : { publishedAt: -1 };
    const [count, found] = await Promise.all([
      collections.articles.countDocuments(base),
      collections.articles
        .find(base, { projection: SEARCH_PROJECTION })
        .sort(sort)
        .skip(skip)
        .limit(size)
        .toArray(),
    ]);
    total = count;
    docs = found as unknown as StoredArticle[];
  }

  const [maps, lang] = await Promise.all([categoryMaps(), requestLang()]);
  await localizeDocs(docs, lang);
  const terms = highlightTerms(state.q);
  const items = docs.map((doc) => ({
    ...present(doc, maps, { lang }),
    excerpt: excerptFor(doc, terms),
    ...(scores.has(doc.slug) ? { score: scores.get(doc.slug) } : {}),
  }));
  return { items, total, page, pages: Math.max(1, Math.ceil(total / size)) };
}

// ── Desk + people search ─────────────────────────────────────────────────────

async function deskDocs(q: string): Promise<CategoryDoc[]> {
  const query: Record<string, unknown> = { parent: null, active: { $ne: false } };
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    query.$or = [{ name: rx }, { blurb: rx }, { slug: rx }];
  }
  return collections.sections.find(query).sort({ order: 1 }).toArray();
}

async function deskArticleCounts(slugs: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!slugs.length) return map;
  const rows = await collections.articles
    .aggregate<{ _id: string; n: number }>([
      { $match: { ...PUBLISHED(), $and: [RELEASED()], section: { $in: slugs } } },
      { $group: { _id: "$section", n: { $sum: 1 } } },
    ])
    .toArray();
  for (const row of rows) map.set(String(row._id), row.n);
  return map;
}

export async function searchDesks(
  state: SearchState,
  pageSize = DESK_PAGE_SIZE,
  pageOverride?: number,
): Promise<DeskResults> {
  await connect();
  await io();
  const docs = await deskDocs(state.q);
  const counts = await deskArticleCounts(docs.map((d) => d.slug));
  const hits = docs.map((doc) => ({
    slug: doc.slug,
    name: doc.name,
    blurb: doc.blurb ?? "",
    articleCount: counts.get(doc.slug) ?? 0,
  }));
  const page = Math.max(1, pageOverride ?? state.page);
  const size = Math.min(Math.max(pageSize, 1), 30);
  return {
    items: hits.slice((page - 1) * size, page * size),
    total: hits.length,
    page,
    pages: Math.max(1, Math.ceil(hits.length / size)),
  };
}

// People results reuse the author directory — editorial accounts only.
async function searchPeople(
  state: SearchState,
  role: "journalist" | "editor",
  page: number,
  per: number,
): Promise<PeopleResults> {
  // The directory takes a single desk — apply the first selected filter.
  const result = await authorsDirectory({ q: state.q, role, page, per, desk: state.desks[0] });
  return { items: result.authors, total: result.total, page: result.page, pages: result.pages };
}

// ── Combined search ─────────────────────────────────────────────────────────

export type SearchResults = {
  counts: { articles: number; journalists: number; editors: number; desks: number };
  articles?: ArticleResults;
  journalists?: PeopleResults;
  editors?: PeopleResults;
  desks?: DeskResults;
};

// Fetches exactly what the active tab needs: counts for every tab badge plus
// the tab's own page of results. The "all" tab pulls three-item previews of
// each entity and the first article page.
export async function siteSearch(state: SearchState): Promise<SearchResults> {
  await connect();
  const wantsArticles = state.tab === "all" || state.tab === "articles";
  const wantsJournalists = state.tab === "all" || state.tab === "journalists";
  const wantsEditors = state.tab === "all" || state.tab === "editors";
  const wantsDesks = state.tab === "all" || state.tab === "desks";
  const preview = state.tab === "all";

  const [articles, journalists, editors, desks, aTotal, jTotal, eTotal, dTotal] =
    await Promise.all([
      wantsArticles ? searchArticleDocs(state) : Promise.resolve(null),
      wantsJournalists
        ? searchPeople(state, "journalist", preview ? 1 : state.page, preview ? PREVIEW_SIZE : PEOPLE_PAGE_SIZE)
        : Promise.resolve(null),
      wantsEditors
        ? searchPeople(state, "editor", preview ? 1 : state.page, preview ? PREVIEW_SIZE : PEOPLE_PAGE_SIZE)
        : Promise.resolve(null),
      wantsDesks
        ? searchDesks(state, preview ? PREVIEW_SIZE : DESK_PAGE_SIZE, preview ? 1 : undefined)
        : Promise.resolve(null),
      wantsArticles ? Promise.resolve(-1) : articleCount(state),
      wantsJournalists
        ? Promise.resolve(-1)
        : authorsDirectory({ q: state.q, role: "journalist", per: 1 }).then((r) => r.total),
      wantsEditors
        ? Promise.resolve(-1)
        : authorsDirectory({ q: state.q, role: "editor", per: 1 }).then((r) => r.total),
      wantsDesks ? Promise.resolve(-1) : deskDocs(state.q).then((docs) => docs.length),
    ]);

  return {
    counts: {
      articles: articles?.total ?? aTotal,
      journalists: journalists?.total ?? jTotal,
      editors: editors?.total ?? eTotal,
      desks: desks?.total ?? dTotal,
    },
    ...(articles ? { articles } : {}),
    ...(journalists ? { journalists } : {}),
    ...(editors ? { editors } : {}),
    ...(desks ? { desks } : {}),
  };
}

// ── Autocomplete ─────────────────────────────────────────────────────────────

export type SuggestPerson = {
  slug: string;
  name: string;
  role: string;
  photo?: string;
  avatarSeed?: string;
  avatarStyle?: AuthorCard["avatarStyle"];
  desk?: string;
};

export type SuggestResult = {
  stories: {
    slug: string;
    title: string;
    sectionName: string;
    image: string;
    imageAlt?: string;
  }[];
  topics: string[];
  desks: { slug: string; name: string }[];
  journalists: SuggestPerson[];
  editors: SuggestPerson[];
};

const suggestPerson = (author: AuthorCard, assignedDesk?: string): SuggestPerson => ({
  slug: author.slug,
  name: author.name,
  role: author.designation ?? (author.role === "journalist" ? "Journalist" : "Editor"),
  ...(author.photo ? { photo: author.photo } : {}),
  avatarSeed: author.avatarSeed,
  avatarStyle: author.avatarStyle,
  ...(assignedDesk || author.desks[0] ? { desk: assignedDesk ?? author.desks[0]!.name } : {}),
});

const PUBLIC_SUGGESTIONS = () => ({
  ...PUBLISHED(),
  $and: [
    // Members-first embargo — early-access stories stay out of autocomplete
    // and discovery data until their public release.
    RELEASED(),
    { $or: [{ "review.status": { $exists: false } }, { "review.status": "published" }] },
  ],
});

// Type-ahead data: headline substring matches first (partial words matter
// while typing), then any extra text-index hits; tags serve as topics; desks
// and editorial people match on name. Every group is capped at three entries.
export async function searchSuggestions(q: string): Promise<SuggestResult> {
  await connect();
  const empty: SuggestResult = { stories: [], topics: [], desks: [], journalists: [], editors: [] };
  const query = q.trim().slice(0, MAX_QUERY_LENGTH);
  if (query.length < 2) return empty;

  const rx = { $regex: escapeRegex(query), $options: "i" };
  const [titleHits, tags, deskList, people] = await Promise.all([
    collections.articles
      .find(
        { ...PUBLIC_SUGGESTIONS(), title: rx },
        { projection: { slug: 1, title: 1, section: 1, image: 1, imageAlt: 1 } },
      )
      .sort({ publishedAt: -1 })
      .limit(3)
      .toArray(),
    collections.articles
      .distinct("tags", { ...PUBLIC_SUGGESTIONS(), tags: rx })
      .catch(() => [] as string[]),
    deskDocs(query).then((docs) => docs.slice(0, 3)),
    authorsDirectory({ q: query, per: 48 }).catch(() => ({ authors: [] as AuthorCard[] })),
  ]);

  // Extra headline matches via the text index cover multi-word queries where
  // a literal substring won't appear in any single title.
  let extraHits: StoredArticle[] = [];
  try {
    extraHits = (await collections.articles
      .find(
        { ...PUBLIC_SUGGESTIONS(), $text: { $search: query } },
        {
          projection: {
            slug: 1,
            title: 1,
            section: 1,
            image: 1,
            imageAlt: 1,
            score: { $meta: "textScore" },
          },
        },
      )
      .sort({ score: { $meta: "textScore" }, publishedAt: -1 })
      .limit(4)
      .toArray()) as unknown as StoredArticle[];
  } catch {
    extraHits = [];
  }

  const names = (await categoryMaps()).names;
  const seen = new Set<string>();
  const stories: SuggestResult["stories"] = [];
  for (const doc of [...titleHits, ...extraHits]) {
    const slug = String(doc.slug);
    if (seen.has(slug)) continue;
    seen.add(slug);
    stories.push({
      slug,
      title: String(doc.title),
      sectionName: names.get(String(doc.section)) ?? String(doc.section),
      image: resolveArticleImage(doc.image, slug),
      ...(typeof doc.imageAlt === "string" && doc.imageAlt ? { imageAlt: doc.imageAlt } : {}),
    });
    if (stories.length >= 3) break;
  }

  const topicSeen = new Set<string>();
  const topics = (tags as string[]).filter((tag): tag is string => {
    if (typeof tag !== "string") return false;
    const key = tag.trim().toLowerCase();
    if (!key || topicSeen.has(key)) return false;
    topicSeen.add(key);
    return true;
  });

  const peopleIds = people.authors
    .map((author) => author.userId)
    .filter(ObjectId.isValid)
    .map((id) => new ObjectId(id));
  const assignedDocs = peopleIds.length
    ? await collections.users
        .find({ _id: { $in: peopleIds } }, { projection: { desks: 1 } })
        .toArray()
        .catch(() => [])
    : [];
  const assignedDeskById = new Map(
    assignedDocs.map((doc) => {
      const slug = Array.isArray(doc.desks) ? String(doc.desks[0] ?? "") : "";
      return [String(doc._id), slug ? (names.get(slug) ?? slug) : ""] as const;
    }),
  );

  return {
    stories,
    topics: topics.slice(0, 3),
    desks: deskList.map((doc) => ({ slug: doc.slug, name: doc.name })),
    journalists: people.authors
      .filter((author) => author.role === "journalist")
      .slice(0, 3)
      .map((author) => suggestPerson(author, assignedDeskById.get(author.userId))),
    editors: people.authors
      .filter((author) => author.role !== "journalist")
      .slice(0, 3)
      .map((author) => suggestPerson(author, assignedDeskById.get(author.userId))),
  };
}

// ── Discovery data (empty query page + idle autocomplete) ────────────────────

export async function popularDesks(limit = 6): Promise<DeskHit[]> {
  await connect();
  await io();
  const [docs, counts] = await Promise.all([
    collections.sections
      .find({ parent: null, active: { $ne: false } })
      .sort({ order: 1 })
      .toArray(),
    collections.articles
      .aggregate<{ _id: string; n: number }>([
        { $match: PUBLIC_SUGGESTIONS() },
        { $group: { _id: "$section", n: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  const countBy = new Map(counts.map((row) => [String(row._id), row.n]));
  return (docs as CategoryDoc[])
    .map((doc) => ({
      slug: doc.slug,
      name: doc.name,
      blurb: doc.blurb ?? "",
      articleCount: countBy.get(doc.slug) ?? 0,
    }))
    .sort((a, b) => b.articleCount - a.articleCount || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// Trending topics: the most-used tags over the last month — real data only,
// an empty list when the archive has no tagged stories.
export async function trendingTopics(limit = 8): Promise<string[]> {
  await connect();
  await io();
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await collections.articles
    .aggregate<{ _id: string; n: number }>([
      {
        $match: {
          ...PUBLIC_SUGGESTIONS(),
          publishedAt: { $lte: new Date(), $gte: since },
          tags: { $exists: true },
        },
      },
      { $unwind: "$tags" },
      { $group: { _id: "$tags", n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: limit * 4 },
    ])
    .toArray()
    .catch(() => []);
  const seen = new Set<string>();
  return rows
    .map((row) => String(row._id))
    .filter((tag) => {
      const key = tag.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}

// Every active top-level desk for the filter sidebar, newest ordered, with
// each desk's story count.
export async function filterDesks(): Promise<Section[]> {
  await connect();
  await io();
  const docs = (await collections.sections
    .find({ parent: null, active: { $ne: false } })
    .sort({ order: 1 })
    .toArray()) as CategoryDoc[];
  return docs.map((doc) => ({
    slug: doc.slug,
    name: doc.name,
    blurb: doc.blurb ?? "",
  }));
}

// Kinds that map to desks present in this deployment.
export function availableKinds(activeSlugs: Set<string>): ContentKind[] {
  return KIND_IDS.filter(
    (kind) => kind === "news" || activeSlugs.has(KIND_SECTIONS[kind as Exclude<ContentKind, "news">]),
  );
}

// Display names for selected author-filter chips.
export async function authorNamesFor(slugs: string[]): Promise<Map<string, string>> {
  const resolved = await resolveEditorialAuthors(slugs);
  return new Map([...resolved.values()].map((a) => [a.slug, a.name]));
}

