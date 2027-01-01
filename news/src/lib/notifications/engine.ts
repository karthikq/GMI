// The notification campaign engine: validation, CRUD, durable fan-out and
// the Web Push delivery loop. Everything is idempotent — a crashed or
// duplicate run can never double-deliver:
//
//   notifications              one content doc per campaign (campaignId key)
//   userNotifications          one inbox row per recipient (unique index)
//   notificationDeliveryLogs   one push job per subscription (unique dedupeKey)
//   notificationJobs           the durable scheduler queue (unique idempotencyKey)
import { randomBytes } from "node:crypto";
import { ObjectId, type Filter } from "mongodb";
import { collections, connect } from "../db";
import { resolveAudience } from "./audience";
import {
  categoryAllows,
  defaultPreferences,
  frequencyAllows,
  getPreferences,
  prefKeyForAnon,
  prefKeyForUser,
  pushCapReached,
  quietHoursDelayMs,
} from "./preferences";
import { getNotifySettings } from "./settings";
import { sendPushBatch, type PushSendItem } from "./push";
import { articleCommentPushEnabled } from "./articleCommentPreferences";
import {
  AUDIENCE_KINDS,
  CHANNELS,
  NOTIFICATION_TYPES,
  PRIORITIES,
  type AudienceSpec,
  type Channel,
  type DeliveryStatus,
  type NotificationCampaignDoc,
  type NotificationDeliveryLogDoc,
  type NotificationDoc,
  type NotificationPreferenceDoc,
  type NotificationType,
  type Priority,
  type PushPayload,
  shouldCreateInAppInboxEntry,
} from "./types";

const HOUR = 3_600_000;
const DAY = 86_400_000;
const MAX_ATTEMPTS = Number(process.env.NOTIFY_MAX_ATTEMPTS) || 5;
const PUSH_BATCH = Number(process.env.NOTIFY_PUSH_BATCH) || 100;
const LEASE_MS = Number(process.env.NOTIFY_LEASE_MS) || 120_000;
const workerId = process.env.HOSTNAME || `worker-${randomBytes(3).toString("hex")}`;

// ── Input validation ───────────────────────────────────────────────────────

const str = (value: unknown, max = Infinity) => String(value ?? "").trim().slice(0, max);

// Destination URLs must stay on this site — either a root-relative path or
// an absolute URL on the site's own origin. Anything else is rejected so a
// compromised admin session can't push readers to lookalike domains.
export function trustedUrl(input: unknown): string | null {
  const value = str(input, 500);
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    const site = new URL(process.env.SITE_URL ?? "http://localhost:3000");
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.hostname === site.hostname || url.hostname === "localhost") {
      return url.pathname + url.search + url.hash;
    }
    return null;
  } catch {
    return null;
  }
}

const cleanImage = (input: unknown): string | undefined => {
  const value = str(input, 1000);
  return /^https?:\/\//i.test(value) || value.startsWith("/") ? value : undefined;
};

export type CampaignInput = {
  name: string;
  type: NotificationType;
  priority: Priority;
  content: { title: string; body: string; image?: string; url: string };
  audience: AudienceSpec;
  channels: Channel[];
  expiresAt?: Date;
  sendAt?: Date;
  timeZone: string;
  articleSlug?: string;
  articleSlugs?: string[];
  desk?: string;
  meta?: Record<string, unknown>;
};

export function sanitizeCampaignInput(input: unknown): CampaignInput | { error: string } {
  const src = (input ?? {}) as Record<string, unknown>;
  const contentSrc = (src.content ?? {}) as Record<string, unknown>;
  const audienceSrc = (src.audience ?? {}) as Record<string, unknown>;

  const name = str(src.name, 120);
  const type = str(src.type) as NotificationType;
  const priority = str(src.priority) as Priority;
  if (!NOTIFICATION_TYPES.includes(type)) return { error: "Choose a notification type." };
  if (type === "ARTICLE_COMMENT") {
    return { error: "Article comment notifications are generated automatically from comment activity." };
  }
  if (!PRIORITIES.includes(priority)) return { error: "Choose a valid priority." };
  if (!name) return { error: "Give the campaign an internal name." };

  const title = str(contentSrc.title, 120);
  const body = str(contentSrc.body, 320);
  const url = trustedUrl(contentSrc.url);
  if (!title) return { error: "Write a notification title." };
  if (!body) return { error: "Write a notification description." };
  if (!url) return { error: "The destination must be a page on this site." };

  const kind = str(audienceSrc.kind) as AudienceSpec["kind"];
  if (!AUDIENCE_KINDS.includes(kind)) return { error: "Choose an audience." };
  const audience: AudienceSpec = {
    kind,
    ...(Array.isArray(audienceSrc.desks)
      ? { desks: audienceSrc.desks.map(String).filter(Boolean).slice(0, 40) }
      : {}),
    ...(audienceSrc.letterId ? { letterId: str(audienceSrc.letterId, 60) } : {}),
    ...(Array.isArray(audienceSrc.userIds)
      ? { userIds: audienceSrc.userIds.map(String).filter((id) => ObjectId.isValid(id)).slice(0, 2000) }
      : {}),
    ...(Array.isArray(audienceSrc.emails)
      ? { emails: audienceSrc.emails.map(String).slice(0, 2000) }
      : {}),
    ...(audienceSrc.days ? { days: Math.min(Math.max(Number(audienceSrc.days) || 30, 1), 365) } : {}),
  };
  if (kind === "desks" && !audience.desks?.length) return { error: "Pick at least one desk." };
  if (kind === "newsletter" && !audience.letterId) return { error: "Pick a newsletter." };
  if (kind === "users" && !audience.userIds?.length && !audience.emails?.length) {
    return { error: "Choose at least one reader." };
  }

  const channels = (Array.isArray(src.channels) ? src.channels : [])
    .filter((c): c is Channel => CHANNELS.includes(c as Channel));
  if (!channels.length) return { error: "Pick at least one delivery channel." };

  const expiresAt = src.expiresAt ? new Date(String(src.expiresAt)) : undefined;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) return { error: "Invalid expiration." };
  const sendAt = src.sendAt ? new Date(String(src.sendAt)) : undefined;
  if (sendAt && Number.isNaN(sendAt.getTime())) return { error: "Invalid schedule." };

  const timeZone = str(src.timeZone, 60) || "Asia/Kolkata";

  return {
    name,
    type,
    priority,
    content: { title, body, url, ...(cleanImage(contentSrc.image) ? { image: cleanImage(contentSrc.image) } : {}) },
    audience,
    channels,
    ...(expiresAt ? { expiresAt } : {}),
    ...(sendAt ? { sendAt } : {}),
    timeZone,
  };
}

// ── Campaign CRUD ──────────────────────────────────────────────────────────

const emptyStats = () => ({
  planned: 0,
  inapp: 0,
  push: 0,
  pushAccepted: 0,
  deviceReceived: 0,
  pushFailed: 0,
  inappRead: 0,
  clicked: 0,
  expired: 0,
});

export async function createCampaign(
  input: CampaignInput,
  user: { id: string; email?: string; name: string },
  opts: { source?: NotificationCampaignDoc["source"]; ruleId?: string; articleSlug?: string; testMode?: boolean; status?: "DRAFT" | "PENDING_APPROVAL" } = {},
): Promise<{ ok: true; id: string } | { error: string }> {
  await connect();
  const now = new Date();
  const doc: Omit<NotificationCampaignDoc, "_id"> = {
    name: input.name,
    type: input.type,
    priority: input.priority,
    content: input.content,
    audience: input.audience,
    channels: input.channels,
    ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
    ...(input.sendAt ? { sendAt: input.sendAt } : {}),
    timeZone: input.timeZone,
    status: opts.status ?? "DRAFT",
    source: opts.source ?? "manual",
    ...(opts.ruleId ? { ruleId: opts.ruleId } : {}),
    ...(opts.articleSlug ? { articleSlug: opts.articleSlug } : {}),
    ...(input.articleSlugs?.length ? { articleSlugs: input.articleSlugs } : {}),
    ...(input.desk ? { desk: input.desk } : {}),
    ...(input.meta ? { meta: input.meta } : {}),
    createdBy: { id: user.id, email: user.email, name: user.name },
    stats: emptyStats(),
    ...(opts.testMode ? { testMode: true } : {}),
    createdAt: now,
    updatedAt: now,
  };
  const result = await collections.notificationCampaigns.insertOne(doc as NotificationCampaignDoc);
  return { ok: true, id: String(result.insertedId) };
}

export async function updateCampaignDraft(
  id: string,
  input: CampaignInput,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown campaign." };
  // Only drafts can be edited — a sent campaign is immutable history.
  const result = await collections.notificationCampaigns.updateOne(
    { _id: new ObjectId(id), status: { $in: ["DRAFT", "PENDING_APPROVAL"] } },
    {
      $set: {
        name: input.name,
        type: input.type,
        priority: input.priority,
        content: input.content,
        audience: input.audience,
        channels: input.channels,
        timeZone: input.timeZone,
        ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
        ...(input.sendAt ? { sendAt: input.sendAt } : {}),
        updatedAt: new Date(),
      },
      ...(input.expiresAt ? {} : { $unset: { expiresAt: "", sendAt: "" } }),
    },
  );
  return result.matchedCount ? { ok: true } : { error: "Only drafts can be edited." };
}

export async function duplicateCampaign(
  id: string,
  user: { id: string; email?: string; name: string },
): Promise<{ ok: true; id: string } | { error: string }> {
  await connect();
  const doc = await collections.notificationCampaigns.findOne({ _id: new ObjectId(id) });
  if (!doc) return { error: "Unknown campaign." };
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { _id, stats, status, sentAt, completedAt, cancelledAt, approvedBy, ...rest } = doc;
  const copy: Omit<NotificationCampaignDoc, "_id"> = {
    ...rest,
    name: `${doc.name} (copy)`,
    status: "DRAFT",
    source: "manual",
    createdBy: { id: user.id, email: user.email, name: user.name },
    stats: emptyStats(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const result = await collections.notificationCampaigns.insertOne(copy as NotificationCampaignDoc);
  return { ok: true, id: String(result.insertedId) };
}

// ── Durable jobs ───────────────────────────────────────────────────────────

export async function enqueueJob(job: {
  kind: "deliver-campaign" | "run-rule" | "article-notify" | "web-story-notify" | "article-comment" | "article-comment-reconcile" | "article-audio";
  idempotencyKey: string;
  runAt: Date;
  payload: { campaignId?: ObjectId; ruleId?: string; slug?: string; webStoryId?: string; commentId?: ObjectId };
}): Promise<{ ok: true } | { error: string }> {
  await connect();
  const now = new Date();
  // Revive a finished job: the idempotency key guards against duplicate live
  // work, not against re-requesting after completion. Without this a request
  // landing on a DONE/FAILED/CANCELLED row would silently enqueue nothing.
  await collections.notificationJobs.updateOne(
    { idempotencyKey: job.idempotencyKey, status: { $in: ["DONE", "FAILED", "CANCELLED"] } },
    {
      $set: {
        kind: job.kind,
        runAt: job.runAt,
        status: "QUEUED",
        payload: job.payload,
        attempts: 0,
        updatedAt: now,
      },
      $unset: { nextRetryAt: "", error: "", finishedAt: "", leaseOwner: "", leaseExpiresAt: "" },
    },
  );
  try {
    await collections.notificationJobs.updateOne(
      { idempotencyKey: job.idempotencyKey },
      {
        $setOnInsert: {
          kind: job.kind,
          idempotencyKey: job.idempotencyKey,
          runAt: job.runAt,
          status: "QUEUED",
          payload: job.payload,
          attempts: 0,
          createdAt: now,
        },
        // An existing live job keeps its slot; a cancelled/failed one is revived.
        // updatedAt lives only in $set — $setOnInsert and $set must not overlap.
        $set: { updatedAt: now },
      },
      { upsert: true },
    );
    return { ok: true };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return { ok: true };
    throw error;
  }
}

// Queue a campaign for delivery — immediate or scheduled. Idempotent:
// the deliver job is keyed to the campaign so double-clicks can't queue it twice.
export async function queueCampaign(
  id: string,
  sendAt: Date | undefined,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown campaign." };
  const now = new Date();
  const when = sendAt && sendAt.getTime() > now.getTime() ? sendAt : now;
  const status = when.getTime() > now.getTime() ? "SCHEDULED" : "QUEUED";
  const campaign = await collections.notificationCampaigns.findOneAndUpdate(
    { _id: new ObjectId(id), status: { $in: ["DRAFT", "PENDING_APPROVAL", "SCHEDULED", "QUEUED"] } },
    { $set: { status, sendAt: when, updatedAt: now }, $unset: { error: "" } },
    { returnDocument: "after" },
  );
  if (!campaign) return { error: "This campaign can't be sent — it already ran or was cancelled." };
  const enqueued = await enqueueJob({
    kind: "deliver-campaign",
    idempotencyKey: `campaign:${id}`,
    runAt: when,
    payload: { campaignId: campaign._id },
  });
  if ("error" in enqueued) return enqueued;
  return { ok: true };
}

export async function cancelCampaign(id: string): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown campaign." };
  const now = new Date();
  const campaign = await collections.notificationCampaigns.findOneAndUpdate(
    { _id: new ObjectId(id), status: { $in: ["DRAFT", "PENDING_APPROVAL", "SCHEDULED", "QUEUED"] } },
    { $set: { status: "CANCELLED", cancelledAt: now, updatedAt: now } },
    { returnDocument: "after" },
  );
  if (!campaign) return { error: "Only unsent campaigns can be cancelled." };
  await Promise.all([
    collections.notificationJobs.updateMany(
      { "payload.campaignId": campaign._id, status: "QUEUED" },
      { $set: { status: "CANCELLED", updatedAt: now } },
    ),
    collections.notificationDeliveryLogs.updateMany(
      { campaignId: campaign._id, status: "QUEUED" },
      { $set: { status: "CANCELLED", updatedAt: now } },
    ),
  ]);
  return { ok: true };
}

// ── Fan-out ────────────────────────────────────────────────────────────────

const notifUrgency = (priority: Priority): PushSendItem["urgency"] =>
  priority === "URGENT" || priority === "HIGH" ? "high" : priority === "LOW" ? "low" : "normal";

export function buildPushPayload(
  notification: NotificationDoc & { _id: ObjectId },
  campaignId: ObjectId | undefined,
): PushPayload {
  return {
    n: String(notification._id),
    ...(campaignId ? { c: String(campaignId) } : {}),
    t: notification.type,
    title: notification.title.slice(0, 120),
    body: notification.body.slice(0, 320),
    ...(notification.icon ? { icon: notification.icon } : {}),
    ...(notification.badge ? { badge: notification.badge } : {}),
    ...(notification.image ? { image: notification.image } : {}),
    url: notification.url,
    p: notification.priority,
    ts: notification.createdAt.getTime(),
    ...(notification.tag ? { tag: notification.tag.slice(0, 32) } : {}),
    ...(notification.expiresAt ? { exp: Math.floor(notification.expiresAt.getTime() / 1000) } : {}),
  };
}

export async function queueArticleCommentPush(
  notificationId: ObjectId,
  recipientId: ObjectId,
  commentId: ObjectId,
): Promise<void> {
  await connect();
  const now = new Date();
  const preferenceKey = prefKeyForUser(recipientId);
  const preference = await getPreferences(preferenceKey);
  if (
    !articleCommentPushEnabled(preference) ||
    !categoryAllows(preference, "ARTICLE_COMMENT", "WEB_PUSH") ||
    !frequencyAllows(preference, "ARTICLE_COMMENT", "NORMAL")
  ) {
    return;
  }
  if (
    await pushCapReached(
      preferenceKey,
      recipientId,
      undefined,
      preference.pushDailyLimit,
      now,
    )
  ) {
    return;
  }
  const subscriptions = await collections.pushSubscriptions
    .find({ userId: recipientId, status: "active" })
    .project({ _id: 1 })
    .toArray();
  if (!subscriptions.length) return;

  const delay = quietHoursDelayMs(preference, now);
  await collections.notificationDeliveryLogs.bulkWrite(
    subscriptions.map((subscription) => ({
      updateOne: {
        filter: {
          dedupeKey: `article-comment:${String(commentId)}:${String(subscription._id)}`,
        },
        update: {
          $setOnInsert: {
            dedupeKey: `article-comment:${String(commentId)}:${String(subscription._id)}`,
            notificationId,
            userId: recipientId,
            subscriptionId: subscription._id,
            channel: "WEB_PUSH",
            status: "QUEUED",
            attempts: 0,
            scheduledAt: new Date(now.getTime() + delay),
            createdAt: now,
            updatedAt: now,
          } satisfies Partial<NotificationDeliveryLogDoc>,
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );
}

async function loadPrefDocs(keys: string[]): Promise<Map<string, NotificationPreferenceDoc>> {
  const map = new Map<string, NotificationPreferenceDoc>();
  if (!keys.length) return map;
  const docs = await collections.notificationPreferences.find({ _id: { $in: keys } }).toArray();
  for (const doc of docs) map.set(String(doc._id), doc as NotificationPreferenceDoc);
  return map;
}

// Grouped daily-push usage for a set of recipients — one aggregation, not
// a query per reader.
async function pushUsageLast24h(userIds: ObjectId[], anonIds: string[]): Promise<{ perUser: Map<string, number>; perAnon: Map<string, number> }> {
  const since = new Date(Date.now() - DAY);
  const rows = await collections.notificationDeliveryLogs
    .aggregate<{ _id: string; n: number }>([
      {
        $match: {
          channel: "WEB_PUSH",
          status: { $in: ["ACCEPTED", "DEVICE_RECEIVED"] },
          sentAt: { $gte: since },
          $or: [{ userId: { $in: userIds } }, { anonId: { $in: anonIds } }],
        },
      },
      { $group: { _id: { $ifNull: ["$anonId", { $concat: ["u:", { $toString: "$userId" }] }] }, n: { $sum: 1 } } },
    ])
    .toArray();
  const perUser = new Map<string, number>();
  const perAnon = new Map<string, number>();
  for (const row of rows) {
    if (row._id.startsWith("u:")) perUser.set(row._id.slice(2), row.n);
    else perAnon.set(row._id, row.n);
  }
  return { perUser, perAnon };
}

// Executes a queued campaign: build the notification, resolve the audience,
// write inbox rows, queue push deliveries. Safe to re-run — every write is
// keyed against the campaign, so a retried job only fills gaps.
export async function executeCampaign(campaignId: ObjectId): Promise<{ ok: true; planned: number } | { error: string }> {
  await connect();
  const now = new Date();
  const claimed = await collections.notificationCampaigns.findOneAndUpdate(
    { _id: campaignId, status: { $in: ["QUEUED", "SCHEDULED"] }, $or: [{ sendAt: { $lte: now } }, { sendAt: { $exists: false } }] },
    { $set: { status: "PROCESSING", updatedAt: now } },
    { returnDocument: "after" },
  );
  if (!claimed) return { error: "Campaign is not due or already processed." };
  const campaign = claimed;

  try {
    if (campaign.type === "ARTICLE_COMMENT") {
      await collections.notificationCampaigns.updateOne(
        { _id: campaignId },
        { $set: { status: "FAILED", error: "Article comment notifications are generated from comment activity.", updatedAt: now } },
      );
      return { error: "Article comment notifications are generated from comment activity." };
    }
    // One notification doc per campaign — find-or-create keeps retries safe.
    const notification = (await collections.notifications.findOneAndUpdate(
      { campaignId },
      {
        $setOnInsert: {
          type: campaign.type,
          priority: campaign.priority,
          title: campaign.content.title,
          body: campaign.content.body,
          ...(campaign.content.image ? { image: campaign.content.image } : {}),
          url: campaign.content.url,
          ...(campaign.articleSlug ? { articleSlug: campaign.articleSlug } : {}),
          ...(campaign.articleSlugs?.length ? { articleSlugs: campaign.articleSlugs } : {}),
          ...(campaign.desk ? { desk: campaign.desk } : {}),
          ...(campaign.meta ? { meta: campaign.meta } : {}),
          ...(campaign.expiresAt ? { expiresAt: campaign.expiresAt } : {}),
          tag: `c-${String(campaignId).slice(-12)}`,
          campaignId,
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: "after" },
    )) as NotificationDoc & { _id: ObjectId };
    if (!notification) throw new Error("Couldn't create the notification.");

    const { userIds, anonIds } = campaign.testMode
      ? {
          userIds: campaign.createdBy?.id && ObjectId.isValid(campaign.createdBy.id)
            ? [new ObjectId(campaign.createdBy.id)]
            : [],
          anonIds: [],
        }
      : await resolveAudience(campaign.audience);

    // ── In-app inbox ──────────────────────────────────────────────────
    let inapp = 0;
    const prefKeys = [
      ...userIds.map((id) => prefKeyForUser(id)),
      ...anonIds.map((id) => prefKeyForAnon(id)),
    ];
    const prefs = await loadPrefDocs(prefKeys);
    const wantsPush = campaign.channels.includes("WEB_PUSH");
    const activePushSubs = wantsPush && (userIds.length || anonIds.length)
      ? await collections.pushSubscriptions
          .find({
            status: "active",
            $or: [{ userId: { $in: userIds } }, { anonId: { $in: anonIds } }],
          })
          .toArray()
      : [];
    const activePushRecipients = new Set(
      activePushSubs.flatMap((sub) =>
        [
          ...(sub.userId ? [`user:${String(sub.userId)}`] : []),
          ...(sub.anonId ? [`anon:${sub.anonId}`] : []),
        ],
      ),
    );
    const inboxWrites = [];
    for (const userId of userIds) {
      const key = prefKeyForUser(userId);
      const pref = prefs.get(key) ?? defaultPreferences(key);
      if (
        !shouldCreateInAppInboxEntry(
          campaign.channels,
          activePushRecipients.has(`user:${String(userId)}`),
        )
      ) continue;
      if (!categoryAllows(pref, campaign.type, "IN_APP")) continue;
      inboxWrites.push({
        updateOne: {
          filter: { userId, notificationId: notification._id },
          update: {
            $setOnInsert: { userId, notificationId: notification._id, campaignId, createdAt: now },
          },
          upsert: true,
        },
      });
    }
    for (const anonId of anonIds) {
      // A falsy id would insert anonId: null and collide on the unique index.
      if (!anonId) continue;
      const key = prefKeyForAnon(anonId);
      const pref = prefs.get(key) ?? defaultPreferences(key);
      if (
        !shouldCreateInAppInboxEntry(
          campaign.channels,
          activePushRecipients.has(`anon:${anonId}`),
        )
      ) continue;
      if (!categoryAllows(pref, campaign.type, "IN_APP")) continue;
      inboxWrites.push({
        updateOne: {
          filter: { anonId, notificationId: notification._id },
          update: {
            $setOnInsert: { anonId, notificationId: notification._id, campaignId, createdAt: now },
          },
          upsert: true,
        },
      });
    }
    if (inboxWrites.length) {
      const result = await collections.userNotifications.bulkWrite(inboxWrites, { ordered: false });
      inapp = result.upsertedCount;
    }

    // ── Web Push queue ────────────────────────────────────────────────
    let push = 0;
    if (wantsPush && (userIds.length || anonIds.length)) {
      const subs = activePushSubs;
      const usage = await pushUsageLast24h(userIds, anonIds);
      const { pushDailyLimit: defaultPushCap } = await getNotifySettings();
      const prefOf = (sub: (typeof subs)[number]) => {
        const key = sub.userId ? prefKeyForUser(sub.userId) : prefKeyForAnon(sub.anonId);
        const saved = prefs.get(key);
        // Readers with a saved pref doc keep their own cap; everyone else
        // gets the admin-configured default from the centre settings.
        return saved ?? { ...defaultPreferences(key), pushDailyLimit: defaultPushCap };
      };
      const logWrites = [];
      for (const sub of subs) {
        // Orphaned rows with neither a linked user nor an install id can't be
        // attributed — skip them rather than writing null-keyed logs.
        if (!sub.userId && !sub.anonId) continue;
        const pref = prefOf(sub);
        if (pref) {
          if (!categoryAllows(pref, campaign.type, "WEB_PUSH")) continue;
          if (!frequencyAllows(pref, campaign.type, campaign.priority)) continue;
          const used = sub.userId
            ? (usage.perUser.get(String(sub.userId)) ?? 0)
            : (usage.perAnon.get(sub.anonId) ?? 0);
          if (campaign.priority !== "URGENT" && pref.pushDailyLimit > 0 && used >= pref.pushDailyLimit) continue;
        }
        const delay = pref && campaign.priority !== "URGENT" ? quietHoursDelayMs(pref, now) : 0;
        logWrites.push({
          updateOne: {
            filter: { dedupeKey: `${String(campaignId)}:${String(sub._id)}` },
            update: {
              $setOnInsert: {
                dedupeKey: `${String(campaignId)}:${String(sub._id)}`,
                campaignId,
                notificationId: notification._id,
                ...(sub.userId ? { userId: sub.userId } : {}),
                anonId: sub.anonId,
                subscriptionId: sub._id,
                channel: "WEB_PUSH",
                status: "QUEUED",
                attempts: 0,
                scheduledAt: new Date(now.getTime() + delay),
                createdAt: now,
                updatedAt: now,
              } satisfies Partial<NotificationDeliveryLogDoc>,
            },
            upsert: true,
          },
        });
      }
      if (logWrites.length) {
        const result = await collections.notificationDeliveryLogs.bulkWrite(logWrites, { ordered: false });
        push = result.upsertedCount;
      }
    }

    const stats = { ...campaign.stats, planned: inapp + push, inapp, push };
    await collections.notificationCampaigns.updateOne(
      { _id: campaignId },
      { $set: { stats, status: "COMPLETED", sentAt: now, completedAt: now, updatedAt: now } },
    );
    return { ok: true, planned: inapp + push };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delivery failed.";
    await collections.notificationCampaigns.updateOne(
      { _id: campaignId },
      { $set: { status: "FAILED", error: message, updatedAt: new Date() } },
    );
    return { error: message };
  }
}

// ── Push delivery loop ─────────────────────────────────────────────────────

function backoffMs(attempts: number, retryAfterSec?: number): number {
  if (retryAfterSec) return Math.min(retryAfterSec * 1000, HOUR);
  return Math.min(60_000 * Math.pow(2, Math.min(attempts, 8)), HOUR);
}

async function claimPushBatch(now: Date, limit: number): Promise<NotificationDeliveryLogDoc[]> {
  const claimed: NotificationDeliveryLogDoc[] = [];
  for (let i = 0; i < limit; i += 1) {
    const doc = (await collections.notificationDeliveryLogs.findOneAndUpdate(
      {
        status: "QUEUED",
        scheduledAt: { $lte: now },
        $or: [{ nextRetryAt: { $exists: false } }, { nextRetryAt: { $lte: now } }],
      },
      {
        $set: {
          status: "PROCESSING",
          leaseOwner: workerId,
          leaseExpiresAt: new Date(now.getTime() + LEASE_MS),
          updatedAt: now,
        },
      },
      { sort: { scheduledAt: 1 }, returnDocument: "after" },
    )) as NotificationDeliveryLogDoc | null;
    if (!doc) break;
    claimed.push(doc);
  }
  return claimed;
}

// Sends one batch of queued push deliveries through the push service and
// records honest outcomes. Returns counts for the tick summary.
export async function processPushQueue(now: Date, limit = PUSH_BATCH): Promise<{ sent: number; failed: number; requeued: number }> {
  await connect();
  const batch = await claimPushBatch(now, limit);
  if (!batch.length) return { sent: 0, failed: 0, requeued: 0 };

  const notifications = new Map(
    (
      await collections.notifications
        .find({ _id: { $in: batch.map((log) => log.notificationId) } })
        .toArray()
    ).map((doc) => [String(doc._id), doc as NotificationDoc & { _id: ObjectId }]),
  );

  const items: PushSendItem[] = [];
  const skipped: { log: NotificationDeliveryLogDoc; status: "SKIPPED" | "EXPIRED"; error: string }[] = [];
  for (const log of batch) {
    const notification = notifications.get(String(log.notificationId));
    const expired = notification?.expiresAt && notification.expiresAt.getTime() < now.getTime();
    if (!notification || expired) {
      skipped.push({
        log,
        status: "EXPIRED",
        error: "Notification expired before send.",
      });
      continue;
    }
    items.push({
      logId: String(log._id),
      subscriptionId: String(log.subscriptionId),
      payload: buildPushPayload(notification, log.campaignId),
      ttl: notification.expiresAt
        ? Math.max(60, Math.floor((notification.expiresAt.getTime() - now.getTime()) / 1000))
        : 12 * 3600,
      urgency: notifUrgency(notification.priority),
    });
  }

  const release = async (log: NotificationDeliveryLogDoc, update: Record<string, unknown>) => {
    await collections.notificationDeliveryLogs.updateOne(
      { _id: log._id },
      { $set: { updatedAt: new Date(), ...update }, $unset: { leaseOwner: "", leaseExpiresAt: "" } },
    );
  };

  for (const item of skipped) {
    await release(item.log, { status: item.status, error: item.error });
  }

  let sent = 0;
  let failed = 0;
  let requeued = 0;
  const results = await sendPushBatch(items);
  const byId = new Map(batch.map((log) => [String(log._id), log]));

  if (results === null) {
    // Push service unreachable — requeue the whole claimed batch after a
    // short backoff rather than marking anything.
    for (const log of batch) {
      if (skipped.some((item) => String(item.log._id) === String(log._id))) continue;
      await release(log, {
        status: "QUEUED",
        nextRetryAt: new Date(now.getTime() + backoffMs(log.attempts + 1)),
        error: "Push service unreachable.",
      });
      requeued += 1;
    }
    return { sent, failed, requeued };
  }

  const applyCampaignStat = async (log: NotificationDeliveryLogDoc, field: "pushAccepted" | "pushFailed" | "expired") => {
    if (!log.campaignId) return;
    await collections.notificationCampaigns.updateOne(
      { _id: log.campaignId },
      { $inc: { [`stats.${field}`]: 1 }, $set: { updatedAt: new Date() } },
    );
  };

  for (const result of results) {
    const log = byId.get(result.logId);
    if (!log) continue;
    const attempts = log.attempts + 1;
    switch (result.outcome) {
      case "accepted":
        await release(log, {
          status: "ACCEPTED",
          sentAt: now,
          responseCode: result.status ?? 201,
          attempts,
        });
        await applyCampaignStat(log, "pushAccepted");
        sent += 1;
        break;
      case "gone":
        await release(log, { status: "EXPIRED", responseCode: result.status, attempts });
        await applyCampaignStat(log, "expired");
        failed += 1;
        break;
      case "inactive":
        await release(log, { status: "SKIPPED", error: "Subscription no longer active.", attempts });
        failed += 1;
        break;
      case "rate-limited": {
        const exhausted = attempts >= MAX_ATTEMPTS;
        await release(log, {
          status: exhausted ? "FAILED" : "QUEUED",
          responseCode: 429,
          error: "Rate limited by push service.",
          attempts,
          ...(exhausted ? {} : { nextRetryAt: new Date(now.getTime() + backoffMs(attempts, result.retryAfter)) }),
        });
        if (exhausted) {
          await applyCampaignStat(log, "pushFailed");
          failed += 1;
        } else requeued += 1;
        break;
      }
      case "invalid":
        await release(log, {
          status: "FAILED",
          responseCode: result.status,
          error: (result.error ?? "Rejected by push service.").slice(0, 200),
          attempts,
        });
        await applyCampaignStat(log, "pushFailed");
        failed += 1;
        break;
      case "ambiguous":
        // The push may have gone out — do not resend blind. Admins can retry.
        await release(log, {
          status: "UNKNOWN",
          error: (result.error ?? "Ambiguous network failure.").slice(0, 200),
          attempts,
        });
        failed += 1;
        break;
      case "failed":
      default: {
        const exhausted = attempts >= MAX_ATTEMPTS;
        await release(log, {
          status: exhausted ? "FAILED" : "QUEUED",
          responseCode: result.status,
          error: (result.error ?? "Push service error.").slice(0, 200),
          attempts,
          ...(exhausted ? {} : { nextRetryAt: new Date(now.getTime() + backoffMs(attempts)) }),
        });
        if (exhausted) {
          await applyCampaignStat(log, "pushFailed");
          failed += 1;
        } else requeued += 1;
      }
    }
  }
  return { sent, failed, requeued };
}

// Reap deliveries whose worker died mid-send — called at the top of a tick.
export async function reapStalePush(now: Date): Promise<number> {
  const result = await collections.notificationDeliveryLogs.updateMany(
    { status: "PROCESSING", leaseExpiresAt: { $lt: now } },
    { $set: { status: "QUEUED", updatedAt: now }, $unset: { leaseOwner: "", leaseExpiresAt: "" } },
  );
  return result.modifiedCount;
}

// ── Retries ────────────────────────────────────────────────────────────────

const RETRYABLE: DeliveryStatus[] = ["FAILED", "UNKNOWN", "SKIPPED", "EXPIRED"];

export async function retryPushDeliveries(
  filter: Filter<NotificationDeliveryLogDoc>,
): Promise<{ ok: true; queued: number } | { error: string }> {
  await connect();
  const now = new Date();
  const eligible = await collections.notificationDeliveryLogs
    .find(
      {
        ...filter,
        status: { $in: [...RETRYABLE] },
        $or: [{ leaseExpiresAt: { $exists: false } }, { leaseExpiresAt: { $lt: now } }],
      },
      { projection: { _id: 1 } },
    )
    .limit(2000)
    .toArray();
  if (!eligible.length) return { error: "No eligible deliveries match that selection." };
  const result = await collections.notificationDeliveryLogs.updateMany(
    { _id: { $in: eligible.map((d) => d._id) } },
    {
      $set: { status: "QUEUED", nextRetryAt: now, scheduledAt: now, updatedAt: now },
      $unset: { error: "", leaseOwner: "", leaseExpiresAt: "" },
    },
  );
  return { ok: true, queued: result.modifiedCount };
}
