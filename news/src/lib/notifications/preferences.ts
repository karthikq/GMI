// Reader notification preferences: defaults, resolution, and the per-send
// gates (category toggles, frequency mode, quiet hours, daily push cap).
import { ObjectId } from "mongodb";
import { collections, connect } from "../db";
import { localParts, timeZoneOrDefault, TIME_RE } from "../scheduler";
import { resolveArticleCommentPreference } from "./articleCommentPreferences";
import {
  PREF_CATEGORIES,
  TYPE_TO_PREF,
  type CategoryPref,
  type FrequencyMode,
  type NotificationPreferenceDoc,
  type NotificationType,
  type PrefCategory,
  type Priority,
} from "./types";

export const DEFAULT_TIME_ZONE = "Asia/Kolkata";
export const DEFAULT_PUSH_DAILY_LIMIT = 3;

// Everything is on except promotional, which is never auto-enabled.
const defaultCategory = (on: boolean): CategoryPref => ({ inapp: on, push: on });

export function defaultPreferences(id: string): NotificationPreferenceDoc {
  return {
    _id: id,
    channels: { inapp: true, push: true },
    categories: Object.fromEntries(
      PREF_CATEGORIES.map((category) => [
        category,
        defaultCategory(category !== "promotional"),
      ]),
    ) as Record<PrefCategory, CategoryPref>,
    desks: [],
    frequency: "balanced",
    quietHours: { enabled: true, start: "22:00", end: "07:00", timeZone: DEFAULT_TIME_ZONE },
    pushDailyLimit: DEFAULT_PUSH_DAILY_LIMIT,
    articleComments: true,
    articleCommentsExplicit: false,
    commentReplies: true,
    updatedAt: new Date(),
  };
}

export const prefKeyForUser = (userId: string | ObjectId) => `user:${String(userId)}`;
export const prefKeyForAnon = (installId: string) => `anon:${installId}`;

export async function getPreferences(key: string): Promise<NotificationPreferenceDoc> {
  await connect();
  const doc = await collections.notificationPreferences.findOne({ _id: key });
  if (!doc) return defaultPreferences(key);
  // Merge over defaults so categories added later get a sane value on read.
  const base = defaultPreferences(key);
  return {
    ...base,
    ...doc,
    channels: { ...base.channels, ...(doc.channels ?? {}) },
    categories: { ...base.categories, ...(doc.categories ?? {}) },
    quietHours: { ...base.quietHours, ...(doc.quietHours ?? {}) },
    desks: Array.isArray(doc.desks) ? doc.desks : [],
    articleComments: resolveArticleCommentPreference(
      doc.articleComments,
      doc.articleCommentsExplicit,
    ),
    articleCommentsExplicit: doc.articleCommentsExplicit === true,
    commentReplies: typeof doc.commentReplies === "boolean" ? doc.commentReplies : base.commentReplies,
  };
}

// Validates and persists a preference update. Unknown keys are dropped.
export async function savePreferences(
  key: string,
  input: Record<string, unknown>,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  const current = await getPreferences(key);
  const next: NotificationPreferenceDoc = { ...current, _id: key, updatedAt: new Date() };

  if (input.channels && typeof input.channels === "object") {
    const channels = input.channels as Record<string, unknown>;
    if (typeof channels.inapp === "boolean") next.channels.inapp = channels.inapp;
    if (typeof channels.push === "boolean") next.channels.push = channels.push;
  }
  const LEGACY_ALIASES: Record<string, PrefCategory> = {
    briefing: "morningBriefing",
    roundup: "eveningRoundup",
    desks: "deskUpdates",
    bookmarks: "bookmarkUpdates",
    editorial: "editorialPicks",
  };

  if (input.categories && typeof input.categories === "object") {
    for (const [rawCategory, value] of Object.entries(input.categories)) {
      const category = (LEGACY_ALIASES[rawCategory] ?? rawCategory) as PrefCategory;
      if (!PREF_CATEGORIES.includes(category)) continue;
      const cat = category;
      const v = value as Record<string, unknown>;
      next.categories[cat] = {
        inapp: typeof v.inapp === "boolean" ? v.inapp : next.categories[cat].inapp,
        push: typeof v.push === "boolean" ? v.push : next.categories[cat].push,
      };
    }
  }
  if (Array.isArray(input.desks)) {
    next.desks = input.desks.map(String).filter(Boolean).slice(0, 60);
  }
  if (typeof input.frequency === "string" && ["essential", "balanced", "frequent"].includes(input.frequency)) {
    next.frequency = input.frequency as FrequencyMode;
  }
  if (input.quietHours && typeof input.quietHours === "object") {
    const q = input.quietHours as Record<string, unknown>;
    if (typeof q.enabled === "boolean") next.quietHours.enabled = q.enabled;
    if (typeof q.start === "string" && TIME_RE.test(q.start)) next.quietHours.start = q.start;
    if (typeof q.end === "string" && TIME_RE.test(q.end)) next.quietHours.end = q.end;
    if (typeof q.timeZone === "string" && q.timeZone.trim()) {
      next.quietHours.timeZone = timeZoneOrDefault(q.timeZone);
    }
  }
  if (typeof input.pushDailyLimit === "number") {
    next.pushDailyLimit = Math.min(Math.max(Math.trunc(input.pushDailyLimit), 0), 50);
  }
  if (typeof input.articleComments === "boolean") {
    next.articleComments = input.articleComments;
    next.articleCommentsExplicit = true;
  }
  if (typeof input.commentReplies === "boolean") {
    next.commentReplies = input.commentReplies;
  }

  await collections.notificationPreferences.updateOne(
    { _id: key },
    { $set: next },
    { upsert: true },
  );
  return { ok: true };
}

// ── Send-time gates ────────────────────────────────────────────────────────

// Whether a notification type is allowed for this recipient on a channel.
// Essential types (account/security) bypass marketing toggles; in-app
// channel toggle still applies so readers can mute the inbox badge.
export function categoryAllows(
  prefs: NotificationPreferenceDoc,
  type: NotificationType,
  channel: "IN_APP" | "WEB_PUSH",
): boolean {
  const pref = TYPE_TO_PREF[type];
  const on = channel === "IN_APP" ? "inapp" : "push";
  if (channel === "IN_APP" && !prefs.channels.inapp) return false;
  if (channel === "WEB_PUSH" && !prefs.channels.push) return false;
  if (pref === null) return true; // essential notices
  return prefs.categories[pref]?.[on] ?? true;
}

// Frequency modes: "essential" keeps only urgent pushes and account notices,
// "balanced" drops low-priority marketing pushes, "frequent" sends all.
export function frequencyAllows(
  prefs: NotificationPreferenceDoc,
  type: NotificationType,
  priority: Priority,
): boolean {
  if (TYPE_TO_PREF[type] === null) return true;
  if (prefs.frequency === "frequent") return true;
  if (prefs.frequency === "essential") {
    return priority === "URGENT";
  }
  // balanced
  if (type === "PROMOTIONAL" && priority !== "URGENT") return false;
  return priority !== "LOW";
}

// Minutes until local quiet hours end, or 0 when not inside quiet hours.
// Quiet hours defer non-urgent pushes; in-app rows still arrive immediately.
export function quietHoursDelayMs(prefs: NotificationPreferenceDoc, now: Date): number {
  const q = prefs.quietHours;
  if (!q.enabled || !TIME_RE.test(q.start) || !TIME_RE.test(q.end)) return 0;
  const zone = timeZoneOrDefault(q.timeZone);
  const { time } = localParts(zone, now);
  const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
  const start = toMin(q.start);
  const end = toMin(q.end);
  const cur = toMin(time);
  if (start === end) return 0;
  const inWindow = start < end ? cur >= start && cur < end : cur >= start || cur < end;
  if (!inWindow) return 0;
  // Minutes from cur to end along the clock face.
  const delayMin = (end - cur + 1440) % 1440;
  return delayMin * 60_000;
}

// Rolling 24h cap on ordinary pushes per recipient (default 3/day).
export async function pushCapReached(
  prefKey: string,
  userId: ObjectId | undefined,
  anonId: string | undefined,
  limit: number,
  now: Date,
): Promise<boolean> {
  if (limit <= 0) return false; // 0 = unlimited
  const since = new Date(now.getTime() - 24 * 3_600_000);
  const filter: Record<string, unknown> = {
    channel: "WEB_PUSH",
    status: { $in: ["ACCEPTED", "DEVICE_RECEIVED"] },
    sentAt: { $gte: since },
  };
  if (userId) filter.userId = userId;
  else if (anonId) filter.anonId = anonId;
  else return false;
  const count = await collections.notificationDeliveryLogs.countDocuments(filter);
  void prefKey;
  return count >= limit;
}
