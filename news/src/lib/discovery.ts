import { siteUrl } from "@/lib/seo";

export type DiscoveryStatus = "new" | "saved" | "dismissed" | "duplicate" | "converted";

export type DiscoveryImageUsage = "" | "unverified" | "cleared" | "rejected";

export type DiscoveryImageCandidate = {
  url: string;
  provider: string;
  providerLabel?: string;
  sourceUrl?: string;
  caption?: string;
  credit?: string;
  license?: string;
  licenseUrl?: string;
  width?: number;
  height?: number;
  altText?: string;
  reuse?: "verified" | "unverified";
  downloadUrl?: string;
};

export type DiscoveryImageProvider = {
  id: string;
  name: string;
  enabled: boolean;
  reason?: string;
};

export type DiscoveryStory = {
  id: string;
  title: string;
  summary: string;
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  officialAnnouncement?: boolean;
  sourceCredibilityScore?: number;
  url: string;
  externalId: string;
  publishedAt: string | null;
  discoveredAt: string;
  desk: string;
  subsection: string;
  status: DiscoveryStatus;
  duplicateOf: string;
  convertedArticleId: string;
  convertedArticleSlug: string;
  aiGenerationId?: string;
  aiGeneratedAt?: string | null;
  aiModel?: string;
  savedBy?: { id?: string; name?: string } | null;
  updatedAt?: string | null;
  // Feature-image metadata — optional on older records.
  imageUrl?: string;
  imageSource?: string;
  imageSourceUrl?: string;
  imageCaption?: string;
  imageCredit?: string;
  imageAltText?: string;
  imageLicense?: string;
  imageLicenseUrl?: string;
  imageUsageStatus?: DiscoveryImageUsage;
  imageCandidates?: DiscoveryImageCandidate[];
  imageSearchedAt?: string | null;
  clusterId?: string;
  syndicatedCopy?: boolean;
};

export type NewsSource = {
  id: string;
  name: string;
  feedUrl: string;
  homepageUrl: string;
  enabled: boolean;
  desk: string;
  subsection: string;
  fetchIntervalMinutes: number;
  issuer: string;
  officialAnnouncement?: boolean;
  credibilityScore?: number;
  createdAt?: string | null;
  updatedAt?: string | null;
  lastFetchAt?: string | null;
  lastSuccessAt?: string | null;
  lastError?: string;
  consecutiveFailures?: number;
  lastTestAt?: string | null;
};

export type SourcePreset = {
  key: string;
  name: string;
  feedUrl: string;
  homepageUrl: string;
  desk: string;
  subsection: string;
  issuer: string;
  configured: boolean;
};

export type UnsupportedSource = {
  name: string;
  homepageUrl: string;
  note: string;
};

export type NewsFetchLog = {
  id: string;
  sourceId: string;
  sourceName: string;
  trigger: string;
  status: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  itemCount: number;
  insertedCount: number;
  duplicateCount: number;
  notModified?: boolean;
  error: string;
};

export type DiscoveryOverview = {
  totalDiscovered: number;
  newToday: number;
  savedStories: number;
  convertedDrafts: number;
  sources: {
    total: number;
    enabled: number;
    healthy: number;
    failing: number;
    neverFetched: number;
  };
  lastFetchAt: string | null;
};

export type DiscoveryDashboard = {
  overview: DiscoveryOverview;
  stories: DiscoveryStory[];
  sources: NewsSource[];
  recentLogs: NewsFetchLog[];
  pagination: {
    page: number;
    perPage: number;
    total: number;
    totalPages: number;
  };
};

export type StoryCluster = {
  id: string;
  title: string;
  summary: string;
  articleCount: number;
  sourceCount: number;
  sources: Array<{ id: string; name: string; official: boolean; url?: string }>;
  firstPublishedAt: string | null;
  lastUpdatedAt: string | null;
  desk: string;
  subsection: string;
  priorityScore: number;
  priorityLevel: "critical" | "high" | "medium" | "low";
  scoreComponents: Record<string, number>;
  verificationStatus: "unverified" | "partially-verified" | "verified";
  editorialStatus: string;
  editorialPriority: number;
  breakingConfirmed: boolean;
  assignedTo: { id: string; name: string } | null;
  topicTerms: string[];
  entities: string[];
  articleIds: string[];
};

export type StoryCoverage = {
  cluster: StoryCluster;
  articles: DiscoveryStory[];
  officialAnnouncements: DiscoveryStory[];
  confirmedFacts: string[];
  unverifiedClaims: string[];
  notes: Array<{ id: string; note: string; by: { id: string; name: string }; at: string }>;
  publishedArticles: Array<{ id: string; title: string; slug: string; publishedAt: string | null }>;
};

export type NewsroomSettings = {
  radarEnabled: boolean;
  trendingEnabled: boolean;
  clusteringEnabled: boolean;
  aiDraftGenerationEnabled: boolean;
  thresholds: { critical: number; high: number; medium: number };
  similarityThreshold: number;
  priorityWeights: {
    sourceDiversity: number;
    growth: number;
    recency: number;
    credibility: number;
    editorial: number;
    official: number;
  };
  notifications: {
    enabled: boolean;
    cooldownMinutes: number;
    sourceFailureThreshold: number;
  };
};

export type TrendingTopic = {
  term: string;
  recentStories: number;
  previousStories: number;
  sourceCount: number;
  desks: string[];
  newestAt: string;
  clusterIds: string[];
  score: number;
};

export type SourceDirectory = {
  sources: NewsSource[];
  presets: SourcePreset[];
  unsupported: UnsupportedSource[];
};

export type FetchSummary = {
  checkedSources: number;
  fetchedSources: number;
  dueSources?: number;
  deferredSources?: number;
  inserted: number;
  duplicates: number;
  clustered?: number;
  results: Array<{
    source: string;
    ok: boolean;
    error?: string;
    itemCount?: number;
    inserted?: number;
    duplicates?: number;
  }>;
};

export class DiscoveryError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

function apiBase() {
  return (
    process.env.DISCOVERY_API_URL ??
    process.env.NEWS_API_URL ??
    (process.env.VERCEL ? siteUrl() : "http://localhost:4000")
  ).replace(/\/+$/, "");
}

function internalSecret() {
  return process.env.DISCOVERY_INTERNAL_SECRET || process.env.PUSH_INTERNAL_SECRET || "";
}

type Actor = { id?: string; name?: string; role?: string } | null | undefined;

async function call<T>(
  path: string,
  { method = "GET", body, actor, timeoutMs = 15_000 }: {
    method?: string;
    body?: unknown;
    actor?: Actor;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const secret = internalSecret();
  if (!secret) throw new DiscoveryError("Discovery service is not configured.", 503);
  const response = await fetch(`${apiBase()}/api/internal/news-discovery${path}`, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      accept: "application/json",
      authorization: `Bearer ${secret}`,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(actor?.id ? { "x-actor-id": actor.id } : {}),
      ...(actor?.name ? { "x-actor-name": actor.name } : {}),
      ...(actor?.role ? { "x-actor-role": actor.role } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new DiscoveryError(payload?.error || `Discovery request failed (${response.status}).`, response.status);
  }
  return payload as T;
}

export function getDiscoveryDashboard(params: URLSearchParams, actor?: Actor) {
  return call<DiscoveryDashboard>(`/dashboard?${params.toString()}`, { actor, timeoutMs: 20_000 });
}

export function getDiscoveryRadar(params: URLSearchParams, actor?: Actor) {
  return call<{
    enabled: boolean;
    clusters: StoryCluster[];
    pagination: DiscoveryDashboard["pagination"];
  }>(`/radar?${params.toString()}`, { actor, timeoutMs: 20_000 });
}

export function getTrendingTopics(params: URLSearchParams, actor?: Actor) {
  return call<{ enabled: boolean; period: string; topics: TrendingTopic[] }>(
    `/trending?${params.toString()}`,
    { actor, timeoutMs: 20_000 },
  );
}

export function getStoryCoverage(id: string, actor?: Actor) {
  return call<StoryCoverage>(`/clusters/${encodeURIComponent(id)}`, { actor, timeoutMs: 20_000 });
}

export function getNewsroomSettings(actor?: Actor) {
  return call<{ settings: NewsroomSettings }>("/settings", { actor });
}

export function saveNewsroomSettings(settings: NewsroomSettings, actor?: Actor) {
  return call<{ settings: NewsroomSettings }>("/settings", { method: "PATCH", body: settings, actor });
}

export function getNewsroomNotificationPreference(actor?: Actor) {
  return call<{ enabled: boolean }>("/notification-preferences", { actor });
}

export function saveNewsroomNotificationPreference(enabled: boolean, actor?: Actor) {
  return call<{ enabled: boolean }>("/notification-preferences", {
    method: "PUT",
    body: { enabled },
    actor,
  });
}

export function getNewsroomJournalists(actor?: Actor) {
  return call<{ journalists: Array<{ id: string; name: string; role: string }> }>("/journalists", { actor });
}

export function updateStoryAssignment(id: string, userId: string, actor?: Actor) {
  return call<{ cluster: StoryCluster }>(`/clusters/${encodeURIComponent(id)}/assign`, {
    method: "POST",
    body: { userId },
    actor,
  });
}

export function confirmStoryBreaking(id: string, confirmed: boolean, actor?: Actor) {
  return call<{ cluster: StoryCluster }>(`/clusters/${encodeURIComponent(id)}/breaking`, {
    method: "POST",
    body: { confirmed },
    actor,
  });
}

export function dismissStoryCluster(id: string, actor?: Actor) {
  return call<{ cluster: StoryCluster }>(`/clusters/${encodeURIComponent(id)}/dismiss`, {
    method: "POST",
    actor,
  });
}

export function updateStoryEditorial(
  id: string,
  input: {
    verificationStatus: StoryCluster["verificationStatus"];
    confirmedFacts: string[];
    unverifiedClaims: string[];
    editorialPriority: number;
  },
  actor?: Actor,
) {
  return call<{ cluster: StoryCluster }>(`/clusters/${encodeURIComponent(id)}/editorial`, {
    method: "POST",
    body: input,
    actor,
  });
}

export function addStoryEditorialNote(id: string, note: string, actor?: Actor) {
  return call<{ notes: StoryCoverage["notes"] }>(`/clusters/${encodeURIComponent(id)}/notes`, {
    method: "POST",
    body: { note },
    actor,
  });
}

export function mergeStoryClusters(clusterIds: string[], actor?: Actor) {
  return call<{ cluster: StoryCluster }>("/clusters/merge", {
    method: "POST",
    body: { clusterIds },
    actor,
  });
}

export function splitStoryCluster(id: string, articleIds: string[], actor?: Actor) {
  return call<{ clusters: StoryCluster[] }>(`/clusters/${encodeURIComponent(id)}/split`, {
    method: "POST",
    body: { articleIds },
    actor,
  });
}

export function getDiscoverySources(actor?: Actor) {
  return call<SourceDirectory>("/sources", { actor });
}

export function getDiscoveryStory(id: string, actor?: Actor) {
  return call<{ story: DiscoveryStory }>(`/stories/${encodeURIComponent(id)}`, { actor });
}

export function createDiscoverySource(input: Record<string, unknown>, actor?: Actor) {
  return call<{ source: NewsSource }>("/sources", { method: "POST", body: input, actor, timeoutMs: 20_000 });
}

export function updateDiscoverySource(id: string, input: Record<string, unknown>, actor?: Actor) {
  return call<{ source: NewsSource }>(`/sources/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: input,
    actor,
    timeoutMs: 20_000,
  });
}

export function testDiscoverySource(id: string, actor?: Actor) {
  return call<{ ok: boolean; error?: string; feedTitle?: string; itemCount?: number }>(
    `/sources/${encodeURIComponent(id)}/test`,
    { method: "POST", actor, timeoutMs: 20_000 },
  );
}

export function getDiscoverySourceLogs(id: string, actor?: Actor) {
  return call<{ logs: NewsFetchLog[] }>(`/sources/${encodeURIComponent(id)}/logs`, { actor });
}

export function runDiscoveryFetch(actor?: Actor, trigger = "manual") {
  const actorForAudit = {
    id: actor?.id ?? "system",
    name: actor?.name ?? "Newsroom sync",
    ...(actor?.role ? { role: actor.role } : {}),
  };
  return call<FetchSummary>("/fetch", {
    method: "POST",
    body: { trigger, force: true },
    actor,
    timeoutMs: 55_000,
  }).then(async (summary) => {
    const { recordAdminAction } = await import("./adminAudit");
    await recordAdminAction({
      actor: actorForAudit,
      action: "rss.sync",
      targetType: "rss",
      details: {
        trigger: trigger.slice(0, 40),
        checkedSources: summary.checkedSources,
        failures: summary.results.filter((result) => !result.ok).length,
      },
    });
    return summary;
  }).catch(async (error: unknown) => {
    const { recordAdminAction } = await import("./adminAudit");
    await recordAdminAction({
      actor: actorForAudit,
      action: "rss.sync",
      targetType: "rss",
      details: { trigger: trigger.slice(0, 40), failed: true },
    });
    throw error;
  });
}

export function runScheduledDiscoveryFetch(trigger = "scheduler") {
  const actor = { id: "system", name: "Scheduled RSS sync", role: "system" };
  return call<FetchSummary>("/fetch", {
    method: "POST",
    body: { trigger, force: false },
    timeoutMs: 55_000,
  }).then(async (summary) => {
    const { recordAdminAction } = await import("./adminAudit");
    await recordAdminAction({
      actor,
      action: "rss.sync",
      targetType: "rss",
      details: {
        trigger: trigger.slice(0, 40),
        checkedSources: summary.checkedSources,
        failures: summary.results.filter((result) => !result.ok).length,
      },
    });
    return summary;
  }).catch(async (error: unknown) => {
    const { recordAdminAction } = await import("./adminAudit");
    await recordAdminAction({
      actor,
      action: "rss.sync",
      targetType: "rss",
      details: { trigger: trigger.slice(0, 40), failed: true },
    });
    throw error;
  });
}

export function updateDiscoveryStoryStatus(
  id: string,
  status: "new" | "saved" | "dismissed" | "duplicate",
  actor?: Actor,
  duplicateOf?: string,
) {
  return call<{ story: DiscoveryStory }>(`/stories/${encodeURIComponent(id)}/status`, {
    method: "POST",
    body: { status, duplicateOf },
    actor,
  });
}

export function markDiscoveryStoryConverted(
  id: string,
  article: { id?: string; slug?: string },
  actor?: Actor,
) {
  return call<{ story: DiscoveryStory }>(`/stories/${encodeURIComponent(id)}/converted`, {
    method: "POST",
    body: { articleId: article.id, articleSlug: article.slug },
    actor,
  });
}

export type FindImagesResult = {
  story: DiscoveryStory;
  keywords: string[];
  providers: DiscoveryImageProvider[];
};

export function findDiscoveryStoryImages(id: string, actor?: Actor) {
  return call<FindImagesResult>(`/stories/${encodeURIComponent(id)}/images/find`, {
    method: "POST",
    actor,
    timeoutMs: 60_000,
  });
}

export function setDiscoveryStoryImageStatus(
  id: string,
  status: "unverified" | "cleared" | "rejected",
  actor?: Actor,
) {
  return call<{ story: DiscoveryStory }>(`/stories/${encodeURIComponent(id)}/images/status`, {
    method: "POST",
    body: { status },
    actor,
  });
}

export type ImageSearchResult = {
  providers: DiscoveryImageProvider[];
  candidates: DiscoveryImageCandidate[];
  cached?: boolean;
};

export function searchDiscoveryImages(query: string, actor?: Actor) {
  return call<ImageSearchResult>(`/images/search?q=${encodeURIComponent(query)}`, {
    actor,
    timeoutMs: 30_000,
  });
}

// Records a provider-image pick server-side (Unsplash download ping, etc.).
export function selectDiscoveryImage(
  input: { url?: string; provider?: string; downloadUrl?: string },
  actor?: Actor,
) {
  return call<{ ok: true }>("/images/select", {
    method: "POST",
    body: input,
    actor,
    timeoutMs: 10_000,
  });
}
