import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collections, db } from "../src/db.js";
import { closeMongo, connectMongo } from "../src/mongo.js";
import {
  articlePlainText,
  articleWordCount,
  normalizeTitleKey,
  PLACEHOLDER_RE,
} from "../src/articleQuality.js";

type Article = Record<string, unknown> & {
  _id?: unknown;
  slug?: string;
  title?: string;
  body?: unknown;
  excerpt?: string;
  dek?: string;
  summary?: string;
  status?: string;
  noindex?: boolean;
  publishedAt?: Date;
  readTime?: number;
  readMinutes?: number;
  city?: string;
  tags?: string[];
  locations?: Array<Record<string, unknown>>;
  section?: string;
  sectionId?: unknown;
  isHumanReviewed?: boolean;
};

type ReasonReport = { count: number; urls: string[] };
type RollbackArticle = {
  id: string;
  slug: string;
  previous: Record<string, unknown>;
  unset: string[];
};
type RollbackAuthor = {
  id: string;
  name: string;
  previousName: string;
};

const apply = process.argv.includes("--apply");
const here = path.dirname(fileURLToPath(import.meta.url));
const reportPath = path.join(here, "adsense-audit-report.json");
const siteUrl = (process.env.SITE_URL || process.env.PUBLIC_URL || "https://goodmorningindian.in").replace(/\/+$/, "");
const THIRD_PARTY_TITLE_RE =
  /(- The Hindu|- Mashable|- Science Daily|\|SUBJECT:|XBRL|Press Release:\s*20\d{2}-20\d{2})/i;
const THIRD_PARTY_BODY_RE = /(Ajit Prasad|BEGINNER'S GUIDE TO AERONAUTICS)/i;
const AUTHOR_BIO_RE = /(JSsbsb|test|placeholder)/i;

const reasons = new Map<string, ReasonReport>();
const rollback = {
  articles: [] as RollbackArticle[],
  authors: [] as RollbackAuthor[],
};

function addReason(reason: string, url: string) {
  const current = reasons.get(reason) ?? { count: 0, urls: [] };
  current.count += 1;
  if (!current.urls.includes(url)) current.urls.push(url);
  reasons.set(reason, current);
}

function articleUrl(article: Article) {
  const slug = String(article.slug ?? article._id ?? "unknown");
  return `${siteUrl}/article/${encodeURIComponent(slug)}`;
}

function authorUrl(author: Record<string, unknown>) {
  const raw = author.slug || author.username || author.name || author._id;
  const slug = String(raw ?? "unknown")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${siteUrl}/author/${encodeURIComponent(slug || "unknown")}`;
}

function canonicalSlugBase(slug: unknown) {
  return String(slug ?? "")
    .toLowerCase()
    .replace(/-(?:copy-)?\d+$/, "")
    .replace(/-copy$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function dateValue(article: Article) {
  const published = article.publishedAt instanceof Date
    ? article.publishedAt.getTime()
    : Date.parse(String(article.publishedAt ?? ""));
  if (Number.isFinite(published)) return published;
  const id = String(article._id ?? "");
  if (/^[a-f0-9]{24}$/i.test(id)) return Number.parseInt(id.slice(0, 8), 16) * 1000;
  return Number.MAX_SAFE_INTEGER;
}

function keepComparator(left: Article, right: Article) {
  const wordDelta = articleWordCount(right.body) - articleWordCount(left.body);
  return wordDelta || dateValue(left) - dateValue(right);
}

function duplicateArticleIds(articles: Article[]) {
  const parent = articles.map((_, index) => index);
  const find = (index: number): number => {
    if (parent[index] !== index) parent[index] = find(parent[index]);
    return parent[index];
  };
  const union = (left: number, right: number) => {
    const leftRoot = find(left);
    const rightRoot = find(right);
    if (leftRoot !== rightRoot) parent[rightRoot] = leftRoot;
  };

  const titleOwners = new Map<string, number>();
  const slugOwners = new Map<string, number>();
  articles.forEach((article, index) => {
    const titleKey = normalizeTitleKey(article.title);
    const slugBase = canonicalSlugBase(article.slug);
    if (titleKey) {
      const owner = titleOwners.get(titleKey);
      if (owner === undefined) titleOwners.set(titleKey, index);
      else union(owner, index);
    }
    if (slugBase) {
      const owner = slugOwners.get(slugBase);
      if (owner === undefined) slugOwners.set(slugBase, index);
      else union(owner, index);
    }
  });

  const components = new Map<number, Article[]>();
  articles.forEach((article, index) => {
    const root = find(index);
    const list = components.get(root) ?? [];
    list.push(article);
    components.set(root, list);
  });

  const flagged = new Set<string>();
  for (const group of components.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort(keepComparator);
    for (const duplicate of sorted.slice(1)) flagged.add(String(duplicate._id ?? duplicate.slug));
  }
  return flagged;
}

function placeholderText(article: Article) {
  return [article.title, article.excerpt, article.dek, article.summary, article.body]
    .filter(Boolean)
    .join(" ");
}

function stripLeadingBy(name: string) {
  let cleaned = name.trim();
  while (/^By\s+/i.test(cleaned)) cleaned = cleaned.replace(/^By\s+/i, "").trim();
  return cleaned;
}

function jsonSafe(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (value && typeof value === "object") {
    const hex = (value as { toHexString?: () => string }).toHexString;
    if (typeof hex === "function") return hex.call(value);
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, jsonSafe(item)]),
    );
  }
  return value;
}

function buildLocationMaps(locationDocs: Array<Record<string, unknown>>) {
  const names = new Map<string, string>();
  const ids = new Map<string, string>();
  for (const location of locationDocs) {
    const name = String(location.name ?? "").trim();
    const id = String(location.locId ?? "").trim();
    if (name) names.set(name.toLowerCase(), name);
    if (id) {
      ids.set(id.toLowerCase(), id);
      if (name) ids.set(name.toLowerCase(), id);
    }
  }
  names.set("bengulu", "Bengaluru");
  names.set("bengaluru", "Bengaluru");
  const bengaluruId = ids.get("bengaluru");
  if (bengaluruId) ids.set("bengulu", bengaluruId);
  return { names, ids };
}

function titleCase(value: string) {
  return value
    .toLowerCase()
    .replace(/(^|[\s-])([a-z])/g, (_, separator: string, letter: string) =>
      `${separator}${letter.toUpperCase()}`,
    );
}

function normalizeNamedValue(value: unknown, names: Map<string, string>) {
  const text = String(value ?? "").trim();
  if (!text) return text;
  const canonical = names.get(text.toLowerCase());
  if (canonical) return canonical;
  if (text === text.toUpperCase() || text === text.toLowerCase()) return titleCase(text);
  return text;
}

function normalizeCity(value: unknown, names: Map<string, string>) {
  return normalizeNamedValue(value, names);
}

function normalizeLocations(
  locations: unknown,
  maps: { names: Map<string, string>; ids: Map<string, string> },
) {
  if (!Array.isArray(locations)) return locations;
  return locations.map((location) => {
    if (!location || typeof location !== "object" || Array.isArray(location)) return location;
    const normalized = { ...(location as Record<string, unknown>) };
    for (const key of ["countryId", "stateId", "cityId", "regionId"]) {
      const value = String(normalized[key] ?? "").trim();
      if (value) normalized[key] = maps.ids.get(value.toLowerCase()) ?? value;
    }
    if (normalized.district) {
      normalized.district = normalizeNamedValue(normalized.district, maps.names);
    }
    return normalized;
  });
}

function normalizeTags(tags: unknown, names: Map<string, string>) {
  if (!Array.isArray(tags)) return tags;
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of tags) {
    const value = String(raw ?? "").trim();
    if (!value) continue;
    const canonical = names.get(value.toLowerCase()) ?? value;
    const key = canonical.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(canonical);
  }
  return normalized;
}

function sameValue(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function articleQualityCheck(article: Article, duplicateTitles: Set<string>) {
  const text = placeholderText(article);
  const bodyText = articlePlainText(article.body);
  return {
    bodyWords: articleWordCount(article.body),
    placeholder: PLACEHOLDER_RE.test(text),
    humanReviewed: article.isHumanReviewed === true,
    duplicateTitle: duplicateTitles.has(normalizeTitleKey(article.title)),
    bodyText,
  };
}

async function main() {
  await connectMongo();
  const users = db.collection("users");
  const locations = collections.locations;
  const [articles, authorDocs, locationDocs, sectionDocs] = await Promise.all([
    collections.articles.find({}).toArray() as Promise<Article[]>,
    users.find({}).toArray() as Promise<Array<Record<string, unknown>>>,
    locations.find({}).toArray() as Promise<Array<Record<string, unknown>>>,
    collections.sections.find({ parent: null }).toArray() as Promise<Array<Record<string, unknown>>>,
  ]);

  const maps = buildLocationMaps(locationDocs);
  const duplicateIds = duplicateArticleIds(articles);
  const flaggedArticles = new Set<string>();

  for (const article of articles) {
    const url = articleUrl(article);
    const id = String(article._id ?? article.slug);
    const reasonsForArticle: string[] = [];
    const bodyWords = articleWordCount(article.body);
    const readTime = article.readTime ?? article.readMinutes;
    if (bodyWords < 400 || (typeof readTime === "number" && readTime <= 1)) {
      reasonsForArticle.push("low-value");
    }
    if (PLACEHOLDER_RE.test(placeholderText(article))) {
      reasonsForArticle.push("placeholder-test");
    }
    const bodyText = articlePlainText(article.body);
    if (THIRD_PARTY_TITLE_RE.test(String(article.title ?? "")) ||
      THIRD_PARTY_BODY_RE.test(bodyText)) {
      reasonsForArticle.push("third-party-press-release");
    }
    if (duplicateIds.has(id)) reasonsForArticle.push("duplicate");

    const normalizedCity = normalizeCity(article.city, maps.names);
    const normalizedLocations = normalizeLocations(article.locations, maps);
    const normalizedTags = normalizeTags(article.tags, maps.names);
    if (normalizedCity !== String(article.city ?? "").trim() ||
      !sameValue(normalizedLocations, article.locations)) {
      reasonsForArticle.push("city-location");
    }
    if (!sameValue(normalizedTags, article.tags)) reasonsForArticle.push("tag-case");

    if (reasonsForArticle.length) {
      flaggedArticles.add(id);
      for (const reason of reasonsForArticle) addReason(reason, url);
    }
  }

  const flaggedAuthors = new Set<string>();
  for (const author of authorDocs) {
    const profile = author.profile && typeof author.profile === "object"
      ? author.profile as Record<string, unknown>
      : {};
    const bio = String(profile.bio ?? author.bio ?? "").trim();
    const name = String(author.name ?? "").trim();
    const url = authorUrl(author);
    const id = String(author._id ?? "");
    if (!bio || AUTHOR_BIO_RE.test(bio)) {
      addReason("author-bio", url);
      flaggedAuthors.add(id);
    }
    if (/^By\s+/i.test(name)) {
      addReason("author-name", url);
      flaggedAuthors.add(id);
    }
  }

  const published = articles.filter(
    (article) => article.status === "published" && article.noindex !== true,
  );
  const publishedTitleCounts = new Map<string, number>();
  for (const article of published) {
    const key = normalizeTitleKey(article.title);
    if (key) publishedTitleCounts.set(key, (publishedTitleCounts.get(key) ?? 0) + 1);
  }
  const duplicateTitles = new Set(
    [...publishedTitleCounts].filter(([, count]) => count > 1).map(([key]) => key),
  );

  const sectionById = new Map(
    sectionDocs.map((section) => [String(section._id), String(section.slug ?? "")]),
  );
  const deskCounts = new Map(sectionDocs.map((section) => [String(section.slug), 0]));
  for (const article of published) {
    const quality = articleQualityCheck(article, duplicateTitles);
    if (quality.bodyWords < 400 || quality.placeholder ||
      !quality.humanReviewed || quality.duplicateTitle) continue;
    const desk = String(article.section ?? sectionById.get(String(article.sectionId)) ?? "");
    if (deskCounts.has(desk)) deskCounts.set(desk, (deskCounts.get(desk) ?? 0) + 1);
  }

  const deskQuality = sectionDocs.map((section) => {
    const slug = String(section.slug ?? "");
    const count = deskCounts.get(slug) ?? 0;
    return {
      desk: String(section.name ?? slug),
      slug,
      qualityArticles: count,
      belowMinimum: count < 5,
    };
  });

  if (apply) {
    for (const article of articles) {
      const id = String(article._id ?? article.slug);
      const normalizedCity = normalizeCity(article.city, maps.names);
      const normalizedLocations = normalizeLocations(article.locations, maps);
      const normalizedTags = normalizeTags(article.tags, maps.names);
      const set: Record<string, unknown> = {};
      const fields = ["status", "noindex", "adsenseFlag", "adsenseFlagReason", "city", "tags", "locations"];
      const previous: Record<string, unknown> = {};
      const unset: string[] = [];

      if (flaggedArticles.has(id)) {
        const articleReasons = [...reasons.entries()]
          .filter(([, report]) => report.urls.includes(articleUrl(article)))
          .map(([reason]) => reason);
        set.status = "draft";
        set.noindex = true;
        set.adsenseFlag = true;
        set.adsenseFlagReason = articleReasons;
      }
      if (normalizedCity !== String(article.city ?? "").trim()) set.city = normalizedCity;
      if (!sameValue(normalizedLocations, article.locations)) set.locations = normalizedLocations;
      if (!sameValue(normalizedTags, article.tags)) set.tags = normalizedTags;
      if (!Object.keys(set).length) continue;

      for (const field of fields) {
        if (!(field in set)) continue;
        if (Object.hasOwn(article, field)) previous[field] = jsonSafe(article[field]);
        else unset.push(field);
      }
      await collections.articles.updateOne({ _id: article._id }, { $set: set });
      rollback.articles.push({
        id: String(article._id ?? ""),
        slug: String(article.slug ?? ""),
        previous,
        unset,
      });
    }

    for (const author of authorDocs) {
      const id = String(author._id ?? "");
      if (!flaggedAuthors.has(id)) continue;
      const name = String(author.name ?? "").trim();
      const cleaned = stripLeadingBy(name);
      if (cleaned === name) continue;
      await users.updateOne({ _id: author._id }, { $set: { name: cleaned } });
      rollback.authors.push({
        id,
        name: String(author.name ?? ""),
        previousName: String(author.name ?? ""),
      });
    }
  }

  const report = {
    mode: apply ? "apply" : "dry-run",
    generatedAt: new Date().toISOString(),
    counts: {
      articlesScanned: articles.length,
      articlesFlagged: flaggedArticles.size,
      authorsScanned: authorDocs.length,
      authorsFlagged: flaggedAuthors.size,
      desksBelowFive: deskQuality.filter((desk) => desk.belowMinimum).length,
    },
    reasons: Object.fromEntries(
      [...reasons.entries()].map(([reason, report]) => [reason, report]),
    ),
    deskQuality,
    rollback,
  };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(`${apply ? "Applied" : "Dry-run"} audit report: ${reportPath}`);
  console.log(
    `Articles: ${articles.length} scanned, ${flaggedArticles.size} flagged; authors: ${authorDocs.length} scanned, ${flaggedAuthors.size} flagged.`,
  );
  const below = deskQuality.filter((desk) => desk.belowMinimum);
  if (below.length) {
    console.log("Desks with fewer than 5 quality articles:");
    for (const desk of below) console.log(`- ${desk.desk} (${desk.slug}): ${desk.qualityArticles}`);
  } else {
    console.log("All desks have at least 5 quality articles.");
  }
}

main()
  .catch((error) => {
    console.error("[adsense-audit] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeMongo().catch(() => {});
  });
