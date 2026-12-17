import { siteUrl } from "@/lib/seo";

export type AiGenerationFormat = "news-report" | "news-brief" | "explainer" | "deep-dive";
export type AiGenerationLength = "short" | "standard" | "detailed";
export type AiGenerationTone = "neutral" | "analytical" | "informative";

export type AiGenerationOptions = {
  format: AiGenerationFormat;
  length: AiGenerationLength;
  tone: AiGenerationTone;
  seo: boolean;
  tags: boolean;
  image: boolean;
  keyTakeaways: boolean;
};

export type AiSource = { label: string; url: string };

export type AiDraft = {
  headline: string;
  dek: string;
  lead: string;
  storyTitle: string;
  body: Array<
    | { type: "paragraph" | "heading" | "subheading" | "quote"; text: string }
    | { type: "list"; items: string[] }
  >;
  bodyHtml: string[];
  tiptap: Record<string, unknown>;
  keyTakeaways: string[];
  seo: { title: string; description: string };
  tags: string[];
  slug: string;
  city: string;
  imageSuggestion: string;
  imageAlt: string;
  sources: AiSource[];
  warnings: string[];
  articleType: string;
  format: string;
  length: string;
  tone: string;
  insufficient: boolean;
  section: string;
  subsection: string;
};

export type AiGeneration = {
  id: string;
  status: "processing" | "completed" | "failed" | "cancelled";
  stage: string;
  storyId: string;
  storyTitle: string;
  storySource: string;
  userId: string;
  userName: string;
  provider: string;
  model: string;
  modelName: string;
  options: Partial<AiGenerationOptions>;
  draft?: AiDraft;
  tokenUsage: { prompt: number; completion: number; total: number };
  attempts: number;
  requestedModel: string;
  httpStatus: number | null;
  finishReason: string;
  responseLength: number;
  durationMs: number;
  retryCount: number;
  fallbackModel: string;
  validationResult: string;
  errorCategory: string;
  cached: boolean;
  error: string;
  createdAt: string | null;
  updatedAt: string | null;
  completedAt: string | null;
};

export type AiGenerationProgress = Pick<AiGeneration, "id" | "status" | "stage" | "storyId" | "error">;

export type AiModel = {
  id: string;
  name: string;
  contextLength: number | null;
  modality: string;
  free: true;
  supportsJsonSchema?: boolean;
  supportsJsonObject?: boolean;
};

export type AiModelHealth = {
  id: string;
  successRate: number | null;
  averageResponseTimeMs: number | null;
  lastSuccessfulAt: string | null;
  excludedUntil: string | null;
};

export type AiUsage = {
  day: string;
  limit: number;
  used: number;
  remaining: number;
  successful: number;
  failed: number;
  tokens: { prompt: number; completion: number; total: number };
};

export type AiStatus = {
  enabled: boolean;
  provider: string;
  configured: boolean;
  freeModelsOnly: boolean;
  model: string;
  modelVerified: boolean;
  models: AiModel[];
  fallbackModels: string[];
  automaticFallback: boolean;
  maxAttempts: number;
  requestTimeoutMs: number;
  dailyGenerationLimit: number;
  maxOutputTokens: number;
  modelHealth: AiModelHealth[];
  modelsError: string;
  usage: AiUsage;
  history: AiGeneration[];
  updatedAt: string | null;
};

export class AiError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

type Actor = { id?: string; name?: string; role?: string } | null | undefined;

export function apiBase() {
  return (
    process.env.DISCOVERY_API_URL ??
    process.env.NEWS_API_URL ??
    (process.env.VERCEL ? siteUrl() : "http://localhost:4000")
  ).replace(/\/+$/, "");
}

export function internalSecret() {
  return process.env.DISCOVERY_INTERNAL_SECRET || process.env.PUSH_INTERNAL_SECRET || "";
}

async function call<T>(
  path: string,
  { method = "GET", body, actor, timeoutMs = 20_000 }: {
    method?: string;
    body?: unknown;
    actor?: Actor;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const secret = internalSecret();
  if (!secret) throw new AiError("AI generation service is not configured.", 503);
  const response = await fetch(`${apiBase()}/api/internal/news-ai${path}`, {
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
    throw new AiError(payload?.error || `AI request failed (${response.status}).`, response.status);
  }
  return payload as T;
}

export function generateAiDraft(
  storyId: string,
  options: AiGenerationOptions,
  actor?: Actor,
  sourceIds?: string[],
) {
  return call<{ generation: AiGeneration; reused: boolean }>("/generate", {
    method: "POST",
    body: { storyId, options, ...(sourceIds ? { sourceIds } : {}) },
    actor,
    timeoutMs: 180_000,
  });
}

export function generateWebStoryOutline(
  source: { title: string; dek: string; paragraphs: string[] },
  actor?: Actor,
) {
  return call<{ slides: number[][] }>("/generate-web-story", {
    method: "POST",
    body: source,
    actor,
    timeoutMs: 120_000,
  });
}

export function getAiGeneration(id: string, actor?: Actor) {
  return call<{ generation: AiGeneration }>(`/generations/${encodeURIComponent(id)}`, { actor });
}

export function getAiStatus(actor?: Actor) {
  return call<AiStatus>("/status", { actor, timeoutMs: 30_000 });
}

export function saveAiModel(model: string, actor?: Actor) {
  return call<{ ok: true; model: AiModel }>("/settings", {
    method: "PATCH",
    body: { model },
    actor,
    timeoutMs: 30_000,
  });
}

export function saveAiSettings(
  settings: {
    model?: string;
    fallbackModels?: string[];
    automaticFallback?: boolean;
    maxAttempts?: number;
    requestTimeoutMs?: number;
    dailyGenerationLimit?: number;
    maxOutputTokens?: number;
  },
  actor?: Actor,
) {
  return call<{ ok: true; settings: Record<string, unknown> }>("/settings", {
    method: "PATCH",
    body: settings,
    actor,
    timeoutMs: 30_000,
  });
}

export function getAiGenerationProgress(storyId: string, actor?: Actor) {
  return call<{ generation: AiGenerationProgress | null }>(
    `/stories/${encodeURIComponent(storyId)}/generation-progress`,
    { actor },
  );
}

export function cancelAiGeneration(generationId: string, actor?: Actor) {
  return call<{ generation: AiGeneration; cancelled: boolean }>(
    `/generations/${encodeURIComponent(generationId)}/cancel`,
    { method: "POST", body: {}, actor },
  );
}
