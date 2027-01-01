// The notification scheduler tick — same durability model as the newsletter
// delivery engine. A trigger (cron, admin run-now) calls runNotificationTick;
// all state lives in Mongo so the trigger only controls latency:
//
//   1. reap abandoned leases (jobs + push deliveries)
//   2. plan due automation-rule runs into durable jobs
//   3. claim due jobs one at a time and execute them
//   4. flush the push delivery queue
//
// Overlapping triggers are safe: a tick lock in schedulerState serialises
// planning, and atomic per-job leases serialise execution.
import { randomBytes } from "node:crypto";
import { collections, connect } from "../db";
import { executeCampaign, processPushQueue, reapStalePush } from "./engine";
import { executeRule, planDueRules } from "./rules";
import type { NotificationJobDoc, NotificationRunDoc } from "./types";
import type { WebStory } from "../webStories";

const MIN = 60_000;
const HOUR = 3_600_000;
const JOB_BATCH = Number(process.env.NOTIFY_JOB_BATCH) || 10;
const LEASE_MS = Number(process.env.NOTIFY_LEASE_MS) || 120_000;
const TICK_LOCK_MS = 90_000;
const MAX_ATTEMPTS = Number(process.env.NOTIFY_MAX_ATTEMPTS) || 5;
const PUSH_ROUNDS = Number(process.env.NOTIFY_PUSH_ROUNDS) || 5;

const workerId = process.env.HOSTNAME || `notify-${randomBytes(3).toString("hex")}`;

const backoffMs = (attempts: number) => Math.min(MIN * Math.pow(2, Math.min(attempts, 8)), HOUR);

// A scheduled story crossed its publish time — notify readers exactly once.
// The job reschedules itself until the article's publishedAt has passed, and
// the campaign's article-source lookup makes re-runs no-ops.
async function executeArticleNotify(job: NotificationJobDoc, now: Date): Promise<{ ok: true } | { error: string } | { reschedule: Date }> {
  const slug = String(job.payload.slug ?? "");
  const article = await collections.articles.findOne({ slug });
  if (!article) return { error: "Article removed before publish." };
  const publishedAt = article.publishedAt ? new Date(article.publishedAt) : now;
  if (!Number.isNaN(publishedAt.getTime()) && publishedAt.getTime() > now.getTime()) {
    return { reschedule: publishedAt };
  }
  // Follower fan-out runs on every publish — independent of the optional
  // "Notify Readers" campaign below. Idempotent: article.followNotifiedAt
  // plus per-notification upsert keys make re-runs safe.
  if (!article.followNotifiedAt) {
    const { notifyFollowers } = await import("./followNotify");
    const fanned = await notifyFollowers(article as never, now);
    if ("error" in fanned) return { error: fanned.error };
  }

  // Edits and republishes can't re-notify: the article-scoped campaign
  // exists at most once.
  const existing = await collections.notificationCampaigns.findOne({
    source: "article",
    articleSlug: slug,
  });
  if (existing) return { ok: true };
  const notify = article.notifyOnPublish;
  if (!notify?.enabled) return { ok: true }; // opted out after queueing — honour it
  const { createCampaign, executeCampaign, queueCampaign, sanitizeCampaignInput } = await import("./engine");
  const deskAudience = notify.audience.kind === "desks" && !notify.audience.desks?.length && article.section
    ? { ...notify.audience, desks: [article.section] }
    : notify.audience;
  const clean = sanitizeCampaignInput({
    name: `Publish: ${article.title}`.slice(0, 120),
    type: notify.breaking ? "BREAKING_NEWS" : "ARTICLE",
    priority: notify.breaking ? "URGENT" : "HIGH",
    content: {
      title: str(notify.title, 120) || article.title,
      body: str(notify.body, 320) || article.dek,
      image: notify.image ?? (typeof article.image === "string" && (/^https?:\/\//.test(article.image) || article.image.startsWith("/")) ? article.image : undefined),
      url: `/article/${slug}`,
    },
    audience: deskAudience,
    channels: notify.channels,
    expiresAt: new Date(now.getTime() + 12 * HOUR),
    timeZone: "Asia/Kolkata",
    articleSlug: slug,
    desk: article.section,
  });
  if ("error" in clean) return { error: clean.error };
  const created = await createCampaign(
    clean,
    { id: String(article.createdBy ?? article.authorId ?? ""), email: "", name: "Publish flow" },
    { source: "article", articleSlug: slug },
  );
  if ("error" in created) return { error: created.error };
  const queued = await queueCampaign(created.id, undefined);
  if ("error" in queued) return queued;
  const { ObjectId } = await import("mongodb");
  await executeCampaign(new ObjectId(created.id));
  return { ok: true };
}

async function executeWebStoryNotify(job: NotificationJobDoc, now: Date): Promise<{ ok: true } | { error: string }> {
  const slug = String(job.payload.slug ?? "");
  const story = job.payload.webStoryId
    ? await collections.webStories.findOne({ id: job.payload.webStoryId })
    : await collections.webStories.findOne({ slug });
  if (!story) return { error: "Web Story removed before follower notification." };
  if (story.status !== "published") return { ok: true };
  const { notifyWebStoryFollowers } = await import("./webStoryNotify");
  return notifyWebStoryFollowers(story as WebStory, now);
}

const str = (value: unknown, max = Infinity) => String(value ?? "").trim().slice(0, max);

async function claimJob(now: Date): Promise<NotificationJobDoc | null> {
  const checkTime = new Date();
  void now;
  return (await collections.notificationJobs.findOneAndUpdate(
    {
      status: "QUEUED",
      runAt: { $lte: checkTime },
      $or: [{ nextRetryAt: { $exists: false } }, { nextRetryAt: { $lte: checkTime } }],
    },
    {
      $set: {
        status: "PROCESSING",
        leaseOwner: workerId,
        leaseExpiresAt: new Date(checkTime.getTime() + LEASE_MS),
        updatedAt: checkTime,
      },
    },
    { sort: { runAt: 1 }, returnDocument: "after" },
  )) as NotificationJobDoc | null;
}

export type NotifyTickResult = {
  runId: string;
  rulesPlanned: number;
  jobsDone: number;
  jobsFailed: number;
  pushSent: number;
  pushFailed: number;
  requeued: number;
  errors: string[];
};

export async function runNotificationTick(
  trigger: "cron" | "manual",
): Promise<NotifyTickResult | { error: string }> {
  await connect();
  const now = new Date();

  let lock: unknown = null;
  try {
    lock = await collections.schedulerState.findOneAndUpdate(
      {
        _id: "notifier",
        $or: [{ runningUntil: { $exists: false } }, { runningUntil: { $lt: now } }],
      },
      {
        $set: {
          heartbeatAt: now,
          runningUntil: new Date(now.getTime() + TICK_LOCK_MS),
          runningBy: workerId,
          timeZone: "Asia/Kolkata",
          lastRunStartedAt: now,
        },
      },
      { upsert: true, returnDocument: "after" },
    );
  } catch (error) {
    if ((error as { code?: number }).code === 11000) lock = null;
    else throw error;
  }
  if (!lock) return { error: "Another notification tick is already running." };

  const run = await collections.notificationRuns.insertOne({
    trigger,
    workerId,
    startedAt: now,
    jobsDone: 0,
    jobsFailed: 0,
    pushSent: 0,
    pushFailed: 0,
    errors: [],
  } as NotificationRunDoc);
  const result: NotifyTickResult = {
    runId: String(run.insertedId),
    rulesPlanned: 0,
    jobsDone: 0,
    jobsFailed: 0,
    pushSent: 0,
    pushFailed: 0,
    requeued: 0,
    errors: [],
  };

  const finish = async () => {
    await collections.notificationRuns.updateOne(
      { _id: run.insertedId },
      { $set: { finishedAt: new Date(), ...result, runId: undefined } },
    );
    await collections.schedulerState.updateOne(
      { _id: "notifier" },
      {
        $set: {
          heartbeatAt: new Date(),
          lastRunFinishedAt: new Date(),
          lastRunStatus: result.errors.length ? "error" : "ok",
          lastRunId: run.insertedId,
        },
        $unset: { runningUntil: "", runningBy: "" },
      },
    );
    return result;
  };

  try {
    // 1. Reap abandoned work from dead workers.
    await collections.notificationJobs.updateMany(
      { status: "PROCESSING", leaseExpiresAt: { $lt: now } },
      { $set: { status: "QUEUED", updatedAt: now }, $unset: { leaseOwner: "", leaseExpiresAt: "" } },
    );
    await reapStalePush(now);

    // 2. Plan due automation rules into durable jobs.
    try {
      result.rulesPlanned = await planDueRules(now);
    } catch (error) {
      result.errors.push(`rules: ${error instanceof Error ? error.message : "planning failed"}`);
    }

    // 3. Execute due jobs.
    for (let i = 0; i < JOB_BATCH; i += 1) {
      const job = await claimJob(now);
      if (!job) break;
      try {
        let outcome: { ok?: true; error?: string; reschedule?: Date } = { ok: true };
        if (job.kind === "deliver-campaign" && job.payload.campaignId) {
          outcome = await executeCampaign(job.payload.campaignId);
        } else if (job.kind === "run-rule" && job.payload.ruleId) {
          outcome = await executeRule(job.payload.ruleId);
        } else if (job.kind === "article-notify") {
          outcome = await executeArticleNotify(job, now);
        } else if (job.kind === "web-story-notify") {
          outcome = await executeWebStoryNotify(job, now);
        } else if (job.kind === "article-comment" && job.payload.commentId) {
          const { notifyArticleCommentAuthor } = await import("./articleComments");
          outcome = await notifyArticleCommentAuthor(job.payload.commentId);
        } else if (job.kind === "article-comment-reconcile" && job.payload.commentId) {
          const { reconcileArticleCommentNotification } = await import("./articleComments");
          await reconcileArticleCommentNotification(job.payload.commentId);
        } else if (job.kind === "article-audio" && job.payload.slug) {
          // Dynamic import keeps the TTS/storage clients out of the tick's
          // steady-state module graph.
          const { runAudioJob } = await import("../audio/service");
          outcome = await runAudioJob(String(job.payload.slug));
        }
        if (outcome.reschedule) {
          await collections.notificationJobs.updateOne(
            { _id: job._id },
            {
              $set: { status: "QUEUED", runAt: outcome.reschedule, updatedAt: new Date() },
              $unset: { leaseOwner: "", leaseExpiresAt: "" },
            },
          );
          continue;
        }
        if (outcome.error) {
          const attempts = job.attempts + 1;
          const exhausted = attempts >= MAX_ATTEMPTS;
          await collections.notificationJobs.updateOne(
            { _id: job._id },
            {
              $set: {
                status: exhausted ? "FAILED" : "QUEUED",
                error: outcome.error,
                ...(exhausted ? { finishedAt: new Date() } : { nextRetryAt: new Date(now.getTime() + backoffMs(attempts)) }),
                updatedAt: new Date(),
              },
              $inc: { attempts: 1 },
              $unset: { leaseOwner: "", leaseExpiresAt: "" },
            },
          );
          result.jobsFailed += 1;
          result.errors.push(`${job.kind}: ${outcome.error}`);
        } else {
          await collections.notificationJobs.updateOne(
            { _id: job._id },
            {
              $set: { status: "DONE", finishedAt: new Date(), updatedAt: new Date() },
              $unset: { leaseOwner: "", leaseExpiresAt: "", error: "" },
            },
          );
          result.jobsDone += 1;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Job failed.";
        result.errors.push(`${job.kind}: ${message}`);
        result.jobsFailed += 1;
        const attempts = job.attempts + 1;
        await collections.notificationJobs.updateOne(
          { _id: job._id },
          {
            $set: {
              status: attempts >= MAX_ATTEMPTS ? "FAILED" : "QUEUED",
              error: message,
              nextRetryAt: new Date(now.getTime() + backoffMs(attempts)),
              updatedAt: new Date(),
            },
            $inc: { attempts: 1 },
            $unset: { leaseOwner: "", leaseExpiresAt: "" },
          },
        );
      }
    }

    // 4. Flush the push queue — a few rounds per tick so a burst doesn't
    //    hold the tick hostage; leftovers run next minute.
    for (let round = 0; round < PUSH_ROUNDS; round += 1) {
      const { sent, failed, requeued } = await processPushQueue(new Date());
      result.pushSent += sent;
      result.pushFailed += failed;
      result.requeued += requeued;
      if (!sent && !failed && !requeued) break;
    }

    // 5. Retention cleanup — cheap, and only touches terminal rows.
    try {
      const { applyRetention } = await import("./settings");
      await applyRetention(now);
    } catch (error) {
      result.errors.push(`retention: ${error instanceof Error ? error.message : "cleanup failed"}`);
    }

    return finish();
  } catch (error) {
    result.errors.push(error instanceof Error ? error.message : "Tick failed.");
    return finish();
  }
}
