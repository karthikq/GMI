import { headlineSimilarity, normalizeStoryUrl, titleKey } from "./rss.js";

const STOP_WORDS = new Set(
  "about after again against all also and any are around because before between both but can could did does during each from had has have into its just more most much near not now off once only other over said says should since some such than that the their them then there these they this those through under until upon very was were what when where which while will with would".split(
    " ",
  ),
);
const TOKEN_ALIASES = new Map([
  ["cuts", "reduce"],
  ["cut", "reduce"],
  ["lower", "reduce"],
  ["lowers", "reduce"],
  ["lowered", "reduce"],
  ["reduces", "reduce"],
  ["reduced", "reduce"],
  ["eases", "ease"],
  ["eased", "ease"],
  ["falls", "fall"],
  ["fell", "fall"],
  ["announced", "announce"],
  ["announces", "announce"],
  ["announcing", "announce"],
]);
const ENTITY_ALIASES = new Map([
  ["reserve bank of india", "rbi"],
  ["india meteorological department", "imd"],
  ["press information bureau", "pib"],
]);

const clamp = (value, min = 0, max = 100) => Math.min(max, Math.max(min, value));
const words = (value) =>
  String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word))
    .map((word) => TOKEN_ALIASES.get(word) ?? word);

export function tokenSimilarity(left, right) {
  const a = new Set(words(left));
  const b = new Set(words(right));
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const word of a) if (b.has(word)) overlap += 1;
  return overlap / (a.size + b.size - overlap);
}

export function extractNamedEntities(value) {
  const text = String(value ?? "").replace(/<[^>]*>/g, " ");
  const entities =
    text.match(
      /\b(?:[A-Z][a-z]+|[A-Z]{2,})(?:\s+(?:(?:of|for|and|the)\s+)?(?:[A-Z][a-z]+|[A-Z]{2,})){0,4}\b/g,
    ) ?? [];
  return [
    ...new Set(
      entities
        .map((entity) => entity.toLowerCase().replace(/\s+/g, " ").trim())
        .map((entity) => ENTITY_ALIASES.get(entity) ?? entity)
        .filter((entity) => entity.length > 2),
    ),
  ];
}

function entitySimilarity(left, right) {
  const a = new Set(extractNamedEntities(left));
  const b = new Set(extractNamedEntities(right));
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const entity of a) if (b.has(entity)) overlap += 1;
  return overlap / Math.max(a.size, b.size);
}

function timestamp(article) {
  const value =
    article?.publishedAt ??
    article?.firstPublishedAt ??
    article?.discoveredAt ??
    article?.lastUpdatedAt;
  const time = new Date(value ?? 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

export function articleSimilarity(left, right, maxAgeMs = 36 * 60 * 60 * 1000) {
  const leftUrl = normalizeStoryUrl(left?.url ?? left?.normalizedUrl ?? "");
  const rightUrl = normalizeStoryUrl(right?.url ?? right?.normalizedUrl ?? "");
  if (leftUrl && leftUrl === rightUrl) return 1;
  const delta = Math.abs(timestamp(left) - timestamp(right));
  if (delta > maxAgeMs) return 0;

  const titleScore = Math.max(
    headlineSimilarity(left?.title, right?.title),
    tokenSimilarity(left?.title, right?.title),
  );
  const summaryScore = tokenSimilarity(left?.summary, right?.summary);
  const entityScore = entitySimilarity(left?.title, right?.title);
  const keywords = tokenSimilarity(
    `${left?.title ?? ""} ${left?.summary ?? ""}`,
    `${right?.title ?? ""} ${right?.summary ?? ""}`,
  );

  if (titleScore >= 0.88) return titleScore;
  if (titleScore >= 0.68 && (entityScore >= 0.2 || summaryScore >= 0.42)) {
    return 0.58 * titleScore + 0.24 * summaryScore + 0.18 * entityScore;
  }
  if (keywords >= 0.55 && entityScore >= 0.2 && delta <= 12 * 60 * 60 * 1000) {
    return 0.65 * keywords + 0.35 * entityScore;
  }
  return 0;
}

export function isSyndicatedCopy(article, existingArticles) {
  const host = new URL(article.url).hostname.replace(/^www\./, "").toLowerCase();
  return existingArticles.find((existing) => {
    if (String(existing.sourceId) === String(article.sourceId)) return false;
    let existingHost = "";
    try {
      existingHost = new URL(existing.url).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      return false;
    }
    if (host === existingHost) return false;
    const sameHeadline = titleKey(article.title) === titleKey(existing.title);
    const summarySimilarity = tokenSimilarity(article.summary, existing.summary);
    const publishedDelta = Math.abs(timestamp(article) - timestamp(existing));
    return (
      sameHeadline &&
      (summarySimilarity >= 0.72 ||
        (!words(article.summary).length && !words(existing.summary).length && publishedDelta <= 10 * 60_000))
    );
  }) ?? null;
}

export function priorityScore({
  articles,
  sourceRecords,
  editorialPriority = 0,
  weights = {},
  now = new Date(),
}) {
  const currentTime = now.getTime();
  const independent = new Set();
  const sourceById = new Map(sourceRecords.map((source) => [String(source._id), source]));
  let credibilityTotal = 0;
  let credibilityCount = 0;
  for (const article of articles) {
    if (article.syndicatedCopy) continue;
    const source = sourceById.get(String(article.sourceId));
    const key = (() => {
      try {
        return new URL(article.url).hostname.replace(/^www\./, "").toLowerCase();
      } catch {
        return String(article.sourceId);
      }
    })();
    if (!independent.has(key)) {
      independent.add(key);
      credibilityTotal += clamp(Number(source?.credibilityScore ?? 50));
      credibilityCount += 1;
    }
  }
  const recent = articles.filter((article) => currentTime - new Date(article.discoveredAt ?? 0).getTime() <= 60 * 60_000).length;
  const previous = articles.filter((article) => {
    const age = currentTime - new Date(article.discoveredAt ?? 0).getTime();
    return age > 60 * 60_000 && age <= 120 * 60_000;
  }).length;
  const firstPublished = Math.min(...articles.map(timestamp).filter(Boolean), currentTime);
  const ageHours = Math.max(0, (currentTime - firstPublished) / 3_600_000);
  const official = articles.some((article) => sourceById.get(String(article.sourceId))?.officialAnnouncement);
  const components = {
    sourceDiversity: clamp((independent.size / 5) * 100),
    credibility: credibilityCount ? credibilityTotal / credibilityCount : 0,
    growth: clamp(recent * 12 + Math.max(0, recent - previous) * 8),
    recency: clamp(100 * Math.exp(-ageHours / 24)),
    editorial: clamp(Number(editorialPriority)) * 20,
    official: official ? 100 : 0,
  };
  const defaults = {
    sourceDiversity: 25,
    growth: 20,
    recency: 20,
    credibility: 20,
    editorial: 10,
    official: 5,
  };
  const weightEntries = Object.entries(defaults).map(([key, fallback]) => [
    key,
    clamp(Number(weights[key] ?? fallback), 0, 100),
  ]);
  const totalWeight = weightEntries.reduce((sum, [, value]) => sum + value, 0);
  const score = totalWeight
    ? weightEntries.reduce((sum, [key, value]) => sum + components[key] * value, 0) / totalWeight
    : 0;
  return {
    score: Math.round(clamp(score)),
    independentSourceCount: independent.size,
    components,
  };
}

export function classifyPriority(score, thresholds = {}) {
  const critical = clamp(Number(thresholds.critical ?? 85));
  const high = clamp(Number(thresholds.high ?? 70));
  const medium = clamp(Number(thresholds.medium ?? 40));
  if (score >= critical) return "critical";
  if (score >= high) return "high";
  if (score >= medium) return "medium";
  return "low";
}

export function topicTerms(articles) {
  const counts = new Map();
  for (const article of articles) {
    const unique = new Set([
      ...extractNamedEntities(article.title),
      ...words(article.title).filter((word) => !STOP_WORDS.has(word)),
    ]);
    for (const term of unique) counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1])
    .map(([term]) => term);
}

export function trendingScore({ recentStories, previousStories, sourceCount, newestAt, now = new Date() }) {
  const ageHours = Math.max(0, (now.getTime() - new Date(newestAt ?? 0).getTime()) / 3_600_000);
  const growth = recentStories / Math.max(1, previousStories);
  return Math.round(
    clamp(
      recentStories * 10 +
        Math.min(growth, 5) * 8 +
        Math.min(sourceCount, 5) * 5 +
        25 * Math.exp(-ageHours / 24),
    ),
  );
}
