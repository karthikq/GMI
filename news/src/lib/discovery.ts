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

export type SourceDirectory = {
  sources: NewsSource[];
  presets: SourcePreset[];
  unsupported: UnsupportedSource[];
};

export type FetchSummary = {
  checkedSources: number;
  fetchedSources: number;
  inserted: number;
  duplicates: number;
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

type Actor = { id?: string; name?: string } | null | undefined;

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
  return call<FetchSummary>("/fetch", {
    method: "POST",
    body: { trigger, force: true },
    actor,
    timeoutMs: 55_000,
  });
}

export function runScheduledDiscoveryFetch(trigger = "scheduler") {
  return call<FetchSummary>("/fetch", {
    method: "POST",
    body: { trigger, force: false },
    timeoutMs: 55_000,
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
