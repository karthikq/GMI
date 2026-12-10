import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { collections } from "./db.js";
import {
  assertSafeFeedUrl,
  fetchFeedXml,
  headlineSimilarity,
  normalizeFeedUrl,
  parseFeed,
  sha256,
  titleKey,
} from "./rss.js";
import {
  assertImagesEnabled,
  enrichStoriesWithoutImages,
  findStoryImages,
  imageProviders,
  recordImageSelect,
  searchImageProviders,
} from "./images.js";

const PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 50;
const LOCK_KEY = "news-discovery-fetch";
const LOCK_TTL_MS = 10 * 60 * 1000;
const DUPLICATE_WINDOW_DAYS = 14;
const STORY_STATUSES = new Set(["new", "saved", "dismissed", "duplicate", "converted"]);
const OFFICIAL_FEED_PRESETS = [
  {
    key: "pib-press-releases",
    name: "PIB — Press Releases",
    feedUrl: "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1",
    homepageUrl: "https://pib.gov.in/",
    desk: "india",
    subsection: "",
    issuer: "Press Information Bureau",
  },
  {
    key: "rbi-press-releases",
    name: "RBI — Press Releases",
    feedUrl: "https://rbi.org.in/pressreleases_rss.xml",
    homepageUrl: "https://rbi.org.in/",
    desk: "economy",
    subsection: "rbi",
    issuer: "Reserve Bank of India",
  },
  {
    key: "rbi-notifications",
    name: "RBI — Notifications",
    feedUrl: "https://rbi.org.in/notifications_rss.xml",
    homepageUrl: "https://rbi.org.in/",
    desk: "economy",
    subsection: "rbi",
    issuer: "Reserve Bank of India",
  },
  {
    key: "imd-nowcast",
    name: "IMD — Nowcast Warnings",
    feedUrl: "https://mausam.imd.gov.in/imd_latest/contents/dist_nowcast_rss.php",
    homepageUrl: "https://mausam.imd.gov.in/",
    desk: "environment",
    subsection: "weather",
    issuer: "India Meteorological Department",
  },
];
// ISRO's official press page is supported by source records and desk mapping,
// but ISRO does not currently publish a verified RSS/Atom feed to subscribe to.

const text = (value, max = Infinity) => String(value ?? "").trim().slice(0, max);
const slug = (value) => text(value, 80).toLowerCase();
const dateOnly = (value) => /^\d{4}-\d{2}-\d{2}$/.test(text(value, 10));

function oid(value) {
  try {
    return new ObjectId(text(value, 40));
  } catch {
    throw Object.assign(new Error("Invalid identifier."), { status: 400 });
  }
}

function actorFrom(req) {
  return {
    id: text(req.headers["x-actor-id"], 80),
    name: text(req.headers["x-actor-name"], 160) || "Editorial user",
  };
}

function authorized(req, res, next) {
  const secret = process.env.DISCOVERY_INTERNAL_SECRET || process.env.PUSH_INTERNAL_SECRET || "";
  if (!secret) return res.status(503).json({ error: "Discovery API is not configured." });
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(text(req.headers.authorization, 1000));
  const ok = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  if (!ok) return res.status(401).json({ error: "Unauthorized." });
  next();
}

function sourceView(doc) {
  return {
    id: String(doc._id),
    name: doc.name,
    feedUrl: doc.feedUrl,
    homepageUrl: doc.homepageUrl ?? "",
    enabled: Boolean(doc.enabled),
    desk: doc.desk ?? "",
    subsection: doc.subsection ?? "",
    fetchIntervalMinutes: doc.fetchIntervalMinutes ?? 30,
    issuer: doc.issuer ?? "",
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
    lastFetchAt: doc.lastFetchAt ?? null,
    lastSuccessAt: doc.lastSuccessAt ?? null,
    lastError: doc.lastError ?? "",
    consecutiveFailures: doc.consecutiveFailures ?? 0,
    lastTestAt: doc.lastTestAt ?? null,
  };
}

function storyView(doc) {
  return {
    id: String(doc._id),
    title: doc.title,
    summary: doc.summary ?? "",
    sourceId: String(doc.sourceId),
    sourceName: doc.sourceName,
    sourceUrl: doc.sourceUrl ?? "",
    url: doc.url,
    externalId: doc.externalId ?? "",
    publishedAt: doc.publishedAt ?? null,
    discoveredAt: doc.discoveredAt,
    desk: doc.desk ?? "",
    subsection: doc.subsection ?? "",
    status: doc.status,
    duplicateOf: doc.duplicateOf ? String(doc.duplicateOf) : "",
    convertedArticleId: doc.convertedArticleId ? String(doc.convertedArticleId) : "",
    convertedArticleSlug: doc.convertedArticleSlug ?? "",
    aiGenerationId: doc.aiGenerationId ? String(doc.aiGenerationId) : "",
    aiGeneratedAt: doc.aiGeneratedAt ?? null,
    aiModel: doc.aiModel ?? "",
    savedBy: doc.savedBy ?? null,
    updatedAt: doc.updatedAt ?? null,
    // Feature-image metadata — all optional so older records stay untouched.
    imageUrl: doc.imageUrl ?? "",
    imageSource: doc.imageSource ?? "",
    imageSourceUrl: doc.imageSourceUrl ?? "",
    imageCaption: doc.imageCaption ?? "",
    imageCredit: doc.imageCredit ?? "",
    imageAltText: doc.imageAltText ?? "",
    imageLicense: doc.imageLicense ?? "",
    imageLicenseUrl: doc.imageLicenseUrl ?? "",
    imageUsageStatus: doc.imageUsageStatus ?? "",
    imageCandidates: (doc.imageCandidates ?? []).slice(0, 14),
    imageSearchedAt: doc.imageSearchedAt ?? null,
  };
}

function logView(doc) {
  return {
    id: String(doc._id),
    sourceId: doc.sourceId ? String(doc.sourceId) : "",
    sourceName: doc.sourceName ?? "",
    trigger: doc.trigger,
    status: doc.status,
    startedAt: doc.startedAt,
    finishedAt: doc.finishedAt,
    durationMs: doc.durationMs ?? 0,
    itemCount: doc.itemCount ?? 0,
    insertedCount: doc.insertedCount ?? 0,
    duplicateCount: doc.duplicateCount ?? 0,
    error: doc.error ?? "",
  };
}

async function validateSectionRefs(deskSlug, subsectionSlug) {
  const desk = text(deskSlug, 80).toLowerCase();
  if (!desk) return { desk: "", subsection: "" };
  const section = await collections.sections.findOne({ slug: desk, $or: [{ parent: null }, { parent: { $exists: false } }] });
  if (!section) throw Object.assign(new Error("Choose a valid desk."), { status: 400 });
  const subsection = text(subsectionSlug, 80).toLowerCase();
  if (!subsection) return { desk, subsection: "" };
  const child = await collections.sections.findOne({ slug: subsection, parent: section._id });
  if (!child) throw Object.assign(new Error("Choose a valid subsection for the desk."), { status: 400 });
  return { desk, subsection };
}

async function sourcePayload(body, existing = null) {
  const payload = {};
  if (!existing || body.name !== undefined) {
    payload.name = text(body.name, 120);
    if (!payload.name) throw Object.assign(new Error("Source name is required."), { status: 400 });
  }
  if (!existing || body.feedUrl !== undefined) {
    payload.feedUrl = await assertSafeFeedUrl(body.feedUrl);
    payload.normalizedFeedUrl = normalizeFeedUrl(payload.feedUrl);
  }
  if (body.homepageUrl !== undefined || !existing) {
    const home = text(body.homepageUrl, 1000);
    payload.homepageUrl = home ? await assertSafeFeedUrl(home) : "";
  }
  if (body.enabled !== undefined || !existing) payload.enabled = Boolean(body.enabled ?? true);
  if (body.fetchIntervalMinutes !== undefined || !existing) {
    const interval = Number(body.fetchIntervalMinutes ?? 30);
    if (!Number.isFinite(interval) || interval < 5 || interval > 24 * 60) {
      throw Object.assign(new Error("Fetch interval must be between 5 minutes and 24 hours."), { status: 400 });
    }
    payload.fetchIntervalMinutes = Math.round(interval);
  }
  if (body.desk !== undefined || body.subsection !== undefined || !existing) {
    Object.assign(payload, await validateSectionRefs(body.desk ?? existing?.desk, body.subsection ?? existing?.subsection));
  }
  if (body.issuer !== undefined || !existing) payload.issuer = text(body.issuer, 160);
  return payload;
}

async function ensureUniqueFeed(normalizedFeedUrl, excludeId = null) {
  const query = { normalizedFeedUrl };
  if (excludeId) query._id = { $ne: excludeId };
  if (await collections.newsSources.findOne(query)) {
    throw Object.assign(new Error("This feed is already configured."), { status: 409 });
  }
}

async function listSources() {
  const sources = await collections.newsSources.find({}).sort({ enabled: -1, name: 1 }).toArray();
  const used = new Set(sources.map((source) => source.normalizedFeedUrl));
  return {
    sources: sources.map(sourceView),
    presets: OFFICIAL_FEED_PRESETS.map((preset) => ({
      ...preset,
      configured: used.has(normalizeFeedUrl(preset.feedUrl)),
    })),
    unsupported: [
      {
        name: "ISRO — Press Releases",
        homepageUrl: "https://www.isro.gov.in/Press.html",
        note: "No verified official RSS/Atom feed is currently published.",
      },
    ],
  };
}

async function createSource(req) {
  const actor = actorFrom(req);
  const payload = await sourcePayload(req.body ?? {});
  await ensureUniqueFeed(payload.normalizedFeedUrl);
  const now = new Date();
  const doc = {
    ...payload,
    consecutiveFailures: 0,
    createdAt: now,
    updatedAt: now,
    createdBy: actor,
  };
  const result = await collections.newsSources.insertOne(doc);
  return { source: sourceView({ ...doc, _id: result.insertedId }) };
}

async function updateSource(req) {
  const id = oid(req.params.id);
  const existing = await collections.newsSources.findOne({ _id: id });
  if (!existing) throw Object.assign(new Error("Source not found."), { status: 404 });
  const payload = await sourcePayload(req.body ?? {}, existing);
  if (payload.normalizedFeedUrl) await ensureUniqueFeed(payload.normalizedFeedUrl, id);
  await collections.newsSources.updateOne({ _id: id }, { $set: { ...payload, updatedAt: new Date() } });
  const source = await collections.newsSources.findOne({ _id: id });
  return { source: sourceView(source) };
}

async function sourceLogs(req) {
  const id = oid(req.params.id);
  const logs = await collections.newsFetchLogs.find({ sourceId: id }).sort({ startedAt: -1 }).limit(30).toArray();
  return { logs: logs.map(logView) };
}

async function writeLog(doc) {
  const result = await collections.newsFetchLogs.insertOne(doc);
  return result.insertedId;
}

async function testSource(req) {
  const id = oid(req.params.id);
  const source = await collections.newsSources.findOne({ _id: id });
  if (!source) throw Object.assign(new Error("Source not found."), { status: 404 });
  const startedAt = new Date();
  try {
    const xml = await fetchFeedXml(source.feedUrl, { timeoutMs: 10_000, retries: 1 });
    const parsed = parseFeed(xml);
    const finishedAt = new Date();
    await Promise.all([
      collections.newsSources.updateOne(
        { _id: id },
        { $set: { lastTestAt: finishedAt, lastError: "", updatedAt: finishedAt } },
      ),
      writeLog({
        sourceId: id,
        sourceName: source.name,
        trigger: "test",
        status: "success",
        startedAt,
        finishedAt,
        durationMs: finishedAt - startedAt,
        itemCount: parsed.items.length,
      }),
    ]);
    return {
      ok: true,
      feedTitle: parsed.title,
      itemCount: parsed.items.length,
      latestItems: parsed.items.slice(0, 3).map(({ title, publishedAt }) => ({ title, publishedAt })),
    };
  } catch (error) {
    const finishedAt = new Date();
    const message = text(error?.message ?? "Feed test failed.", 500);
    await Promise.all([
      collections.newsSources.updateOne(
        { _id: id },
        { $set: { lastTestAt: finishedAt, lastError: message, updatedAt: finishedAt } },
      ),
      writeLog({
        sourceId: id,
        sourceName: source.name,
        trigger: "test",
        status: "failed",
        startedAt,
        finishedAt,
        durationMs: finishedAt - startedAt,
        error: message,
      }),
    ]);
    return { ok: false, error: message };
  }
}

async function acquireLock() {
  const now = new Date();
  const result = await collections.discoveryLocks.findOneAndUpdate(
    { _id: LOCK_KEY, $or: [{ expiresAt: { $lte: now } }, { expiresAt: { $exists: false } }] },
    { $set: { expiresAt: new Date(now.getTime() + LOCK_TTL_MS), owner: crypto.randomUUID(), acquiredAt: now } },
    { upsert: true, returnDocument: "after" },
  );
  if (!result || result.owner === undefined) {
    throw Object.assign(new Error("A discovery fetch is already running."), { status: 409 });
  }
  return result.owner;
}

async function releaseLock(owner) {
  await collections.discoveryLocks.deleteOne({ _id: LOCK_KEY, owner }).catch(() => {});
}

async function extendLock(owner) {
  await collections.discoveryLocks.updateOne(
    { _id: LOCK_KEY, owner },
    { $set: { expiresAt: new Date(Date.now() + LOCK_TTL_MS) } },
  ).catch(() => {});
}

async function findTitleDuplicate(item) {
  const key = titleKey(item.title);
  if (!key) return null;
  const since = new Date(Date.now() - DUPLICATE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const candidates = await collections.discoveredStories
    .find({ discoveredAt: { $gte: since }, status: { $ne: "dismissed" } }, { projection: { title: 1, titleKey: 1 } })
    .limit(500)
    .toArray();
  return candidates.find((candidate) => candidate.titleKey === key || headlineSimilarity(candidate.title, item.title) >= 0.86) ?? null;
}

async function storeItems(source, items) {
  let inserted = 0;
  let duplicates = 0;
  for (const item of items) {
    const normalizedUrl = item.url;
    const titleHash = titleKey(item.title);
    const now = new Date();
    const duplicate = await findTitleDuplicate(item);
    const doc = {
      title: item.title,
      summary: item.summary,
      sourceId: source._id,
      sourceName: source.name,
      sourceUrl: source.homepageUrl ?? "",
      url: item.url,
      normalizedUrl,
      urlHash: sha256(normalizedUrl),
      externalId: item.externalId,
      externalHash: sha256(item.externalId),
      titleKey: titleHash,
      publishedAt: item.publishedAt ?? now,
      discoveredAt: now,
      desk: source.desk ?? "",
      subsection: source.subsection ?? "",
      categories: item.categories ?? [],
      status: duplicate ? "duplicate" : "new",
      duplicateOf: duplicate?._id ?? null,
      // Feed-supplied article image. Reuse rights are unverified by default —
      // feed/OG images are the publisher's copyrighted work until an editor
      // confirms permission.
      ...(item.images?.length
        ? {
            imageUrl: item.images[0].url,
            imageSource: "feed",
            imageSourceUrl: item.url,
            imageCaption: item.images[0].caption ?? "",
            imageCredit: item.images[0].credit ?? "",
            imageAltText: item.images[0].caption || item.title,
            imageLicense: "",
            imageLicenseUrl: "",
            imageUsageStatus: "unverified",
            imageCandidates: item.images.map((image) => ({
              ...image,
              provider: "feed",
              providerLabel: source.name,
              sourceUrl: item.url,
              reuse: "unverified",
              fetchedAt: now,
            })),
          }
        : {}),
      createdAt: now,
      updatedAt: now,
    };
    try {
      await collections.discoveredStories.insertOne(doc);
      if (duplicate) duplicates += 1;
      else inserted += 1;
    } catch (error) {
      if (error?.code === 11000) {
        duplicates += 1;
        continue;
      }
      throw error;
    }
  }
  return { inserted, duplicates };
}

async function fetchSource(source, trigger) {
  const startedAt = new Date();
  try {
    const xml = await fetchFeedXml(source.feedUrl);
    const parsed = parseFeed(xml);
    const counts = await storeItems(source, parsed.items);
    const finishedAt = new Date();
    await Promise.all([
      collections.newsSources.updateOne(
        { _id: source._id },
        {
          $set: {
            lastFetchAt: finishedAt,
            lastSuccessAt: finishedAt,
            lastError: "",
            updatedAt: finishedAt,
          },
          $unset: { nextFetchAt: "" },
          $inc: { fetchCount: 1 },
        },
      ),
      writeLog({
        sourceId: source._id,
        sourceName: source.name,
        trigger,
        status: "success",
        startedAt,
        finishedAt,
        durationMs: finishedAt - startedAt,
        itemCount: parsed.items.length,
        insertedCount: counts.inserted,
        duplicateCount: counts.duplicates,
      }),
    ]);
    return { source: source.name, ok: true, itemCount: parsed.items.length, ...counts };
  } catch (error) {
    const finishedAt = new Date();
    const message = text(error?.message ?? "Feed fetch failed.", 500);
    await Promise.all([
      collections.newsSources.updateOne(
        { _id: source._id },
        {
          $set: { lastFetchAt: finishedAt, lastError: message, updatedAt: finishedAt },
          $inc: { consecutiveFailures: 1 },
        },
      ),
      writeLog({
        sourceId: source._id,
        sourceName: source.name,
        trigger,
        status: "failed",
        startedAt,
        finishedAt,
        durationMs: finishedAt - startedAt,
        error: message,
      }),
    ]);
    return { source: source.name, ok: false, error: message };
  }
}

export async function runDiscoveryFetch({ trigger = "scheduler", force = false, sourceId = null } = {}) {
  const owner = await acquireLock();
  try {
    const query = sourceId ? { _id: oid(sourceId) } : { enabled: true };
    const sources = await collections.newsSources.find(query).sort({ name: 1 }).toArray();
    const now = Date.now();
    const due = force
      ? sources
      : sources.filter((source) => {
          const last = source.lastFetchAt ? new Date(source.lastFetchAt).getTime() : 0;
          return now - last >= (source.fetchIntervalMinutes ?? 30) * 60_000;
        });
    const results = [];
    for (const source of due) {
      await extendLock(owner);
      results.push(await fetchSource(source, trigger));
    }
    // Bounded enrichment: scrape the source page for stories that have no
    // image yet. Errors inside the pass never fail the fetch run.
    await extendLock(owner);
    const images = await enrichStoriesWithoutImages().catch(() => ({ checked: 0, found: 0 }));
    return {
      checkedSources: sources.length,
      fetchedSources: results.length,
      inserted: results.reduce((sum, result) => sum + (result.inserted ?? 0), 0),
      duplicates: results.reduce((sum, result) => sum + (result.duplicates ?? 0), 0),
      images,
      results,
    };
  } finally {
    await releaseLock(owner);
  }
}

function startOfToday() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function buildStoryQuery(query) {
  const filter = {};
  const q = text(query.q, 120);
  if (q) {
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { title: { $regex: safe, $options: "i" } },
      { summary: { $regex: safe, $options: "i" } },
      { sourceName: { $regex: safe, $options: "i" } },
    ];
  }
  const status = text(query.status, 30);
  if (STORY_STATUSES.has(status)) filter.status = status;
  const desk = slug(query.desk);
  if (desk) filter.desk = desk;
  const subsection = slug(query.subsection);
  if (subsection) filter.subsection = subsection;
  if (query.sourceId) filter.sourceId = oid(query.sourceId);
  const range = {};
  if (dateOnly(query.from)) range.$gte = new Date(`${query.from}T00:00:00.000Z`);
  if (dateOnly(query.to)) range.$lt = new Date(new Date(`${query.to}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000);
  if (Object.keys(range).length) filter.publishedAt = range;
  return filter;
}

async function dashboard(req) {
  const filter = buildStoryQuery(req.query);
  const page = Math.max(1, Number.parseInt(text(req.query.page), 10) || 1);
  const perPage = Math.min(MAX_PAGE_SIZE, Math.max(1, Number.parseInt(text(req.query.perPage), 10) || PAGE_SIZE));
  const today = startOfToday();
  const [total, todayCount, saved, converted, stories, sources, recentLogs] = await Promise.all([
    collections.discoveredStories.countDocuments(filter),
    collections.discoveredStories.countDocuments({ discoveredAt: { $gte: today } }),
    collections.discoveredStories.countDocuments({ status: "saved" }),
    collections.discoveredStories.countDocuments({ status: "converted" }),
    collections.discoveredStories
      .find(filter)
      .sort({ publishedAt: -1, discoveredAt: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage)
      .toArray(),
    collections.newsSources.find({}).toArray(),
    collections.newsFetchLogs.find({}).sort({ startedAt: -1 }).limit(10).toArray(),
  ]);
  const enabled = sources.filter((source) => source.enabled);
  return {
    overview: {
      totalDiscovered: await collections.discoveredStories.countDocuments({}),
      newToday: todayCount,
      savedStories: saved,
      convertedDrafts: converted,
      sources: {
        total: sources.length,
        enabled: enabled.length,
        healthy: enabled.filter((source) => source.lastSuccessAt && !source.lastError).length,
        failing: enabled.filter((source) => source.lastError).length,
        neverFetched: enabled.filter((source) => !source.lastFetchAt).length,
      },
      lastFetchAt: sources
        .map((source) => source.lastFetchAt)
        .filter(Boolean)
        .sort((a, b) => new Date(b) - new Date(a))[0] ?? null,
    },
    stories: stories.map(storyView),
    sources: sources.map(sourceView),
    recentLogs: recentLogs.map(logView),
    pagination: {
      page,
      perPage,
      total,
      totalPages: Math.max(1, Math.ceil(total / perPage)),
    },
  };
}

async function getStory(req) {
  const story = await collections.discoveredStories.findOne({ _id: oid(req.params.id) });
  if (!story) throw Object.assign(new Error("Story not found."), { status: 404 });
  return { story: storyView(story) };
}

async function updateStoryStatus(req, status) {
  const id = oid(req.params.id);
  const actor = actorFrom(req);
  const patch = { status, updatedAt: new Date() };
  if (status === "saved") patch.savedBy = actor;
  if (status === "duplicate") {
    const duplicateOf = text(req.body?.duplicateOf, 80);
    patch.duplicateOf = duplicateOf ? oid(duplicateOf) : null;
  }
  const result = await collections.discoveredStories.findOneAndUpdate(
    { _id: id },
    { $set: patch },
    { returnDocument: "after" },
  );
  if (!result) throw Object.assign(new Error("Story not found."), { status: 404 });
  return { story: storyView(result) };
}

async function markConverted(req) {
  const id = oid(req.params.id);
  const actor = actorFrom(req);
  const articleId = text(req.body?.articleId, 80);
  const articleSlug = text(req.body?.articleSlug, 200);
  if (!articleId && !articleSlug) {
    throw Object.assign(new Error("Article identifier is required."), { status: 400 });
  }
  const result = await collections.discoveredStories.findOneAndUpdate(
    { _id: id },
    {
      $set: {
        status: "converted",
        convertedArticleId: articleId ? oid(articleId) : null,
        convertedArticleSlug: articleSlug,
        convertedBy: actor,
        convertedAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  if (!result) throw Object.assign(new Error("Story not found."), { status: 404 });
  return { story: storyView(result) };
}

// ── Feature-image discovery ────────────────────────────────────────────────

async function findImages(req) {
  assertImagesEnabled();
  const story = await collections.discoveredStories.findOne({ _id: oid(req.params.id) });
  if (!story) throw Object.assign(new Error("Story not found."), { status: 404 });
  const result = await findStoryImages(story);
  const fresh = await collections.discoveredStories.findOne({ _id: story._id });
  return {
    story: storyView(fresh ?? story),
    keywords: result.keywords,
    providers: imageProviders(),
  };
}

const IMAGE_USAGE_STATUSES = new Set(["unverified", "cleared", "rejected"]);

// An editor's rights decision on the story's imported image — recorded with
// the actor for the audit trail.
async function setImageStatus(req) {
  const id = oid(req.params.id);
  const status = text(req.body?.status, 20);
  if (!IMAGE_USAGE_STATUSES.has(status)) {
    throw Object.assign(new Error("Unsupported image usage status."), { status: 400 });
  }
  const actor = actorFrom(req);
  const result = await collections.discoveredStories.findOneAndUpdate(
    { _id: id },
    {
      $set: {
        imageUsageStatus: status,
        imageUsageBy: actor,
        imageUsageAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  if (!result) throw Object.assign(new Error("Story not found."), { status: 404 });
  return { story: storyView(result) };
}

async function imageSearch(req) {
  assertImagesEnabled();
  const q = text(req.query.q ?? req.body?.q, 120);
  if (!q) throw Object.assign(new Error("Enter a search term."), { status: 400 });
  return searchImageProviders(q);
}

const route = (handler) => async (req, res, next) => {
  try {
    res.json(await handler(req));
  } catch (error) {
    next(error);
  }
};

export function registerDiscoveryRoutes(app) {
  const base = "/api/internal/news-discovery";
  app.use(base, authorized);
  app.get(`${base}/dashboard`, route(dashboard));
  app.get(`${base}/sources`, route(async () => listSources()));
  app.post(`${base}/sources`, route(createSource));
  app.patch(`${base}/sources/:id`, route(updateSource));
  app.post(`${base}/sources/:id/test`, route(testSource));
  app.get(`${base}/sources/:id/logs`, route(sourceLogs));
  app.post(`${base}/fetch`, route(async (req) =>
    runDiscoveryFetch({
      trigger: text(req.body?.trigger, 40) || "manual",
      force: req.body?.force !== false,
      sourceId: req.body?.sourceId ? text(req.body.sourceId, 80) : null,
    }),
  ));
  app.get(`${base}/stories/:id`, route(getStory));
  app.post(`${base}/stories/:id/status`, route(async (req) => {
    const status = text(req.body?.status, 30);
    if (!["saved", "dismissed", "duplicate", "new"].includes(status)) {
      throw Object.assign(new Error("Unsupported discovery status."), { status: 400 });
    }
    return updateStoryStatus(req, status);
  }));
  app.post(`${base}/stories/:id/converted`, route(markConverted));
  app.post(`${base}/stories/:id/images/find`, route(findImages));
  app.post(`${base}/stories/:id/images/status`, route(setImageStatus));
  app.get(`${base}/images/search`, route(imageSearch));
  app.post(`${base}/images/select`, route(async (req) => recordImageSelect(req.body)));
}
