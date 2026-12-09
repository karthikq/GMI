// Article-audio orchestration: request → durable job → synthesise → store →
// serve. One `articleAudio` doc per slug carries status; the durable job
// queue (notificationJobs) drives retries so a failed synthesis is retried
// with backoff and never silently dropped.
import { createHmac, randomBytes } from "node:crypto";
import { collections, connect, type ArticleAudioDoc } from "../db";
import { enqueueJob } from "../notifications/engine";
import { getAudioConfig, monthlyCharUsage, type AudioConfig } from "./config";
import { estimateNarrationSeconds, narrationHash, narrationText } from "./text";
import { synthesize } from "./tts";
import { fetchAudioBytes, storeAudio } from "./store";

// ── Stream tokens ──────────────────────────────────────────────────────────
// Playback never exposes the storage URL: the manifest endpoint returns a
// short-lived signed URL for the stream route, which validates the signature
// and proxies the bytes. HMAC secret prefers a dedicated env var and falls
// back to the session secret that already exists.
const TOKEN_TTL_MS = 10 * 60_000;

const tokenSecret = () => process.env.AUDIO_TOKEN_SECRET ?? process.env.AUTH_SECRET ?? "dev-audio-secret";

export function audioStreamToken(slug: string): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const token = createHmac("sha256", tokenSecret()).update(`${slug}.${expiresAt}`).digest("hex");
  return { token, expiresAt };
}

export function verifyStreamToken(slug: string, expiresAt: number, token: string): boolean {
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
  const expected = createHmac("sha256", tokenSecret()).update(`${slug}.${expiresAt}`).digest("hex");
  return expected === token;
}

// ── Status ─────────────────────────────────────────────────────────────────

export async function audioStatus(slug: string): Promise<{
  status: ArticleAudioDoc["status"] | "none";
  stale?: boolean;
  durationSec?: number;
  updatedAt?: string;
}> {
  await connect();
  const doc = await collections.articleAudio.findOne({ slug });
  if (!doc) return { status: "none" };
  // Older docs carry no duration — estimate from the narrated length so the
  // player still shows a "~" time before real metadata loads.
  const durationSec =
    doc.durationSec ?? (doc.chars ? estimateNarrationSeconds(doc.chars) : undefined);
  return {
    status: doc.status,
    ...(doc.stale ? { stale: true } : {}),
    ...(durationSec ? { durationSec } : {}),
    updatedAt: doc.updatedAt?.toISOString(),
  };
}

// ── Request pipeline ───────────────────────────────────────────────────────

const publicIdFor = (slug: string) => `article-${slug.replace(/[^a-z0-9-]/gi, "-").slice(0, 80)}-${randomBytes(3).toString("hex")}`;

// Kick the scheduler so synthesis starts now instead of waiting for the
// next cron tick — the job is durable, so a missed kick only adds latency.
const kickScheduler = () =>
  void import("../notifications/worker")
    .then(({ runNotificationTick }) => runNotificationTick("manual"))
    .catch(() => {});

// Well beyond any real synthesis time — a "processing" doc untouched this
// long means the worker died mid-job and can never finish.
const PROCESSING_STALE_MS = 10 * 60_000;
const isAbandonedClaim = (updatedAt?: Date) =>
  !updatedAt || Date.now() - updatedAt.getTime() > PROCESSING_STALE_MS;

// Queue a synthesis for an article. Idempotent: a pending/processing doc or
// an up-to-date ready one is left alone; "force" regenerates even when the
// text hash is unchanged. Only published stories may be narrated — drafting
// audio for an unpublished story would let it leak through retries later.
export async function requestAudio(
  slug: string,
  opts: { requestedBy?: string; force?: boolean; cfg?: AudioConfig } = {},
): Promise<{ ok: true; status: string } | { error: string }> {
  await connect();
  const cfg = opts.cfg ?? (await getAudioConfig());
  if (!cfg.enabled) return { error: "Article audio is switched off." };

  const article = await collections.articles.findOne(
    { slug },
    { projection: { publishedAt: 1, title: 1, dek: 1, lead: 1, body: 1 } },
  );
  if (!article?.publishedAt) return { error: "Audio is only generated for published stories." };

  const text = narrationText({
    title: String(article.title ?? ""),
    dek: typeof article.dek === "string" ? article.dek : undefined,
    lead: typeof article.lead === "string" ? article.lead : undefined,
    body: Array.isArray(article.body) ? (article.body as string[]) : [],
  });
  if (text.length < 40) return { error: "There's not enough readable text to narrate." };
  const textHash = narrationHash(text);

  const existing = await collections.articleAudio.findOne({ slug });
  if (existing) {
    // A crashed or restarted worker leaves "processing" behind forever —
    // reset claims older than a plausible synthesis so they can run again.
    if (existing.status === "processing" && isAbandonedClaim(existing.updatedAt)) {
      await collections.articleAudio.updateOne(
        { slug, status: "processing", updatedAt: existing.updatedAt },
        { $set: { status: "pending", updatedAt: new Date() } },
      );
      existing.status = "pending";
    }
    if (existing.status === "pending" || existing.status === "processing") {
      // The doc can outlive its queue row: a worker release without the
      // audio handler consumed it as a no-op, or retries were exhausted.
      // Re-enqueue so the request can't wedge — live jobs are untouched
      // and finished ones are revived by enqueueJob.
      await enqueueJob({
        kind: "article-audio",
        idempotencyKey: `audio:${slug}`,
        runAt: new Date(),
        payload: { slug },
      });
      kickScheduler();
      return { ok: true, status: existing.status };
    }
    if (existing.status === "ready" && existing.textHash === textHash && !opts.force) {
      return { ok: true, status: "ready" };
    }
  }

  const now = new Date();
  await collections.articleAudio.updateOne(
    { slug },
    {
      $set: {
        status: "pending",
        textHash,
        stale: false,
        chars: text.length,
        updatedAt: now,
        ...(opts.requestedBy ? { requestedBy: opts.requestedBy } : {}),
      },
      $setOnInsert: { slug, createdAt: now, attempts: 0 },
      $unset: { error: "" },
    },
    { upsert: true },
  );
  await enqueueJob({
    kind: "article-audio",
    idempotencyKey: `audio:${slug}`,
    runAt: now,
    payload: { slug },
  });
  kickScheduler();
  return { ok: true, status: "pending" };
}

// Job handler — called from the scheduler tick. Atomically claims the doc
// so overlapping workers can't double-synthesise; failures return an error
// and the job layer requeues with backoff.
export async function runAudioJob(slug: string): Promise<{ ok: true } | { error: string }> {
  await connect();
  const now = new Date();
  const claimed = await collections.articleAudio.findOneAndUpdate(
    {
      slug,
      $or: [
        { status: "pending" },
        { status: "processing", updatedAt: { $lt: new Date(now.getTime() - PROCESSING_STALE_MS) } },
      ],
    },
    { $set: { status: "processing", updatedAt: now }, $inc: { attempts: 1 } },
    { returnDocument: "after" },
  );
  if (!claimed) {
    // Nothing to do — a stale job after a manual state change.
    return { ok: true };
  }

  const fail = async (error: string) => {
    await collections.articleAudio.updateOne(
      { slug },
      { $set: { status: "failed", error: error.slice(0, 400), updatedAt: new Date() } },
    );
    return { error };
  };

  try {
    const cfg = await getAudioConfig();
    if (!cfg.enabled) return fail("Article audio is switched off.");

    const article = await collections.articles.findOne(
      { slug },
      { projection: { publishedAt: 1, title: 1, dek: 1, lead: 1, body: 1 } },
    );
    if (!article?.publishedAt) return fail("Story is no longer published.");

    const text = narrationText({
      title: String(article.title ?? ""),
      dek: typeof article.dek === "string" ? article.dek : undefined,
      lead: typeof article.lead === "string" ? article.lead : undefined,
      body: Array.isArray(article.body) ? (article.body as string[]) : [],
    });
    const hash = narrationHash(text);
    // The story may have been edited between queueing and execution —
    // regenerate against the live text and re-stamp the hash.
    if (hash !== claimed.textHash) {
      await collections.articleAudio.updateOne({ slug }, { $set: { textHash: hash, chars: text.length } });
    }
    if (text.length < 40) return fail("There's not enough readable text to narrate.");

    // Monthly budget: a configured cap stops the job before any provider
    // call — the doc stays "pending" so it can retry next month.
    if (cfg.monthlyCharBudget > 0) {
      const used = await monthlyCharUsage(now);
      if (used + text.length > cfg.monthlyCharBudget) {
        await collections.articleAudio.updateOne(
          { slug },
          { $set: { status: "pending", updatedAt: new Date(), error: "Monthly audio budget reached." } },
        );
        return { error: "Monthly audio budget reached." };
      }
    }

    const result = await synthesize(text, cfg);
    const stored = await storeAudio(result.audio, publicIdFor(slug), claimed);
    if ("error" in stored) return fail(stored.error);

    await collections.articleAudio.updateOne(
      { slug },
      {
        $set: {
          status: "ready",
          storage: stored.storage,
          ...(stored.storage === "cloudinary" ? { publicId: stored.publicId, url: stored.url } : {}),
          ...(stored.storage === "mongo" ? {} : {}),
          format: result.format,
          durationSec: result.durationSec ?? estimateNarrationSeconds(text.length),
          voice: cfg.voice || "default",
          language: cfg.language,
          chars: text.length,
          estCostUsd: result.estCostUsd,
          stale: false,
          generatedAt: new Date(),
          updatedAt: new Date(),
        },
        $unset: { error: "", ...(stored.storage === "cloudinary" ? { bytes: "" } : {}) },
      },
    );
    return { ok: true };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Audio generation failed.");
  }
}

// Edited story → flag the stored audio stale, but only when the narration
// script actually changed — metadata-only edits mustn't mark it outdated.
export async function flagAudioIfChanged(
  slug: string,
  input: { title?: string; dek?: string; lead?: string; body?: string[] },
): Promise<void> {
  const doc = await collections.articleAudio.findOne(
    { slug, status: { $in: ["ready", "pending"] } },
    { projection: { textHash: 1 } },
  );
  if (!doc) return;
  const text = narrationText({
    title: String(input.title ?? ""),
    dek: input.dek,
    lead: input.lead,
    body: Array.isArray(input.body) ? input.body : [],
  });
  if (text && narrationHash(text) !== doc.textHash) {
    await collections.articleAudio.updateOne(
      { slug },
      { $set: { stale: true, updatedAt: new Date() } },
    );
  }
}

// Stream route helper — the token was validated by the caller.
export async function audioBytesFor(
  slug: string,
): Promise<{ bytes: Buffer; contentType: string } | { error: string }> {
  await connect();
  const doc = await collections.articleAudio.findOne({ slug, status: "ready" });
  if (!doc) return { error: "Audio is unavailable." };
  return fetchAudioBytes(doc);
}

// ── Fixed-window rate limiting (Mongo-backed, safe across instances) ───────
export async function rateLimitHit(
  bucket: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSec?: number }> {
  await connect();
  const now = Date.now();
  const id = `rate:${bucket}`;
  const doc = await collections.settings.findOne({ _id: id });
  let windowStart = now;
  let count = 0;
  if (doc) {
    try {
      const parsed = JSON.parse(doc.value) as { windowStart?: number; count?: number };
      if (parsed.windowStart && now - parsed.windowStart < windowMs) {
        windowStart = parsed.windowStart;
        count = parsed.count ?? 0;
      }
    } catch {
      // malformed — start a fresh window
    }
  }
  if (count >= limit) {
    return { allowed: false, retryAfterSec: Math.ceil((windowStart + windowMs - now) / 1000) };
  }
  await collections.settings.updateOne(
    { _id: id },
    { $set: { value: JSON.stringify({ windowStart, count: count + 1 }) } },
    { upsert: true },
  );
  return { allowed: true };
}
