// Follower fan-out on article publish. Runs inside the durable
// "article-notify" job (worker.ts) once the story's publishedAt has passed —
// never on draft save, submission, edit or while a story is still scheduled.
//
// Idempotent by construction: notification docs are keyed on
// meta.followKey (unique sparse index), inbox rows on (userId|anonId,
// notificationId) and push deliveries on a per-notification+subscription
// dedupeKey. A retried job only fills gaps, and article.followNotifiedAt
// short-circuits repeat work entirely.
import { ObjectId } from "mongodb";
import { collections, connect } from "../db";
import {
  getFollowNotifySettings,
  type FollowDoc,
} from "../follows";
import { authorSlug, resolveEditorialAuthors } from "../queries";
import {
  categoryAllows,
  defaultPreferences,
  frequencyAllows,
  prefKeyForAnon,
  prefKeyForUser,
  quietHoursDelayMs,
} from "./preferences";
import { getNotifySettings } from "./settings";
import type {
  NotificationDoc,
  NotificationPreferenceDoc,
  NotificationType,
  Priority,
} from "./types";

const DAY = 86_400_000;
const NOTIFY_TYPE: NotificationType = "ARTICLE";
const PRIORITY: Priority = "NORMAL";

export type FanoutArticle = {
  _id?: unknown;
  slug: string;
  title: string;
  section: string;
  sectionId?: unknown;
  author: string;
  authors?: string[];
  authorId?: string;
  authorIds?: string[];
  authorType?: string;
  authorSlug?: string;
  createdBy?: string;
  image?: string;
  publishedAt?: Date;
  followNotifiedAt?: Date;
};

type RecipientKey = string; // "u:<objectId>" | "a:<installId>"

type Recipient = {
  userId?: ObjectId;
  anonId?: string;
  kind: "author" | "desk";
  authorSlug?: string;
  inApp: boolean;
  push: boolean;
};

const keyFor = (userId?: ObjectId, anonId?: string): RecipientKey =>
  userId ? `u:${String(userId)}` : `a:${anonId}`;

export async function notifyFollowers(
  article: FanoutArticle,
  now: Date,
): Promise<{ ok: true; recipients: number; skipped: string } | { error: string }> {
  await connect();
  if (article.followNotifiedAt) return { ok: true, recipients: 0, skipped: "already" };
  const settings = await getFollowNotifySettings();
  const markDone = () =>
    collections.articles.updateOne(
      { slug: article.slug },
      { $set: { followNotifiedAt: now } },
    );

  if (!settings.enabled) {
    await markDone();
    return { ok: true, recipients: 0, skipped: "disabled" };
  }

  // ── Credited authors and the filing desk ────────────────────────────────
  // Author-follow notices only exist for registered authorship — external
  // names and desk bylines have no followers. Legacy docs without an
  // authorType keep the old name-derived behaviour; the stored slug wins
  // whenever it's present.
  const registeredType =
    article.authorType === "registered" ||
    (!article.authorType && Boolean(article.authorId));
  const primarySlug = registeredType
    ? (article.authorSlug ?? authorSlug(article.author))
    : "";
  // Registered co-authors resolve through their stored account ids — the
  // canonical slug (username-first), not a re-derived name slug. Legacy
  // name-only credits fall back to slugified names as before.
  const coIds = registeredType ? (article.authorIds ?? []) : [];
  const coDocs = coIds.length
    ? await collections.users
        .find({ _id: { $in: coIds.filter(ObjectId.isValid).map((id) => new ObjectId(id)) } })
        .toArray()
    : [];
  const coSlugs = coDocs.map((u) =>
    (typeof u.username === "string" && u.username.trim()
      ? u.username.trim().toLowerCase()
      : authorSlug(String(u.name ?? ""))) || "",
  );
  const slugs = [
    ...new Set(
      [
        primarySlug,
        ...(coSlugs.length ? coSlugs : (article.authors ?? []).map(authorSlug)),
      ].filter(Boolean),
    ),
  ];
  const resolved = await resolveEditorialAuthors(slugs);
  // Only slugs tied to a live editorial account can generate author notices.
  const creditedUsers = new Set([...resolved.values()].map((a) => a.userId));
  const muted = new Set(settings.disabledAuthors);
  const cooldownCutoff = new Date(now.getTime() - settings.cooldownMinutes * 60_000);
  const eligible: { slug: string; name: string; userId: string }[] = [];
  for (const slug of slugs) {
    const author = resolved.get(slug);
    if (!author || muted.has(slug)) continue;
    if (settings.cooldownMinutes > 0) {
      const recent = await collections.notifications.findOne(
        { "meta.kind": "author-follow", "meta.authorSlug": slug, createdAt: { $gt: cooldownCutoff } },
        { projection: { _id: 1 } },
      );
      if (recent) continue; // author is inside their cooldown window
    }
    eligible.push(author);
  }

  const deskSlug = article.section;
  const deskDoc = deskSlug
    ? await collections.sections.findOne({ parent: null, slug: deskSlug }, { projection: { name: 1 } })
    : null;
  const deskName = deskDoc ? String(deskDoc.name) : deskSlug;

  // ── Resolve recipients ──────────────────────────────────────────────────
  const recipients = new Map<RecipientKey, Recipient>();

  if (eligible.length) {
    const authorFollows = (await collections.follows
      .find({ targetType: "author", targetId: { $in: eligible.map((a) => a.slug) } })
      .toArray()) as unknown as FollowDoc[];
    for (const follow of authorFollows) {
      const author = eligible.find((a) => a.slug === follow.targetId);
      if (!author || creditedUsers.has(String(follow.userId))) continue;
      const mutedAll = !follow.notifications.inApp && !follow.notifications.push;
      // A muted author preference still yields to a desk subscription.
      if (mutedAll) continue;
      const key = keyFor(follow.userId);
      const current = recipients.get(key);
      if (!current || current.kind === "desk") {
        recipients.set(key, {
          userId: follow.userId,
          kind: "author",
          authorSlug: author.slug,
          inApp: mutedAll ? false : follow.notifications.inApp,
          push: mutedAll ? false : follow.notifications.push,
        });
      }
    }
  }

  if (deskSlug) {
    const [deskFollows, deskPrefs] = await Promise.all([
      collections.follows
        .find({ targetType: "desk", targetId: deskSlug })
        .toArray() as unknown as Promise<FollowDoc[]>,
      // Legacy desk subscriptions live on the preference document — includes
      // anonymous installs, which author follows never have.
      collections.notificationPreferences
        .find({ desks: deskSlug }, { projection: { _id: 1 } })
        .toArray(),
    ]);
    for (const pref of deskPrefs) {
      const key = String(pref._id);
      if (key.startsWith("user:") && ObjectId.isValid(key.slice(5))) {
        const userId = new ObjectId(key.slice(5));
        if (!recipients.has(keyFor(userId)) && !creditedUsers.has(key.slice(5))) {
          recipients.set(keyFor(userId), {
            userId,
            kind: "desk",
            inApp: true,
            push: true,
          });
        }
      } else if (key.startsWith("anon:")) {
        const anonId = key.slice(5);
        if (!recipients.has(keyFor(undefined, anonId))) {
          recipients.set(keyFor(undefined, anonId), {
            anonId,
            kind: "desk",
            inApp: true,
            push: true,
          });
        }
      }
    }
    for (const follow of deskFollows) {
      if (creditedUsers.has(String(follow.userId))) continue;
      const mutedAll = !follow.notifications.inApp && !follow.notifications.push;
      const key = keyFor(follow.userId);
      if (!recipients.has(key) && !mutedAll) {
        recipients.set(key, {
          userId: follow.userId,
          kind: "desk",
          inApp: follow.notifications.inApp,
          push: follow.notifications.push,
        });
      }
    }
  }

  if (!recipients.size) {
    await markDone();
    return { ok: true, recipients: 0, skipped: "no-followers" };
  }

  // ── Notification documents (find-or-create per variant) ─────────────────
  const image =
    typeof article.image === "string" && (/^https?:\/\//.test(article.image) || article.image.startsWith("/"))
      ? article.image
      : undefined;
  const articleId = article._id ? String(article._id) : undefined;
  const deskId = article.sectionId ? String(article.sectionId) : undefined;
  const expiresAt = new Date(now.getTime() + 12 * 3_600_000);

  const notifications = new Map<string, NotificationDoc & { _id: ObjectId }>();
  const needAuthor = [...new Set([...recipients.values()].filter((r) => r.kind === "author" && r.authorSlug).map((r) => r.authorSlug!))];
  for (const slug of needAuthor) {
    const author = eligible.find((a) => a.slug === slug);
    if (!author) continue;
    const doc = (await collections.notifications.findOneAndUpdate(
      { "meta.followKey": `fauthor:${article.slug}:${slug}` },
      {
        $setOnInsert: {
          type: NOTIFY_TYPE,
          priority: PRIORITY,
          title: `New article from ${author.name}`.slice(0, 120),
          body: article.title.slice(0, 320),
          ...(image ? { image } : {}),
          url: `/article/${article.slug}`,
          articleSlug: article.slug,
          ...(deskSlug ? { desk: deskSlug } : {}),
          tag: `f-${article.slug.slice(-16)}`,
          expiresAt,
          meta: {
            kind: "author-follow",
            followKey: `fauthor:${article.slug}:${slug}`,
            authorSlug: slug,
            authorId: author.userId,
            ...(articleId ? { articleId } : {}),
            ...(deskId ? { deskId } : {}),
            publishedAt: article.publishedAt ?? now,
          },
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: "after" },
    )) as NotificationDoc & { _id: ObjectId };
    if (doc) notifications.set(`author:${slug}`, doc);
  }
  if ([...recipients.values()].some((r) => r.kind === "desk") && deskSlug) {
    const doc = (await collections.notifications.findOneAndUpdate(
      { "meta.followKey": `fdesk:${article.slug}:${deskSlug}` },
      {
        $setOnInsert: {
          type: NOTIFY_TYPE,
          priority: PRIORITY,
          title: `Latest from ${deskName}`.slice(0, 120),
          body: article.title.slice(0, 320),
          ...(image ? { image } : {}),
          url: `/article/${article.slug}`,
          articleSlug: article.slug,
          desk: deskSlug,
          tag: `f-${article.slug.slice(-16)}`,
          expiresAt,
          meta: {
            kind: "desk-follow",
            followKey: `fdesk:${article.slug}:${deskSlug}`,
            desk: deskSlug,
            ...(deskId ? { deskId } : {}),
            ...(articleId ? { articleId } : {}),
            publishedAt: article.publishedAt ?? now,
          },
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: "after" },
    )) as NotificationDoc & { _id: ObjectId };
    if (doc) notifications.set(`desk:${deskSlug}`, doc);
  }

  // ── Global preference gates (batched loads, same gates as campaigns) ────
  const keys = [...recipients.values()].map((r) =>
    r.userId ? prefKeyForUser(r.userId) : prefKeyForAnon(r.anonId!),
  );
  const prefDocs = new Map<string, NotificationPreferenceDoc>();
  for (const doc of await collections.notificationPreferences.find({ _id: { $in: keys } }).toArray()) {
    prefDocs.set(String(doc._id), doc as NotificationPreferenceDoc);
  }
  const prefOf = (r: Recipient) => {
    const key = r.userId ? prefKeyForUser(r.userId) : prefKeyForAnon(r.anonId!);
    return prefDocs.get(key) ?? defaultPreferences(key);
  };
  const { pushDailyLimit: defaultPushCap } = await getNotifySettings();

  // Daily-push usage per recipient, one grouped query — powers both the
  // reader's own cap and the admin author-notification limit.
  const since = new Date(now.getTime() - DAY);
  const userIds = [...recipients.values()].flatMap((r) => (r.userId ? [r.userId] : []));
  const anonIds = [...recipients.values()].flatMap((r) => (r.anonId ? [r.anonId] : []));
  const usageRows = await collections.notificationDeliveryLogs
    .aggregate<{ _id: string; total: number; authorN: number }>([
      {
        $match: {
          channel: "WEB_PUSH",
          status: { $in: ["ACCEPTED", "DEVICE_RECEIVED"] },
          sentAt: { $gte: since },
          $or: [{ userId: { $in: userIds } }, { anonId: { $in: anonIds } }],
        },
      },
      {
        $group: {
          _id: { $ifNull: ["$anonId", { $concat: ["u:", { $toString: "$userId" }] }] },
          total: { $sum: 1 },
          authorN: { $sum: { $cond: [{ $regexMatch: { input: "$dedupeKey", regex: "^f:" } }, 1, 0] } },
        },
      },
    ])
    .toArray();
  const usage = new Map(usageRows.map((row) => [row._id, row]));

  // ── In-app inbox rows ───────────────────────────────────────────────────
  const notifFor = (r: Recipient) =>
    r.kind === "author" && r.authorSlug ? notifications.get(`author:${r.authorSlug}`) : notifications.get(`desk:${deskSlug}`);

  const inboxWrites = [];
  for (const r of recipients.values()) {
    const notification = notifFor(r);
    if (!notification || !r.inApp) continue;
    const pref = prefOf(r);
    if (!categoryAllows(pref, NOTIFY_TYPE, "IN_APP")) continue;
    inboxWrites.push({
      updateOne: {
        filter: { ...(r.userId ? { userId: r.userId } : { anonId: r.anonId }), notificationId: notification._id },
        update: {
          $setOnInsert: {
            ...(r.userId ? { userId: r.userId } : { anonId: r.anonId }),
            notificationId: notification._id,
            createdAt: now,
          },
        },
        upsert: true,
      },
    });
  }
  if (inboxWrites.length) {
    await collections.userNotifications.bulkWrite(inboxWrites, { ordered: false });
  }

  // ── Web Push queue ──────────────────────────────────────────────────────
  let pushQueued = 0;
  const eligiblePush = [...recipients.values()].filter((r) => {
    const notification = notifFor(r);
    if (!notification || !r.push) return false;
    const pref = prefOf(r);
    if (!categoryAllows(pref, NOTIFY_TYPE, "WEB_PUSH")) return false;
    if (!frequencyAllows(pref, NOTIFY_TYPE, PRIORITY)) return false;
    const used = usage.get(keyFor(r.userId, r.anonId));
    const cap = pref.pushDailyLimit ?? defaultPushCap;
    if (cap > 0 && (used?.total ?? 0) >= cap) return false;
    if (r.kind === "author" && settings.authorPushDailyLimit > 0 && (used?.authorN ?? 0) >= settings.authorPushDailyLimit) {
      return false;
    }
    return true;
  });
  if (eligiblePush.length) {
    const subs = await collections.pushSubscriptions
      .find({
        status: "active",
        $or: [{ userId: { $in: userIds } }, { anonId: { $in: anonIds } }],
      })
      .toArray();
    const recipientByKey = new Map(eligiblePush.map((r) => [keyFor(r.userId, r.anonId), r]));
    const logWrites = [];
    for (const sub of subs) {
      const recipient = recipientByKey.get(keyFor(sub.userId ?? undefined, sub.anonId));
      const notification = recipient && notifFor(recipient);
      if (!recipient || !notification) continue;
      const pref = prefOf(recipient);
      const delay = quietHoursDelayMs(pref, now);
      logWrites.push({
        updateOne: {
          filter: { dedupeKey: `f:${String(notification._id)}:${String(sub._id)}` },
          update: {
            $setOnInsert: {
              dedupeKey: `f:${String(notification._id)}:${String(sub._id)}`,
              notificationId: notification._id,
              ...(sub.userId ? { userId: sub.userId } : {}),
              anonId: sub.anonId,
              subscriptionId: sub._id,
              channel: "WEB_PUSH" as const,
              status: "QUEUED" as const,
              attempts: 0,
              scheduledAt: new Date(now.getTime() + delay),
              createdAt: now,
              updatedAt: now,
            },
          },
          upsert: true,
        },
      });
    }
    if (logWrites.length) {
      const result = await collections.notificationDeliveryLogs.bulkWrite(logWrites, { ordered: false });
      pushQueued = result.upsertedCount;
    }
  }

  await markDone();
  return { ok: true, recipients: recipients.size, skipped: `push:${pushQueued}` };
}
