// The shared client/pool lives in ./mongo.js — re-exported here so existing
// imports keep working.
import { client, connectMongo, db } from "./mongo.js";
export { client, db };

export const collections = {
  sections: db.collection("sections"),
  articles: db.collection("articles"),
  articleComments: db.collection("article_comments"),
  articleCommentVotes: db.collection("article_comment_votes"),
  articleCommentReports: db.collection("article_comment_reports"),
  commentSettings: db.collection("commentSettings"),
  markets: db.collection("markets"),
  subscribers: db.collection("subscribers"),
  pushSubscriptions: db.collection("pushSubscriptions"),
  pushEvents: db.collection("pushEvents"),
  notificationDeliveryLogs: db.collection("notificationDeliveryLogs"),
  notificationJobs: db.collection("notificationJobs"),
  approvalEvents: db.collection("approvalEvents"),
  // Editorial taxonomy additions: series records and admin-managed locations.
  series: db.collection("series"),
  locations: db.collection("locations"),
  auditLog: db.collection("auditLog"),
  // News discovery: configured feeds, safely extracted story metadata,
  // fetch audit rows and the durable scheduler lock.
  newsSources: db.collection("newsSources"),
  discoveredStories: db.collection("discoveredStories"),
  storyClusters: db.collection("storyClusters"),
  newsroomSettings: db.collection("newsroomSettings"),
  newsroomNotificationPrefs: db.collection("newsroomNotificationPrefs"),
  newsFetchLogs: db.collection("newsFetchLogs"),
  discoveryLocks: db.collection("discoveryLocks"),
  // Phase 2 AI drafting: one durable generation record per request, a
  // singleton settings document, daily quota counters and per-story locks.
  aiArticleGenerations: db.collection("aiArticleGenerations"),
  aiSettings: db.collection("aiSettings"),
  aiUsage: db.collection("aiUsage"),
  aiModelHealth: db.collection("aiModelHealth"),
  aiGenerationLocks: db.collection("aiGenerationLocks"),
  // Feature-image discovery: short-lived cache of provider search results.
  imageSearchCache: db.collection("imageSearchCache"),
};

// Init runs once per process: concurrent callers share the same in-flight
// promise, and a failure clears it so the next call retries.
let ready = null;
export function connect() {
  ready ??= initialise().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

async function initialise() {
  await connectMongo();
  const {
    sections,
    articles,
    subscribers,
    pushSubscriptions,
    pushEvents,
    newsSources,
    discoveredStories,
    storyClusters,
    newsroomNotificationPrefs,
    newsFetchLogs,
    discoveryLocks,
    aiArticleGenerations,
    aiSettings,
    aiUsage,
    aiModelHealth,
    aiGenerationLocks,
  } = collections;
  // The original global unique slug index predates subsections — two
  // different sections may now own a child with the same slug, so
  // uniqueness is enforced per parent instead.
  await sections.dropIndex("slug_1").catch(() => {});
  await Promise.all([
    sections.createIndex({ parent: 1, slug: 1 }, { unique: true }),
    sections.createIndex({ parent: 1, order: 1 }),
    sections.createIndex({ parentSub: 1 }, { sparse: true }),
    articles.createIndex({ slug: 1 }, { unique: true }),
    articles.createIndex({ section: 1, publishedAt: -1 }),
    articles.createIndex({ sectionId: 1, publishedAt: -1 }),
    articles.createIndex({ subsectionId: 1, publishedAt: -1 }),
    // Classification + discovery feeds: related sections/subsections,
    // geography, article types, topics, series and publish ordering.
    articles.createIndex({ relatedSectionIds: 1, publishedAt: -1 }),
    articles.createIndex({ relatedSubsectionIds: 1, publishedAt: -1 }),
    articles.createIndex({ "locations.countryId": 1, publishedAt: -1 }),
    articles.createIndex({ "locations.stateId": 1, publishedAt: -1 }),
    articles.createIndex({ "locations.id": 1, publishedAt: -1 }),
    articles.createIndex({ articleType: 1, publishedAt: -1 }),
    articles.createIndex({ topics: 1, publishedAt: -1 }),
    articles.createIndex({ seriesId: 1, publishedAt: -1 }),
    articles.createIndex({ publishedAt: -1 }),
    articles.createIndex({ reads: -1 }),
    collections.articleComments.createIndex({ articleId: 1, status: 1, isPinned: -1, createdAt: -1 }),
    collections.articleComments.createIndex({ articleId: 1, parentId: 1, status: 1, createdAt: -1 }),
    collections.articleComments.createIndex({ rootId: 1, status: 1, createdAt: -1 }),
    collections.articleComments.createIndex({ userId: 1, createdAt: -1 }),
    collections.articleComments.createIndex({ status: 1, reportCount: -1, createdAt: -1 }),
    collections.articleCommentVotes.createIndex({ commentId: 1, userId: 1 }, { unique: true }),
    collections.articleCommentReports.createIndex({ commentId: 1, reportedBy: 1 }, { unique: true }),
    collections.articleCommentReports.createIndex({ status: 1, createdAt: -1 }),
    subscribers.createIndex({ email: 1 }, { unique: true }),
    // One browser subscription per endpoint — upserts and duplicate
    // subscribes stay idempotent. Credentials are never listed publicly.
    pushSubscriptions.createIndex({ endpoint: 1 }, { unique: true }),
    pushSubscriptions.createIndex({ anonId: 1 }),
    pushSubscriptions.createIndex({ userId: 1, status: 1 }),
    pushSubscriptions.createIndex({ status: 1, lastSeenAt: -1 }),
    pushEvents.createIndex({ notificationId: 1, event: 1 }),
    pushEvents.createIndex({ at: -1 }),
    collections.notificationJobs.createIndex({ idempotencyKey: 1 }, { unique: true }),
    collections.notificationJobs.createIndex({ status: 1, runAt: 1 }),
    collections.series.createIndex({ slug: 1 }, { unique: true }),
    collections.locations.createIndex({ locId: 1 }, { unique: true }),
    collections.auditLog.createIndex({ at: -1 }),
    // Feed URLs are normalized before saving so tracking/order variants do
    // not create a second source. Stories carry URL/external-id hashes and a
    // searchable title key for near-duplicate checks.
    newsSources.createIndex({ normalizedFeedUrl: 1 }, { unique: true }),
    newsSources.createIndex({ enabled: 1, lastFetchAt: 1 }),
    discoveredStories.createIndex({ urlHash: 1 }, { unique: true }),
    discoveredStories.createIndex({ sourceId: 1, externalHash: 1 }, { unique: true }),
    discoveredStories.createIndex({ titleKey: 1, discoveredAt: -1 }),
    discoveredStories.createIndex({ status: 1, publishedAt: -1 }),
    discoveredStories.createIndex({ desk: 1, subsection: 1, publishedAt: -1 }),
    discoveredStories.createIndex({ discoveredAt: -1 }),
    discoveredStories.createIndex({ publishedAt: -1 }),
    discoveredStories.createIndex({ clusterId: 1, publishedAt: -1 }),
    storyClusters.createIndex({ lastUpdatedAt: -1 }),
    storyClusters.createIndex({ priorityScore: -1, lastUpdatedAt: -1 }),
    storyClusters.createIndex({ desk: 1, lastUpdatedAt: -1 }),
    storyClusters.createIndex({ "topicTerms.0": 1, lastUpdatedAt: -1 }),
    newsroomNotificationPrefs.createIndex({ userId: 1 }, { unique: true }),
    db.collection("notifications").createIndex(
      { "meta.newsroomKey": 1 },
      { unique: true, sparse: true },
    ),
    newsFetchLogs.createIndex({ sourceId: 1, startedAt: -1 }),
    newsFetchLogs.createIndex({ startedAt: -1 }),
    discoveryLocks.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    // AI requests are idempotent per story+option fingerprint; one active
    // generation per story stops duplicate OpenRouter calls, while completed
    // drafts reopen by generation id without another request.
    aiArticleGenerations.createIndex({ storyId: 1, fingerprint: 1 }),
    aiArticleGenerations.createIndex({ storyId: 1, createdAt: -1 }),
    aiArticleGenerations.createIndex({ status: 1, createdAt: -1 }),
    aiArticleGenerations.createIndex({ createdAt: -1 }),
    aiUsage.createIndex({ day: 1 }, { unique: true }),
    aiModelHealth.createIndex({ excludedUntil: 1 }),
    aiModelHealth.createIndex({ lastFinishedAt: -1 }),
    aiGenerationLocks.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    // Provider image search results expire with the cache TTL.
    collections.imageSearchCache.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
  console.log("[mongo] indexes verified");
}
