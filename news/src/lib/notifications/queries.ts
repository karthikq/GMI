// Read-side queries for the notification centre: the reader inbox and every
// admin dashboard fetch. Mongo-only; callers do auth.
import { ObjectId } from "mongodb";
import { client, collections, connect } from "../db";
import { plainText } from "../comments";
import type {
  DeliveryStatus,
  NotificationDoc,
  NotificationType,
  UserNotificationDoc,
} from "./types";

const DAY = 86_400_000;

// Inbox filter groups — the dropdown's News / Newsletters / Account tabs.
export const INBOX_GROUPS: Record<string, NotificationType[]> = {
  news: [
    "BREAKING_NEWS",
    "ARTICLE",
    "ARTICLE_ROUNDUP",
    "DESK_UPDATE",
    "TRENDING",
    "RECOMMENDED",
    "LIVE_COVERAGE",
    "MARKET_UPDATE",
    "EDITORIAL_PICK",
    "PREMIUM_CONTENT",
  ],
  newsletters: ["NEWSLETTER"],
  account: ["ANNOUNCEMENT", "SUBSCRIPTION", "PROMOTIONAL", "SYSTEM"],
};

export type InboxIdentity = { userId?: ObjectId; anonId?: string };

function identityFilter(identity: InboxIdentity): Record<string, unknown> {
  if (identity.userId) return { userId: identity.userId };
  if (identity.anonId) return { anonId: identity.anonId };
  return { userId: new ObjectId("000000000000000000000000") }; // matches nothing
}

export type InboxItem = {
  id: string;
  notificationId: string;
  type: NotificationType;
  priority: string;
  title: string;
  body: string;
  image?: string;
  url: string;
  desk?: string;
  createdAt: string;
  readAt?: string;
  clickedAt?: string;
  articleSlugs?: string[];
  articleId?: string;
  articleSlug?: string;
  articleTitle?: string;
  commentCount?: number;
  uniqueActorCount?: number;
  recentActors?: { userId: string; displayName: string; avatar: string | null }[];
  latestCommentId?: string;
  latestCommentExcerpt?: string;
  version?: number;
  meta?: Record<string, unknown>;
};

export async function fetchInbox(params: {
  identity: InboxIdentity;
  tab?: "all" | "unread";
  group?: string;
  types?: NotificationType[];
  cursor?: string; // "<createdAtMs>:<id>"
  limit?: number;
}): Promise<{ items: InboxItem[]; nextCursor: string | null }> {
  await connect();
  const limit = Math.min(Math.max(params.limit ?? 25, 1), 50);
  const filter: Record<string, unknown> = {
    ...identityFilter(params.identity),
    dismissedAt: { $exists: false },
  };
  const wanted = params.types ?? (params.group && INBOX_GROUPS[params.group]);
  const commentsOnly = wanted?.length === 1 && wanted[0] === "ARTICLE_COMMENT";
  if (commentsOnly) {
    const commentEvents = params.identity.userId
      ? await collections.notificationEvents
          .find({
            recipientId: params.identity.userId,
            type: "ARTICLE_COMMENT",
            visible: true,
          })
          .project({ notificationId: 1 })
          .toArray()
      : [];
    filter.notificationId = {
      $in: [...new Set(commentEvents.map((event) => String(event.notificationId)))].map(
        (id) => new ObjectId(id),
      ),
    };
  }
  if (params.tab === "unread") filter.readAt = { $exists: false };
  if (params.cursor) {
    const [ms, id] = params.cursor.split(":");
    const date = new Date(Number(ms));
    if (!Number.isNaN(date.getTime()) && ObjectId.isValid(id)) {
      filter.$or = [
        { createdAt: { $lt: date } },
        { createdAt: date, _id: { $lt: new ObjectId(id) } },
      ];
    }
  }

  const rows = (await collections.userNotifications
    .find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(commentsOnly ? limit + 1 : limit * 3)
    .toArray()) as UserNotificationDoc[];
  if (!rows.length) return { items: [], nextCursor: null };

  const notifications = new Map(
    (
      await collections.notifications
        .find({
          _id: { $in: rows.map((row) => row.notificationId) },
          hidden: { $ne: true },
          ...(wanted ? { type: { $in: wanted } } : {}),
        })
        .toArray()
    ).map((doc) => [String(doc._id), doc as NotificationDoc & { _id: ObjectId }]),
  );
  const latestCommentIds = [...notifications.values()]
    .filter((notification) => notification.type === "ARTICLE_COMMENT" && notification.latestCommentId)
    .map((notification) => notification.latestCommentId!);
  const visibleLatestComments = latestCommentIds.length
    ? await collections.articleComments
        .find({
          _id: { $in: latestCommentIds },
          status: "approved",
          deletedAt: null,
        })
        .project({ _id: 1, content: 1 })
        .toArray()
    : [];
  const latestCommentText = new Map(
    visibleLatestComments.map((comment) => [
      String(comment._id),
      plainText(comment.content, 160),
    ]),
  );

  const items: InboxItem[] = [];
  let last: UserNotificationDoc | null = null;
  for (const row of rows) {
    const notification = notifications.get(String(row.notificationId));
    if (!notification) continue;
    items.push({
      id: String(row._id),
      notificationId: String(row.notificationId),
      type: notification.type,
      priority: notification.priority,
      title: notification.title,
      body: notification.body,
      ...(notification.image ? { image: notification.image } : {}),
      url: notification.url,
      ...(notification.desk ? { desk: notification.desk } : {}),
      createdAt: row.createdAt.toISOString(),
      ...(row.readAt ? { readAt: row.readAt.toISOString() } : {}),
      ...(row.clickedAt ? { clickedAt: row.clickedAt.toISOString() } : {}),
      ...(notification.articleSlugs ? { articleSlugs: notification.articleSlugs } : {}),
      ...(notification.articleId ? { articleId: String(notification.articleId) } : {}),
      ...(notification.articleSlug ? { articleSlug: notification.articleSlug } : {}),
      ...(notification.articleTitle ? { articleTitle: notification.articleTitle } : {}),
      ...(typeof notification.commentCount === "number" ? { commentCount: notification.commentCount } : {}),
      ...(typeof notification.uniqueActorCount === "number" ? { uniqueActorCount: notification.uniqueActorCount } : {}),
      ...(notification.recentActors
        ? {
            recentActors: notification.recentActors.map((actor) => ({
              userId: String(actor.userId),
              displayName: actor.displayName,
              avatar: actor.avatar,
            })),
          }
        : {}),
      ...(notification.latestCommentId ? { latestCommentId: String(notification.latestCommentId) } : {}),
      ...(notification.latestCommentId && latestCommentText.has(String(notification.latestCommentId))
        ? { latestCommentExcerpt: latestCommentText.get(String(notification.latestCommentId)) ?? "" }
        : {}),
      ...(typeof notification.version === "number" ? { version: notification.version } : {}),
      ...(notification.meta ? { meta: notification.meta } : {}),
    });
    last = row;
    if (items.length >= limit) break;
  }
  const nextCursor =
    items.length >= limit && last
      ? `${last.createdAt.getTime()}:${String(last._id)}`
      : null;
  return { items: items.slice(0, limit), nextCursor };
}

export async function unreadCount(identity: InboxIdentity): Promise<number> {
  await connect();
  return collections.userNotifications.countDocuments({
    ...identityFilter(identity),
    readAt: { $exists: false },
    dismissedAt: { $exists: false },
  } as never);
}

// Ownership-checked mutations — a reader can only touch their own inbox.
async function ownRow(id: string, identity: InboxIdentity): Promise<ObjectId | null> {
  if (!ObjectId.isValid(id)) return null;
  const row = await collections.userNotifications.findOne({
    _id: new ObjectId(id),
    ...identityFilter(identity),
  } as never);
  return row?._id ?? null;
}

export async function markRead(
  id: string,
  identity: InboxIdentity,
  read: boolean,
  version?: number,
): Promise<{ error: string } | { ok: true }> {
  await connect();
  const _id = await ownRow(id, identity);
  if (!_id) return { error: "Notification not found." };
  const row = await collections.userNotifications.findOne({ _id });
  const notification = row
    ? await collections.notifications.findOne({ _id: row.notificationId }, { projection: { type: 1 } })
    : null;
  if (notification?.type === "ARTICLE_COMMENT") {
    if (!read) return { error: "Article comment groups can't be marked unread." };
    return updateArticleCommentRead(row!, identity, version, false);
  }
  await collections.userNotifications.updateOne(
    { _id },
    read ? { $set: { readAt: new Date() } } : { $unset: { readAt: "" } },
  );
  return { ok: true as const };
}

export async function markArticleCommentRead(
  id: string,
  identity: InboxIdentity,
  version: number | undefined,
  clicked: boolean,
): Promise<{ error: string } | { ok: true; url?: string }> {
  await connect();
  const _id = await ownRow(id, identity);
  if (!_id) return { error: "Notification not found." };
  const row = await collections.userNotifications.findOne({ _id });
  if (!row) return { error: "Notification not found." };
  return updateArticleCommentRead(row, identity, version, clicked);
}

async function updateArticleCommentRead(
  row: UserNotificationDoc,
  identity: InboxIdentity,
  expectedVersion: number | undefined,
  clicked: boolean,
): Promise<{ error: string } | { ok: true; url?: string }> {
  if (typeof expectedVersion !== "number" || !Number.isInteger(expectedVersion)) {
    return { error: "The notification version is required." };
  }
  const session = client.startSession();
  try {
    const result = await session.withTransaction(async () => {
      const notification = await collections.notifications.findOne(
        { _id: row.notificationId, type: "ARTICLE_COMMENT", recipientId: identity.userId },
        { session },
      );
      if (!notification) return { error: "Notification not found." };
      if (notification.version !== expectedVersion) {
        return { error: "Notification changed. Refresh and try again." };
      }
      const now = new Date();
      if (!notification.read) {
        const updated = await collections.notifications.updateOne(
          { _id: notification._id, read: false, version: expectedVersion },
          {
            $set: { read: true, readAt: now, ...(clicked ? { clickedAt: now } : {}) },
            $inc: { version: 1 },
          },
          { session },
        );
        if (!updated.modifiedCount) {
          return { error: "Notification changed. Refresh and try again." };
        }
      } else if (clicked) {
        await collections.notifications.updateOne(
          { _id: notification._id, version: expectedVersion },
          { $set: { clickedAt: now } },
          { session },
        );
      }
      await collections.userNotifications.updateOne(
        { _id: row._id },
        {
          $set: {
            readAt: now,
            ...(clicked ? { clickedAt: now } : {}),
          },
        },
        { session },
      );
      return { ok: true as const, ...(clicked ? { url: notification.url } : {}) };
    });
    return result ?? { error: "Could not update notification." };
  } finally {
    await session.endSession();
  }
}

// Click = read + click timestamp + campaign stat. Done in one shot when a
// reader opens the destination.
export async function recordClick(
  id: string,
  identity: InboxIdentity,
  version?: number,
): Promise<{ error: string } | { ok: true; url: string }> {
  await connect();
  const _id = await ownRow(id, identity);
  if (!_id) return { error: "Notification not found." };
  const existingRow = await collections.userNotifications.findOne({ _id });
  const existingNotification = existingRow
    ? await collections.notifications.findOne(
        { _id: existingRow.notificationId },
        { projection: { type: 1 } },
      )
    : null;
  if (existingRow && existingNotification?.type === "ARTICLE_COMMENT") {
    const result = await updateArticleCommentRead(existingRow, identity, version, true);
    return "error" in result
      ? result
      : { ok: true, url: result.url ?? "/" };
  }
  const row = await collections.userNotifications.findOneAndUpdate(
    { _id },
    { $set: { readAt: new Date(), clickedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (row?.campaignId) {
    await collections.notificationCampaigns.updateOne(
      { _id: row.campaignId },
      { $inc: { "stats.clicked": 1, "stats.inappRead": 1 } },
    );
  }
  const notification = row?.notificationId
    ? await collections.notifications.findOne({ _id: row.notificationId }, { projection: { url: 1 } })
    : null;
  return { ok: true as const, url: notification?.url ?? "/" };
}

export async function markAllRead(identity: InboxIdentity): Promise<number> {
  await connect();
  const session = client.startSession();
  try {
    return await session.withTransaction(async () => {
      const filter = {
        ...identityFilter(identity),
        readAt: { $exists: false },
        dismissedAt: { $exists: false },
      };
      const rows = await collections.userNotifications
        .find(filter as never, { session })
        .project({ _id: 1, notificationId: 1 })
        .toArray();
      const now = new Date();
      const articleNotificationIds = rows.map((row) => row.notificationId);
      if (articleNotificationIds.length) {
        await collections.notifications.updateMany(
          {
            _id: { $in: articleNotificationIds },
            type: "ARTICLE_COMMENT",
            read: false,
          },
          { $set: { read: true, readAt: now }, $inc: { version: 1 } },
          { session },
        );
      }
      const result = await collections.userNotifications.updateMany(
        filter as never,
        { $set: { readAt: now } },
        { session },
      );
      return result.modifiedCount;
    }) ?? 0;
  } finally {
    await session.endSession();
  }
}

export async function dismiss(id: string, identity: InboxIdentity): Promise<{ error: string } | { ok: true }> {
  await connect();
  const _id = await ownRow(id, identity);
  if (!_id) return { error: "Notification not found." };
  const row = await collections.userNotifications.findOne({ _id });
  const notification = row
    ? await collections.notifications.findOne({ _id: row.notificationId }, { projection: { type: 1 } })
    : null;
  if (notification?.type === "ARTICLE_COMMENT") {
    return { error: "Use Mark as read to close an article comment notification." };
  }
  await collections.userNotifications.updateOne(
    { _id },
    { $set: { dismissedAt: new Date(), readAt: new Date() } },
  );
  return { ok: true as const };
}

// ── Admin queries ──────────────────────────────────────────────────────────

export async function notificationOverview(rangeDays: number) {
  await connect();
  const since = new Date(Date.now() - rangeDays * DAY);
  const todayStart = new Date(new Date().toISOString().slice(0, 10));
  const [
    activeSubs,
    uniqueUsers,
    anonSubs,
    expiredSubs,
    createdToday,
    queued,
    byStatus,
    inappReads,
    clicks,
    scheduled,
    dailySubs,
    dailySent,
  ] = await Promise.all([
    collections.pushSubscriptions.countDocuments({ status: "active" }),
    collections.pushSubscriptions.countDocuments({ status: "active", userId: { $ne: null } }),
    collections.pushSubscriptions.countDocuments({
      status: "active",
      $or: [{ userId: null }, { userId: { $exists: false } }],
    }),
    collections.pushSubscriptions.countDocuments({ status: { $in: ["expired", "deactivated"] } }),
    collections.notifications.countDocuments({ createdAt: { $gte: todayStart } }),
    collections.notificationDeliveryLogs.countDocuments({ status: { $in: ["QUEUED", "PROCESSING"] } }),
    collections.notificationDeliveryLogs
      .aggregate<{ _id: DeliveryStatus; n: number }>([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: "$status", n: { $sum: 1 } } },
      ])
      .toArray(),
    collections.userNotifications.countDocuments({
      readAt: { $gte: since },
    } as never),
    collections.userNotifications.countDocuments({
      clickedAt: { $gte: since },
    } as never),
    collections.notificationCampaigns.countDocuments({ status: { $in: ["SCHEDULED", "QUEUED"] } }),
    collections.pushSubscriptions
      .aggregate<{ _id: string; n: number }>([
        { $match: { createdAt: { $gte: new Date(Date.now() - 30 * DAY) } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            n: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    collections.notificationDeliveryLogs
      .aggregate<{ _id: string; accepted: number; failed: number }>([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            accepted: { $sum: { $cond: [{ $in: ["$status", ["ACCEPTED", "DEVICE_RECEIVED"]] }, 1, 0] } },
            failed: { $sum: { $cond: [{ $eq: ["$status", "FAILED"] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
  ]);

  const status = Object.fromEntries(byStatus.map((row) => [row._id, row.n]));
  const accepted = (status.ACCEPTED ?? 0) + (status.DEVICE_RECEIVED ?? 0);
  const attempted = accepted + (status.FAILED ?? 0) + (status.EXPIRED ?? 0);
  return {
    subscriptions: {
      active: activeSubs,
      uniqueUsers,
      anonymous: anonSubs,
      expired: expiredSubs,
      growth: dailySubs.map((d) => ({ date: d._id, count: d.n })),
    },
    notifications: {
      createdToday,
      queued,
      accepted,
      deviceReceived: status.DEVICE_RECEIVED ?? 0,
      failed: status.FAILED ?? 0,
      inappRead: inappReads,
      clicked: clicks,
      // CTR over observable interactions — never labelled as an open rate.
      ctr: inappReads + accepted > 0 ? Math.round((clicks / (inappReads + accepted)) * 1000) / 10 : null,
      scheduledCampaigns: scheduled,
      daily: dailySent.map((d) => ({ date: d._id, accepted: d.accepted, failed: d.failed })),
      attempted,
    },
  };
}

export async function fetchCampaignPage(params: {
  page?: number;
  status?: string;
  type?: string;
  q?: string;
}) {
  await connect();
  const page = Math.max(params.page ?? 1, 1);
  const per = 20;
  const filter: Record<string, unknown> = {};
  if (params.status) filter.status = params.status;
  if (params.type) filter.type = params.type;
  if (params.q) filter.name = { $regex: String(params.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const [total, docs] = await Promise.all([
    collections.notificationCampaigns.countDocuments(filter),
    collections.notificationCampaigns
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * per)
      .limit(per)
      .toArray(),
  ]);
  return { total, page, per, campaigns: docs };
}

export async function fetchCampaign(id: string) {
  await connect();
  if (!ObjectId.isValid(id)) return null;
  return collections.notificationCampaigns.findOne({ _id: new ObjectId(id) });
}

export async function fetchDeliveryLogPage(params: {
  page?: number;
  campaignId?: string;
  status?: string;
}) {
  await connect();
  const page = Math.max(params.page ?? 1, 1);
  const per = 30;
  const filter: Record<string, unknown> = {};
  if (params.campaignId && ObjectId.isValid(params.campaignId)) {
    filter.campaignId = new ObjectId(params.campaignId);
  }
  if (params.status) filter.status = params.status;
  const [total, docs] = await Promise.all([
    collections.notificationDeliveryLogs.countDocuments(filter),
    collections.notificationDeliveryLogs
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * per)
      .limit(per)
      .toArray(),
  ]);
  return { total, page, per, logs: docs };
}

// Subscriber listing — endpoint and key material are NEVER selected.
export async function fetchSubscriberPage(params: {
  page?: number;
  status?: string;
  kind?: string; // "authenticated" | "anonymous"
  browser?: string;
  q?: string;
}) {
  await connect();
  const page = Math.max(params.page ?? 1, 1);
  const per = 25;
  const filter: Record<string, unknown> = {};
  if (params.status) filter.status = params.status;
  if (params.kind === "authenticated") filter.userId = { $ne: null };
  if (params.kind === "anonymous") filter.$or = [{ userId: null }, { userId: { $exists: false } }];
  if (params.browser) filter["device.browser"] = params.browser;
  if (params.q) {
    const safe = String(params.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { anonId: { $regex: safe, $options: "i" } },
      { "device.browser": { $regex: safe, $options: "i" } },
      { "device.os": { $regex: safe, $options: "i" } },
    ];
  }
  const projection = {
    endpoint: 0,
    "keys.p256dh": 0,
    "keys.auth": 0,
    ua: 0,
  };
  const [total, docs, browsers] = await Promise.all([
    collections.pushSubscriptions.countDocuments(filter),
    collections.pushSubscriptions
      .find(filter, { projection })
      .sort({ lastSeenAt: -1 })
      .skip((page - 1) * per)
      .limit(per)
      .toArray(),
    collections.pushSubscriptions
      .aggregate<{ _id: string; n: number }>([
        { $group: { _id: { $ifNull: ["$device.browser", "unknown"] }, n: { $sum: 1 } } },
        { $sort: { n: -1 } },
      ])
      .toArray(),
  ]);
  return { total, page, per, subscribers: docs, browsers };
}
