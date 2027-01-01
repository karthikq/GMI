import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { collections, db } from "./db.js";
import { draftArticleMetadata } from "./articleQuality.js";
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
  articleSimilarity,
  classifyPriority,
  extractNamedEntities,
  isSyndicatedCopy,
  priorityScore,
  topicTerms,
  trendingScore,
} from "./newsroom.js";
import {
  assertImagesEnabled,
  enrichStoriesWithoutImages,
  findStoryImages,
  imageProviders,
  recordImageSelect,
  searchImageProviders,
} from "./images.js";

const PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 20;
const LOCK_KEY = "news-discovery-fetch";
const LOCK_TTL_MS = 10 * 60 * 1000;
const MAX_SOURCES_PER_RUN = 8;
const SOURCE_FETCH_CONCURRENCY = 4;
const NEWSROOM_SETTINGS_ID = "newsroom";
const SYNC_INTERVALS = new Set([5, 10, 15, 30, 60]);
const STORY_STATUSES = new Set(["new", "saved", "dismissed", "duplicate", "converted"]);
let clusterQueue = Promise.resolve();
const DEFAULT_NEWSROOM_SETTINGS = {
  radarEnabled: true,
  trendingEnabled: true,
  clusteringEnabled: true,
  aiDraftGenerationEnabled: true,
  thresholds: { critical: 85, high: 70, medium: 40 },
  similarityThreshold: 0.62,
  priorityWeights: {
    sourceDiversity: 25,
    growth: 20,
    recency: 20,
    credibility: 20,
    editorial: 10,
    official: 5,
  },
  notifications: {
    enabled: true,
    cooldownMinutes: 60,
    sourceFailureThreshold: 3,
  },
};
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
    role: text(req.headers["x-actor-role"], 40),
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

function requireEditorial(req, _res, next) {
  if (["admin", "editor"].includes(actorFrom(req).role)) return next();
  next(Object.assign(new Error("Only admins and editors can manage newsroom stories."), { status: 403 }));
}

function requireImageSearchAccess(req, _res, next) {
  if (["admin", "editor", "journalist"].includes(actorFrom(req).role)) return next();
  next(Object.assign(new Error("Only editorial staff can search images."), { status: 403 }));
}

function requireAdmin(req, _res, next) {
  if (actorFrom(req).role === "admin") return next();
  next(Object.assign(new Error("Only admins can manage newsroom settings and sources."), { status: 403 }));
}

function requireSourceManager(req, _res, next) {
  if (["admin", "editor"].includes(actorFrom(req).role)) return next();
  next(Object.assign(new Error("Only admins and editors can manage sources."), { status: 403 }));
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
    fetchIntervalMinutes: Number.isFinite(Number(doc.fetchIntervalMinutes))
      ? Number(doc.fetchIntervalMinutes)
      : 30,
    issuer: doc.issuer ?? "",
    officialAnnouncement: Boolean(doc.officialAnnouncement),
    credibilityScore: Number.isFinite(Number(doc.credibilityScore)) ? Number(doc.credibilityScore) : 50,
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
    officialAnnouncement: Boolean(doc.officialAnnouncement),
    sourceCredibilityScore: Number(doc.sourceCredibilityScore ?? 50),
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
    clusterId: doc.clusterId ? String(doc.clusterId) : "",
    syndicatedCopy: Boolean(doc.syndicatedCopy),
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
    notModified: Boolean(doc.notModified),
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
    if (!Number.isFinite(interval) || !SYNC_INTERVALS.has(interval)) {
      throw Object.assign(new Error("Fetch interval must be 5, 10, 15, 30 or 60 minutes."), { status: 400 });
    }
    payload.fetchIntervalMinutes = Math.round(interval);
  }
  if (body.desk !== undefined || body.subsection !== undefined || !existing) {
    Object.assign(payload, await validateSectionRefs(body.desk ?? existing?.desk, body.subsection ?? existing?.subsection));
  }
  if (body.issuer !== undefined || !existing) payload.issuer = text(body.issuer, 160);
  if (body.officialAnnouncement !== undefined || !existing) {
    payload.officialAnnouncement = Boolean(body.officialAnnouncement ?? existing?.officialAnnouncement ?? false);
  }
  if (body.credibilityScore !== undefined || !existing) {
    const credibilityScore = Number(body.credibilityScore ?? existing?.credibilityScore ?? 50);
    if (!Number.isFinite(credibilityScore) || credibilityScore < 0 || credibilityScore > 100) {
      throw Object.assign(new Error("Source credibility must be between 0 and 100."), { status: 400 });
    }
    payload.credibilityScore = Math.round(credibilityScore);
  }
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
  let result;
  try {
    result = await collections.discoveryLocks.findOneAndUpdate(
      { _id: LOCK_KEY, $or: [{ expiresAt: { $lte: now } }, { expiresAt: { $exists: false } }] },
      { $set: { expiresAt: new Date(now.getTime() + LOCK_TTL_MS), owner: crypto.randomUUID(), acquiredAt: now } },
      { upsert: true, returnDocument: "after" },
    );
  } catch (error) {
    if (error?.code === 11000) {
      throw Object.assign(new Error("A discovery fetch is already running."), { status: 409 });
    }
    throw error;
  }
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

async function getNewsroomSettings() {
  const saved = await collections.newsroomSettings.findOne({ _id: NEWSROOM_SETTINGS_ID });
  return {
    ...DEFAULT_NEWSROOM_SETTINGS,
    ...saved,
    thresholds: { ...DEFAULT_NEWSROOM_SETTINGS.thresholds, ...(saved?.thresholds ?? {}) },
    priorityWeights: { ...DEFAULT_NEWSROOM_SETTINGS.priorityWeights, ...(saved?.priorityWeights ?? {}) },
    notifications: { ...DEFAULT_NEWSROOM_SETTINGS.notifications, ...(saved?.notifications ?? {}) },
  };
}

async function notifyNewsroom({ key, title, body, url, kind, recipientIds }) {
  const settings = await getNewsroomSettings();
  if (!settings.notifications.enabled) return;
  const userFilter = { role: { $in: ["admin", "editor"] } };
  if (recipientIds?.length) userFilter._id = { $in: recipientIds.map((id) => new ObjectId(id)) };
  const users = await db.collection("users")
    .find(userFilter, { projection: { role: 1 } })
    .toArray();
  if (!users.length) return;

  const now = new Date();
  const cooldown = Math.max(5, Number(settings.notifications.cooldownMinutes) || 60) * 60_000;
  const recipients = [];
  for (const user of users) {
    const preference = await collections.newsroomNotificationPrefs.findOne({ userId: user._id });
    if (preference?.enabled === false) continue;
    const lastSentAt = preference?.lastSentAt?.[kind];
    if (lastSentAt && now.getTime() - new Date(lastSentAt).getTime() < cooldown) continue;
    recipients.push(user._id);
  }
  if (!recipients.length) return;

  const notifications = db.collection("notifications");
  const inbox = db.collection("userNotifications");
  const notification = await notifications.findOneAndUpdate(
    { "meta.newsroomKey": key },
    {
      $setOnInsert: {
        type: "SYSTEM",
        priority: "HIGH",
        title: text(title, 120),
        body: text(body, 320),
        url: text(url, 1000) || "/admin/discovery",
        tag: `newsroom-${key.slice(-20)}`,
        meta: { kind: "newsroom", newsroomKey: key },
        createdAt: now,
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  if (!notification?._id) return;
  await inbox.bulkWrite(
    recipients.map((userId) => ({
      updateOne: {
        filter: { userId, notificationId: notification._id },
        update: { $setOnInsert: { userId, notificationId: notification._id, createdAt: now } },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  await collections.newsroomNotificationPrefs.bulkWrite(
    recipients.map((userId) => ({
      updateOne: {
        filter: { userId },
        update: { $set: { [`lastSentAt.${kind}`]: now } },
        upsert: true,
      },
    })),
    { ordered: false },
  );
}

async function updateCluster(clusterId, settings) {
  const cluster = await collections.storyClusters.findOne({ _id: clusterId });
  if (!cluster) return null;
  const articles = await collections.discoveredStories
    .find({ clusterId })
    .sort({ publishedAt: 1, discoveredAt: 1 })
    .limit(100)
    .toArray();
  if (!articles.length) return null;
  const sourceIds = [...new Set(articles.map((article) => article.sourceId))];
  const sources = await collections.newsSources.find({ _id: { $in: sourceIds } }).toArray();
  const sourceById = new Map(sources.map((source) => [String(source._id), source]));
  const syndicatedWrites = [];
  const reviewed = [];
  for (const article of articles) {
    const copyOf = isSyndicatedCopy(article, reviewed);
    const syndicatedCopy = Boolean(copyOf);
    const syndicatedOf = copyOf?._id ?? null;
    const changed = Boolean(article.syndicatedCopy) !== syndicatedCopy ||
      String(article.syndicatedOf ?? "") !== String(syndicatedOf ?? "");
    article.syndicatedCopy = syndicatedCopy;
    if (syndicatedOf) article.syndicatedOf = syndicatedOf;
    else delete article.syndicatedOf;
    reviewed.push(article);
    if (changed) {
      syndicatedWrites.push({
        updateOne: {
          filter: { _id: article._id },
          update: {
            $set: {
              syndicatedCopy,
              ...(syndicatedOf ? { syndicatedOf } : {}),
              updatedAt: new Date(),
            },
            ...(!syndicatedOf ? { $unset: { syndicatedOf: "" } } : {}),
          },
        },
      });
    }
  }
  if (syndicatedWrites.length) {
    await collections.discoveredStories.bulkWrite(syndicatedWrites, { ordered: false });
  }
  const scored = priorityScore({
    articles,
    sourceRecords: sources,
    editorialPriority: cluster.editorialPriority ?? 0,
    weights: settings.priorityWeights,
  });
  const dates = articles.map((article) => new Date(article.publishedAt ?? article.discoveredAt)).filter((date) => !Number.isNaN(date.getTime()));
  const firstPublishedAt = dates.length ? new Date(Math.min(...dates.map((date) => date.getTime()))) : new Date();
  const lastUpdatedAt = new Date(Math.max(...articles.map((article) => new Date(article.discoveredAt ?? 0).getTime())));
  const seenHosts = new Set();
  const sourceList = sources.flatMap((source) => {
    const sourceArticle = articles.find(
      (article) => String(article.sourceId) === String(source._id) && !article.syndicatedCopy,
    );
    if (!sourceArticle) return [];
    const host = new URL(sourceArticle.url).hostname.replace(/^www\./, "").toLowerCase();
    if (seenHosts.has(host)) return [];
    seenHosts.add(host);
    return [{
      id: String(source._id),
      name: source.name,
      official: Boolean(source.officialAnnouncement),
      url: sourceArticle.url || source.homepageUrl || "",
    }];
  });
  const patch = {
    title: cluster.title || articles[0].title,
    summary: cluster.summary || articles.find((article) => article.summary)?.summary || "",
    articleIds: articles.map((article) => article._id),
    headlines: articles.slice(-12).map((article) => ({
      title: article.title,
      summary: article.summary ?? "",
      url: article.url,
      publishedAt: article.publishedAt ?? article.discoveredAt,
      discoveredAt: article.discoveredAt,
    })),
    sourceCount: scored.independentSourceCount,
    sourceIds,
    sources: sourceList,
    firstPublishedAt,
    lastUpdatedAt,
    desk: cluster.desk || articles[0].desk || "",
    subsection: cluster.subsection || articles[0].subsection || "",
    topicTerms: topicTerms(articles).slice(0, 20),
    entities: [...new Set(articles.flatMap((article) => extractNamedEntities(article.title)))].slice(0, 20),
    priorityScore: scored.score,
    priorityLevel: classifyPriority(scored.score, settings.thresholds),
    scoreComponents: scored.components,
    editorialStatus: cluster.editorialStatus || "monitoring",
    updatedAt: new Date(),
  };
  await collections.storyClusters.updateOne({ _id: clusterId }, { $set: patch });
  return { ...cluster, ...patch, sourceById };
}

async function findClusterForArticle(article, settings) {
  if (!settings.clusteringEnabled) return null;
  const since = new Date(Date.now() - 36 * 60 * 60_000);
  const candidates = await collections.storyClusters
    .find({ lastUpdatedAt: { $gte: since } })
    .sort({ lastUpdatedAt: -1 })
    .limit(100)
    .toArray();
  let best = null;
  let bestScore = 0;
  for (const cluster of candidates) {
    const similarity = Math.max(
      articleSimilarity(article, cluster),
      ...(cluster.headlines ?? []).map((headline) => articleSimilarity(article, headline)),
    );
    if (similarity >= Number(settings.similarityThreshold) && similarity > bestScore) {
      best = cluster;
      bestScore = similarity;
    }
  }
  return best;
}

async function attachToClusterUnlocked(article, settings, { notify = true } = {}) {
  const matching = await findClusterForArticle(article, settings);
  const clusterId = matching?._id ?? new ObjectId();
  if (matching) {
    await collections.storyClusters.updateOne(
      { _id: clusterId },
      {
        $addToSet: { articleIds: article._id },
        $set: { lastUpdatedAt: new Date(), updatedAt: new Date() },
      },
    );
    await collections.discoveredStories.updateOne({ _id: article._id }, { $set: { clusterId } });
  } else {
    await collections.storyClusters.insertOne({
      _id: clusterId,
      title: article.title,
      summary: article.summary ?? "",
      url: article.url,
      articleIds: [article._id],
      sourceIds: [article.sourceId],
      sourceCount: 1,
      firstPublishedAt: article.publishedAt ?? article.discoveredAt,
      lastUpdatedAt: article.discoveredAt,
      desk: article.desk ?? "",
      subsection: article.subsection ?? "",
      topicTerms: topicTerms([article]),
      entities: extractNamedEntities(article.title),
      editorialStatus: "monitoring",
      editorialPriority: 0,
      verificationStatus: "unverified",
      officialAnnouncements: [],
      confirmedFacts: [],
      unverifiedClaims: [],
      notes: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await collections.discoveredStories.updateOne({ _id: article._id }, { $set: { clusterId } });
  }
  const cluster = await updateCluster(clusterId, settings);
  if (notify && article.officialAnnouncement) {
    await notifyNewsroom({
      key: `official:${article._id}`,
      kind: "official",
      title: "Official announcement imported",
      body: `${article.sourceName}: ${article.title}`,
      url: `/admin/discovery?tab=radar&clusterId=${clusterId}`,
    });
  }
  if (notify && cluster?.editorialStatus !== "dismissed" &&
      cluster?.priorityScore >= Number(settings.thresholds.high ?? 70)) {
    await notifyNewsroom({
      key: `radar:${clusterId}:${Math.floor(Date.now() / (Math.max(5, settings.notifications.cooldownMinutes) * 60_000))}`,
      kind: "highPriority",
      title: "High-priority developing story",
      body: cluster.title,
      url: `/admin/discovery?tab=radar&clusterId=${clusterId}`,
    });
  }
  if (notify && cluster?.editorialStatus !== "dismissed" &&
      cluster?.assignedTo?.id && cluster.articleIds.length >= 3) {
    await notifyNewsroom({
      key: `assigned:${clusterId}:${cluster.articleIds.length}`,
      kind: "assignedUpdate",
      title: "Assigned story update",
      body: `${cluster.title} has new coverage.`,
      url: `/admin/discovery?tab=radar&clusterId=${clusterId}`,
      recipientIds: [cluster.assignedTo.id],
    });
  }
  return cluster;
}

async function attachToCluster(article, settings, options) {
  // Concurrent feed workers must not create parallel clusters for the same event.
  const previous = clusterQueue;
  let release;
  clusterQueue = new Promise((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await attachToClusterUnlocked(article, settings, options);
  } finally {
    release();
  }
}

async function backfillUnclusteredStories(limit = 50) {
  const settings = await getNewsroomSettings();
  const unclustered = await collections.discoveredStories
    .find({ clusterId: { $exists: false } })
    .sort({ publishedAt: 1, discoveredAt: 1 })
    .limit(limit)
    .toArray();
  for (const article of unclustered) {
    await attachToCluster(article, settings, { notify: false });
  }
  return unclustered.length;
}

async function storeItems(source, items) {
  const now = new Date();
  const candidates = [];
  const seenUrls = new Set();
  const seenExternalIds = new Set();
  for (const item of items) {
    const normalizedUrl = item.url;
    const urlHash = sha256(normalizedUrl);
    const externalHash = sha256(item.externalId ? `external:${item.externalId}` : `url:${urlHash}`);
    const dedupeKey = `${source._id}:${externalHash}`;
    if (seenUrls.has(urlHash) || seenExternalIds.has(dedupeKey)) continue;
    seenUrls.add(urlHash);
    seenExternalIds.add(dedupeKey);
    const doc = {
      _id: new ObjectId(),
      title: item.title,
      summary: item.summary,
      sourceId: source._id,
      sourceName: source.name,
      sourceUrl: source.homepageUrl ?? "",
      url: item.url,
      normalizedUrl,
      urlHash,
      externalId: item.externalId,
      externalHash,
      titleKey: titleKey(item.title),
      publishedAt: item.publishedAt ?? now,
      discoveredAt: now,
      desk: source.desk ?? "",
      subsection: source.subsection ?? "",
      categories: item.categories ?? [],
      officialAnnouncement: Boolean(source.officialAnnouncement),
      sourceCredibilityScore: Number(source.credibilityScore ?? 50),
      status: "new",
      articleStatus: draftArticleMetadata().status,
      noindex: true,
      isHumanReviewed: false,
      createdAt: now,
      updatedAt: now,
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
    };
    candidates.push(doc);
  }
  if (!candidates.length) return { inserted: 0, duplicates: items.length };
  const existing = await collections.discoveredStories.find({
    $or: [
      { urlHash: { $in: candidates.map((doc) => doc.urlHash) } },
      { sourceId: source._id, externalHash: { $in: candidates.map((doc) => doc.externalHash) } },
    ],
  }, { projection: { urlHash: 1, externalHash: 1 } }).toArray();
  const existingUrls = new Set(existing.map((doc) => doc.urlHash));
  const existingExternal = new Set(existing.map((doc) => doc.externalHash));
  const fresh = candidates.filter((doc) => !existingUrls.has(doc.urlHash) && !existingExternal.has(doc.externalHash));
  if (!fresh.length) return { inserted: 0, duplicates: items.length };

  let result;
  try {
    result = await collections.discoveredStories.bulkWrite(
      fresh.map((doc) => ({
        updateOne: {
          filter: { urlHash: doc.urlHash },
          update: { $setOnInsert: doc },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  } catch (error) {
    if (error?.code !== 11000 && !error?.writeErrors?.every((entry) => entry.code === 11000)) throw error;
    result = error.result;
  }
  const insertedIds = Object.values(result?.upsertedIds ?? {});
  const insertedStories = insertedIds.length
    ? await collections.discoveredStories.find({ _id: { $in: insertedIds } }).toArray()
    : [];
  const settings = await getNewsroomSettings();
  for (const article of insertedStories) await attachToCluster(article, settings);
  return {
    inserted: insertedStories.length,
    duplicates: items.length - insertedStories.length,
  };
}

async function fetchSource(source, trigger) {
  const startedAt = new Date();
  try {
    const response = await fetchFeedXml(source.feedUrl, {
      timeoutMs: 8_000,
      retries: 1,
      etag: source.etag,
      lastModified: source.lastModified,
      withMetadata: true,
    });
    const parsed = response.notModified ? { items: [] } : parseFeed(response.xml);
    const counts = response.notModified
      ? { inserted: 0, duplicates: 0 }
      : await storeItems(source, parsed.items);
    const finishedAt = new Date();
    await Promise.all([
      collections.newsSources.updateOne(
        { _id: source._id },
        {
          $set: {
            lastFetchAt: finishedAt,
            lastSuccessAt: finishedAt,
            lastError: "",
            consecutiveFailures: 0,
            ...(response.etag ? { etag: response.etag } : {}),
            ...(response.lastModified ? { lastModified: response.lastModified } : {}),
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
        notModified: response.notModified,
      }),
    ]);
    return {
      source: source.name,
      ok: true,
      notModified: response.notModified,
      itemCount: parsed.items.length,
      ...counts,
    };
  } catch (error) {
    const finishedAt = new Date();
    const message = text(error?.message ?? "Feed fetch failed.", 500);
    const settings = await getNewsroomSettings();
    const writes = [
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
    ];
    await Promise.all(writes);
    const latest = await collections.newsSources.findOne({ _id: source._id });
    if (latest?.consecutiveFailures >= Number(settings.notifications.sourceFailureThreshold ?? 3)) {
      await notifyNewsroom({
        key: `source-failure:${source._id}:${Math.floor(Date.now() / (Math.max(5, settings.notifications.cooldownMinutes) * 60_000))}`,
        kind: "sourceFailure",
        title: "News source repeatedly failing",
        body: `${source.name}: ${message}`,
        url: "/admin/sources",
      });
    }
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
    const selected = due.slice(0, MAX_SOURCES_PER_RUN);
    const results = new Array(selected.length);
    let cursor = 0;
    await Promise.all(
      Array.from({ length: Math.min(SOURCE_FETCH_CONCURRENCY, selected.length) }, async () => {
        while (cursor < selected.length) {
          const index = cursor++;
          await extendLock(owner);
          results[index] = await fetchSource(selected[index], trigger);
        }
      }),
    );
    await extendLock(owner);
    const clustered = await backfillUnclusteredStories();
    // Bounded enrichment: scrape the source page for stories that have no
    // image yet. Errors inside the pass never fail the fetch run.
    await extendLock(owner);
    let images = { checked: 0, found: 0 };
    let imageError = "";
    if (trigger === "manual" || results.some((result) => (result.inserted ?? 0) > 0)) {
      try {
        images = await enrichStoriesWithoutImages(1);
      } catch (error) {
        imageError = text(error?.message ?? "Story image enrichment failed.", 300);
        console.error("[discovery] image enrichment failed:", imageError);
      }
    }
    return {
      checkedSources: sources.length,
      fetchedSources: results.length,
      dueSources: due.length,
      deferredSources: Math.max(0, due.length - selected.length),
      inserted: results.reduce((sum, result) => sum + (result.inserted ?? 0), 0),
      duplicates: results.reduce((sum, result) => sum + (result.duplicates ?? 0), 0),
      clustered,
      images,
      ...(imageError ? { imageError } : {}),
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

function clusterView(cluster) {
  return {
    id: String(cluster._id),
    title: cluster.title ?? "",
    summary: cluster.summary ?? "",
    articleCount: cluster.articleIds?.length ?? 0,
    sourceCount: cluster.sourceCount ?? 0,
    sources: cluster.sources ?? [],
    firstPublishedAt: cluster.firstPublishedAt ?? null,
    lastUpdatedAt: cluster.lastUpdatedAt ?? null,
    desk: cluster.desk ?? "",
    subsection: cluster.subsection ?? "",
    priorityScore: cluster.priorityScore ?? 0,
    priorityLevel: cluster.priorityLevel ?? "low",
    scoreComponents: cluster.scoreComponents ?? {},
    verificationStatus: cluster.verificationStatus ?? "unverified",
    editorialStatus: cluster.editorialStatus ?? "monitoring",
    editorialPriority: cluster.editorialPriority ?? 0,
    breakingConfirmed: Boolean(cluster.breakingConfirmed),
    assignedTo: cluster.assignedTo ?? null,
    topicTerms: cluster.topicTerms ?? [],
    entities: cluster.entities ?? [],
    articleIds: (cluster.articleIds ?? []).map(String),
  };
}

function clusterQuery(query) {
  const filter = {};
  const desk = slug(query.desk);
  const subsection = slug(query.subsection);
  const q = text(query.q, 120);
  const priority = text(query.priority, 20).toLowerCase();
  if (desk) filter.desk = desk;
  if (subsection) filter.subsection = subsection;
  if (query.sourceId) filter.sourceIds = oid(query.sourceId);
  const range = {};
  if (dateOnly(query.from)) range.$gte = new Date(`${query.from}T00:00:00.000Z`);
  if (dateOnly(query.to)) {
    range.$lt = new Date(new Date(`${query.to}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000);
  }
  if (Object.keys(range).length) filter.firstPublishedAt = range;
  if (["critical", "high", "medium", "low"].includes(priority)) filter.priorityLevel = priority;
  if (q) {
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { title: { $regex: safe, $options: "i" } },
      { summary: { $regex: safe, $options: "i" } },
      { topicTerms: { $regex: safe, $options: "i" } },
    ];
  }
  return filter;
}

async function radar(req) {
  const settings = await getNewsroomSettings();
  if (!settings.radarEnabled) return { enabled: false, clusters: [], pagination: { page: 1, perPage: PAGE_SIZE, total: 0, totalPages: 1 } };
  const filter = {
    ...clusterQuery(req.query),
    lastUpdatedAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60_000) },
    editorialStatus: { $ne: "dismissed" },
  };
  const page = Math.max(1, Number.parseInt(text(req.query.page), 10) || 1);
  const [total, clusters] = await Promise.all([
    collections.storyClusters.countDocuments(filter),
    collections.storyClusters
      .find(filter)
      .sort({ priorityScore: -1, lastUpdatedAt: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .toArray(),
  ]);
  return {
    enabled: true,
    clusters: clusters.map(clusterView),
    pagination: { page, perPage: PAGE_SIZE, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) },
  };
}

async function trending(req) {
  const settings = await getNewsroomSettings();
  if (!settings.trendingEnabled) return { enabled: false, period: "24h", topics: [] };
  const requestedPeriod = text(req.query.period, 10);
  const period = ["1h", "6h", "24h", "7d"].includes(requestedPeriod) ? requestedPeriod : "24h";
  const periodMs = ({ "1h": 60, "6h": 360, "24h": 1440, "7d": 10080 }[period] ?? 1440) * 60_000;
  const now = new Date();
  const cutoff = new Date(now.getTime() - periodMs);
  const previousCutoff = new Date(now.getTime() - periodMs * 2);
  const desk = slug(req.query.desk);
  const filter = { lastUpdatedAt: { $gte: previousCutoff } };
  if (desk) filter.desk = desk;
  const clusters = await collections.storyClusters
    .find(filter)
    .sort({ lastUpdatedAt: -1 })
    .limit(2000)
    .toArray();
  const byTerm = new Map();
  for (const cluster of clusters) {
    const recent = new Date(cluster.lastUpdatedAt) >= cutoff;
    for (const term of cluster.topicTerms ?? []) {
      const current = byTerm.get(term) ?? {
        term,
        recentStories: 0,
        previousStories: 0,
        sources: new Set(),
        desks: new Set(),
        newestAt: new Date(0),
        clusterIds: [],
      };
      if (recent) {
        current.recentStories += 1;
        current.clusterIds.push(String(cluster._id));
      } else {
        current.previousStories += 1;
      }
      for (const source of cluster.sources ?? []) current.sources.add(source.id);
      if (cluster.desk) current.desks.add(cluster.desk);
      if (new Date(cluster.lastUpdatedAt) > current.newestAt) current.newestAt = new Date(cluster.lastUpdatedAt);
      byTerm.set(term, current);
    }
  }
  const topics = [...byTerm.values()]
    .filter((topic) => topic.recentStories)
    .map((topic) => ({
      term: topic.term,
      recentStories: topic.recentStories,
      previousStories: topic.previousStories,
      sourceCount: topic.sources.size,
      desks: [...topic.desks],
      newestAt: topic.newestAt,
      clusterIds: topic.clusterIds.slice(0, 20),
      score: trendingScore({
        recentStories: topic.recentStories,
        previousStories: topic.previousStories,
        sourceCount: topic.sources.size,
        newestAt: topic.newestAt,
        now,
      }),
    }))
    .sort((a, b) => b.score - a.score || b.recentStories - a.recentStories)
    .slice(0, PAGE_SIZE);
  return { enabled: true, period, topics };
}

async function getCluster(req) {
  const id = oid(req.params.id);
  const cluster = await collections.storyClusters.findOne({ _id: id });
  if (!cluster) throw Object.assign(new Error("Story cluster not found."), { status: 404 });
  const articles = await collections.discoveredStories
    .find({ clusterId: id })
    .sort({ publishedAt: 1, discoveredAt: 1 })
    .limit(100)
    .toArray();
  const published = await collections.articles
    .find(
      { status: "published", title: { $regex: cluster.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
      { projection: { _id: 1, title: 1, slug: 1, publishedAt: 1 } },
    )
    .sort({ publishedAt: -1 })
    .limit(5)
    .toArray();
  return {
    cluster: clusterView(cluster),
    articles: articles.map(storyView),
    officialAnnouncements: articles
      .filter((article) => article.officialAnnouncement)
      .map(storyView),
    confirmedFacts: cluster.confirmedFacts ?? [],
    unverifiedClaims: cluster.unverifiedClaims ?? [],
    notes: cluster.notes ?? [],
    publishedArticles: published.map((article) => ({
      id: String(article._id),
      title: article.title,
      slug: article.slug,
      publishedAt: article.publishedAt ?? null,
    })),
  };
}

async function newsroomSettings() {
  const settings = await getNewsroomSettings();
  delete settings._id;
  return { settings };
}

async function saveNewsroomSettings(req) {
  if (actorFrom(req).role !== "admin") {
    throw Object.assign(new Error("Only admins can change newsroom settings."), { status: 403 });
  }
  const body = req.body ?? {};
  const thresholds = body.thresholds ?? {};
  const nextThresholds = {
    critical: Number(thresholds.critical),
    high: Number(thresholds.high),
    medium: Number(thresholds.medium),
  };
  if (
    !Object.values(nextThresholds).every((value) => Number.isInteger(value) && value >= 0 && value <= 100) ||
    nextThresholds.critical <= nextThresholds.high ||
    nextThresholds.high <= nextThresholds.medium
  ) {
    throw Object.assign(new Error("Priority thresholds must be ordered from 0 to 100: medium < high < critical."), { status: 400 });
  }
  const similarityThreshold = Number(body.similarityThreshold);
  if (!Number.isFinite(similarityThreshold) || similarityThreshold < 0.45 || similarityThreshold > 0.95) {
    throw Object.assign(new Error("Similarity threshold must be between 0.45 and 0.95."), { status: 400 });
  }
  const weightsInput = body.priorityWeights ?? {};
  const priorityWeights = {};
  for (const key of Object.keys(DEFAULT_NEWSROOM_SETTINGS.priorityWeights)) {
    const value = Number(weightsInput[key]);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw Object.assign(new Error(`Priority weight ${key} must be between 0 and 100.`), { status: 400 });
    }
    priorityWeights[key] = value;
  }
  const notifications = {
    enabled: body.notifications?.enabled !== false,
    cooldownMinutes: Number(body.notifications?.cooldownMinutes),
    sourceFailureThreshold: Number(body.notifications?.sourceFailureThreshold),
  };
  if (!Number.isInteger(notifications.cooldownMinutes) || notifications.cooldownMinutes < 5 || notifications.cooldownMinutes > 1440) {
    throw Object.assign(new Error("Notification cooldown must be between 5 and 1,440 minutes."), { status: 400 });
  }
  if (!Number.isInteger(notifications.sourceFailureThreshold) || notifications.sourceFailureThreshold < 2 || notifications.sourceFailureThreshold > 20) {
    throw Object.assign(new Error("Source failure threshold must be between 2 and 20."), { status: 400 });
  }
  const patch = {
    radarEnabled: body.radarEnabled !== false,
    trendingEnabled: body.trendingEnabled !== false,
    clusteringEnabled: body.clusteringEnabled !== false,
    aiDraftGenerationEnabled: body.aiDraftGenerationEnabled !== false,
    thresholds: nextThresholds,
    similarityThreshold,
    priorityWeights,
    notifications,
    updatedAt: new Date(),
    updatedBy: actorFrom(req),
  };
  await collections.newsroomSettings.updateOne(
    { _id: NEWSROOM_SETTINGS_ID },
    { $set: patch },
    { upsert: true },
  );
  const activeClusters = await collections.storyClusters
    .find({ lastUpdatedAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60_000) } })
    .limit(1000)
    .toArray();
  for (const cluster of activeClusters) await updateCluster(cluster._id, patch);
  return { settings: { ...DEFAULT_NEWSROOM_SETTINGS, ...patch } };
}

async function updateClusterAssignment(req) {
  const clusterId = oid(req.params.id);
  const userId = text(req.body?.userId, 80);
  let assignedTo = null;
  if (userId) {
    if (!ObjectId.isValid(userId)) throw Object.assign(new Error("Choose a valid journalist."), { status: 400 });
    const user = await db.collection("users").findOne(
      { _id: new ObjectId(userId), role: { $in: ["admin", "editor"] } },
      { projection: { name: 1, email: 1, role: 1 } },
    );
    if (!user) throw Object.assign(new Error("Choose an active editor or administrator."), { status: 400 });
    assignedTo = { id: String(user._id), name: text(user.name || user.email, 120) };
  }
  const result = await collections.storyClusters.findOneAndUpdate(
    { _id: clusterId },
    { $set: { assignedTo, assignedBy: actorFrom(req), assignedAt: new Date(), updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!result) throw Object.assign(new Error("Story cluster not found."), { status: 404 });
  return { cluster: clusterView(result) };
}

async function confirmBreaking(req) {
  const clusterId = oid(req.params.id);
  const confirmed = req.body?.confirmed === true;
  const actor = actorFrom(req);
  const result = await collections.storyClusters.findOneAndUpdate(
    { _id: clusterId },
    {
      $set: {
        breakingConfirmed: confirmed,
        breakingConfirmedBy: confirmed ? actor : null,
        breakingConfirmedAt: confirmed ? new Date() : null,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  if (!result) throw Object.assign(new Error("Story cluster not found."), { status: 404 });
  return { cluster: clusterView(result) };
}

async function dismissCluster(req) {
  const clusterId = oid(req.params.id);
  const actor = actorFrom(req);
  const cluster = await collections.storyClusters.findOneAndUpdate(
    { _id: clusterId },
    { $set: { editorialStatus: "dismissed", dismissedBy: actor, dismissedAt: new Date(), updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!cluster) throw Object.assign(new Error("Story cluster not found."), { status: 404 });
  await collections.discoveredStories.updateMany(
    { clusterId },
    { $set: { status: "dismissed", dismissedBy: actor, updatedAt: new Date() } },
  );
  return { cluster: clusterView(cluster) };
}

async function updateClusterEditorial(req) {
  const clusterId = oid(req.params.id);
  const status = text(req.body?.verificationStatus, 30);
  if (!["unverified", "partially-verified", "verified"].includes(status)) {
    throw Object.assign(new Error("Choose a valid verification status."), { status: 400 });
  }
  const facts = Array.isArray(req.body?.confirmedFacts) ? req.body.confirmedFacts.map((value) => text(value, 500)).filter(Boolean).slice(0, 30) : [];
  const claims = Array.isArray(req.body?.unverifiedClaims) ? req.body.unverifiedClaims.map((value) => text(value, 500)).filter(Boolean).slice(0, 30) : [];
  const editorialPriority = Number(req.body?.editorialPriority ?? 0);
  if (!Number.isInteger(editorialPriority) || editorialPriority < 0 || editorialPriority > 5) {
    throw Object.assign(new Error("Editorial priority must be between 0 and 5."), { status: 400 });
  }
  const result = await collections.storyClusters.findOneAndUpdate(
    { _id: clusterId },
    {
      $set: {
        verificationStatus: status,
        confirmedFacts: facts,
        unverifiedClaims: claims,
        editorialPriority,
        editorialUpdatedBy: actorFrom(req),
        editorialUpdatedAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  if (!result) throw Object.assign(new Error("Story cluster not found."), { status: 404 });
  const settings = await getNewsroomSettings();
  const updated = await updateCluster(clusterId, settings);
  return { cluster: clusterView(updated ?? result) };
}

async function addClusterNote(req) {
  const clusterId = oid(req.params.id);
  const note = text(req.body?.note, 2000);
  if (!note) throw Object.assign(new Error("Editorial note is required."), { status: 400 });
  const entry = { id: crypto.randomUUID(), note, by: actorFrom(req), at: new Date() };
  const result = await collections.storyClusters.findOneAndUpdate(
    { _id: clusterId },
    { $push: { notes: { $each: [entry], $slice: -100 } }, $set: { updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!result) throw Object.assign(new Error("Story cluster not found."), { status: 404 });
  return { notes: result.notes ?? [] };
}

async function mergeClusters(req) {
  const ids = [...new Set((Array.isArray(req.body?.clusterIds) ? req.body.clusterIds : []).map((value) => text(value, 40)))];
  if (ids.length < 2 || ids.length > 20 || ids.some((id) => !ObjectId.isValid(id))) {
    throw Object.assign(new Error("Select between 2 and 20 valid story clusters."), { status: 400 });
  }
  const clusterIds = ids.map((id) => new ObjectId(id));
  const clusters = await collections.storyClusters.find({ _id: { $in: clusterIds } }).toArray();
  if (clusters.length !== clusterIds.length) throw Object.assign(new Error("One or more story clusters no longer exist."), { status: 404 });
  const primary = clusters.sort((a, b) => new Date(a.firstPublishedAt) - new Date(b.firstPublishedAt))[0];
  const otherIds = clusterIds.filter((id) => !id.equals(primary._id));
  await collections.discoveredStories.updateMany({ clusterId: { $in: otherIds } }, { $set: { clusterId: primary._id } });
  await collections.storyClusters.deleteMany({ _id: { $in: otherIds } });
  const settings = await getNewsroomSettings();
  return { cluster: clusterView(await updateCluster(primary._id, settings)) };
}

async function splitCluster(req) {
  const clusterId = oid(req.params.id);
  const cluster = await collections.storyClusters.findOne({ _id: clusterId });
  if (!cluster) throw Object.assign(new Error("Story cluster not found."), { status: 404 });
  const selectedIds = [...new Set((Array.isArray(req.body?.articleIds) ? req.body.articleIds : []).map((value) => text(value, 40)))];
  if (!selectedIds.length || selectedIds.some((id) => !ObjectId.isValid(id))) {
    throw Object.assign(new Error("Select at least one source article to split out."), { status: 400 });
  }
  const articleIds = selectedIds.map((id) => new ObjectId(id));
  const selected = await collections.discoveredStories.find({ _id: { $in: articleIds }, clusterId }).toArray();
  if (!selected.length || selected.length >= (cluster.articleIds?.length ?? 0)) {
    throw Object.assign(new Error("The split must leave at least one article in each cluster."), { status: 400 });
  }
  const newId = new ObjectId();
  await collections.storyClusters.insertOne({
    ...cluster,
    _id: newId,
    title: selected[0].title,
    summary: selected[0].summary ?? "",
    articleIds: selected.map((article) => article._id),
    sourceIds: [...new Set(selected.map((article) => article.sourceId))],
    createdAt: new Date(),
    updatedAt: new Date(),
    editorialStatus: "monitoring",
    editorialPriority: 0,
    verificationStatus: "unverified",
    breakingConfirmed: false,
    breakingConfirmedBy: null,
    breakingConfirmedAt: null,
    assignedTo: null,
    confirmedFacts: [],
    unverifiedClaims: [],
    notes: [],
  });
  await collections.discoveredStories.updateMany({ _id: { $in: selected.map((article) => article._id) } }, { $set: { clusterId: newId } });
  const settings = await getNewsroomSettings();
  const [original, split] = await Promise.all([
    updateCluster(clusterId, settings),
    updateCluster(newId, settings),
  ]);
  return { clusters: [clusterView(original), clusterView(split)] };
}

async function eligibleJournalists() {
  const users = await db.collection("users")
    .find({ role: { $in: ["admin", "editor"] } }, { projection: { name: 1, email: 1, role: 1 } })
    .sort({ name: 1 })
    .toArray();
  return { journalists: users.map((user) => ({ id: String(user._id), name: text(user.name || user.email, 120), role: user.role })) };
}

async function notificationPreference(req) {
  const actor = actorFrom(req);
  if (!ObjectId.isValid(actor.id)) throw Object.assign(new Error("Your account is not available for newsroom preferences."), { status: 400 });
  if (req.method === "GET") {
    const preference = await collections.newsroomNotificationPrefs.findOne({ userId: new ObjectId(actor.id) });
    return { enabled: preference?.enabled !== false };
  }
  const enabled = req.body?.enabled !== false;
  await collections.newsroomNotificationPrefs.updateOne(
    { userId: new ObjectId(actor.id) },
    { $set: { enabled, updatedAt: new Date() }, $setOnInsert: { userId: new ObjectId(actor.id) } },
    { upsert: true },
  );
  return { enabled };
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
  app.get(`${base}/dashboard`, requireEditorial, route(dashboard));
  app.get(`${base}/radar`, requireEditorial, route(radar));
  app.get(`${base}/trending`, requireEditorial, route(trending));
  app.get(`${base}/clusters/:id`, requireEditorial, route(getCluster));
  app.get(`${base}/journalists`, requireEditorial, route(eligibleJournalists));
  app.get(`${base}/settings`, requireAdmin, route(newsroomSettings));
  app.patch(`${base}/settings`, requireAdmin, route(saveNewsroomSettings));
  app.get(`${base}/notification-preferences`, requireEditorial, route(notificationPreference));
  app.put(`${base}/notification-preferences`, requireEditorial, route(notificationPreference));
  app.get(`${base}/sources`, requireSourceManager, route(async () => listSources()));
  app.post(`${base}/sources`, requireSourceManager, route(createSource));
  app.patch(`${base}/sources/:id`, requireSourceManager, route(updateSource));
  app.post(`${base}/sources/:id/test`, requireSourceManager, route(testSource));
  app.get(`${base}/sources/:id/logs`, requireSourceManager, route(sourceLogs));
  app.post(`${base}/fetch`, route(async (req) =>
    runDiscoveryFetch({
      trigger: text(req.body?.trigger, 40) || "manual",
      force: req.body?.force !== false,
      sourceId: req.body?.sourceId ? text(req.body.sourceId, 80) : null,
    }),
  ));
  app.get(`${base}/stories/:id`, requireEditorial, route(getStory));
  app.post(`${base}/stories/:id/status`, requireEditorial, route(async (req) => {
    const status = text(req.body?.status, 30);
    if (!["saved", "dismissed", "duplicate", "new"].includes(status)) {
      throw Object.assign(new Error("Unsupported discovery status."), { status: 400 });
    }
    return updateStoryStatus(req, status);
  }));
  app.post(`${base}/stories/:id/converted`, requireEditorial, route(markConverted));
  app.post(`${base}/stories/:id/images/find`, requireEditorial, route(findImages));
  app.post(`${base}/stories/:id/images/status`, requireEditorial, route(setImageStatus));
  app.get(`${base}/images/search`, requireImageSearchAccess, route(imageSearch));
  app.post(`${base}/images/select`, requireImageSearchAccess, route(async (req) => recordImageSelect(req.body)));
  app.post(`${base}/clusters/merge`, requireEditorial, route(mergeClusters));
  app.post(`${base}/clusters/:id/split`, requireEditorial, route(splitCluster));
  app.post(`${base}/clusters/:id/assign`, requireEditorial, route(updateClusterAssignment));
  app.post(`${base}/clusters/:id/breaking`, requireEditorial, route(confirmBreaking));
  app.post(`${base}/clusters/:id/dismiss`, requireEditorial, route(dismissCluster));
  app.post(`${base}/clusters/:id/editorial`, requireEditorial, route(updateClusterEditorial));
  app.post(`${base}/clusters/:id/notes`, requireEditorial, route(addClusterNote));
}
