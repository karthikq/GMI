// Notification domain types — shared by the reader inbox, the delivery
// engine, the admin centre and every API route. Mongo document shapes live
// here too so the collections in lib/db.ts stay typed.
import type { Document, ObjectId } from "mongodb";

export const NOTIFICATION_TYPES = [
  "BREAKING_NEWS",
  "ARTICLE",
  "ARTICLE_ROUNDUP",
  "DESK_UPDATE",
  "TRENDING",
  "RECOMMENDED",
  "LIVE_COVERAGE",
  "MARKET_UPDATE",
  "NEWSLETTER",
  "BOOKMARKED_ARTICLE_UPDATE",
  "EDITORIAL_PICK",
  "PREMIUM_CONTENT",
  "ANNOUNCEMENT",
  "SUBSCRIPTION",
  "PROMOTIONAL",
  "SYSTEM",
  "ARTICLE_COMMENT",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const CHANNELS = ["IN_APP", "WEB_PUSH"] as const;
export type Channel = (typeof CHANNELS)[number];

export function shouldCreateInAppInboxEntry(
  channels: readonly Channel[],
  hasActivePushSubscription: boolean,
): boolean {
  return (
    channels.includes("IN_APP") ||
    (channels.includes("WEB_PUSH") && !hasActivePushSubscription)
  );
}

export const CAMPAIGN_STATUSES = [
  "DRAFT",
  "PENDING_APPROVAL",
  "SCHEDULED",
  "QUEUED",
  "PROCESSING",
  "COMPLETED",
  "PARTIAL_FAILURE",
  "FAILED",
  "CANCELLED",
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const DELIVERY_STATUSES = [
  "QUEUED",
  "PROCESSING",
  "ACCEPTED",
  "DEVICE_RECEIVED",
  "FAILED",
  "EXPIRED",
  "SKIPPED",
  "CANCELLED",
  "UNKNOWN",
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

// Preference categories the reader can toggle independently, per channel.
export const PREF_CATEGORIES = [
  "breaking",
  "morningBriefing",
  "eveningRoundup",
  "deskUpdates",
  "trending",
  "recommended",
  "markets",
  "newsletters",
  "bookmarkUpdates",
  "editorialPicks",
  "announcements",
  "promotional",
] as const;
export type PrefCategory = (typeof PREF_CATEGORIES)[number];

// Which preference category governs each notification type. `null` means
// essential (account/security notices) — always delivered, never marketing.
export const TYPE_TO_PREF: Record<NotificationType, PrefCategory | null> = {
  BREAKING_NEWS: "breaking",
  ARTICLE: "deskUpdates",
  ARTICLE_ROUNDUP: "morningBriefing",
  DESK_UPDATE: "deskUpdates",
  TRENDING: "trending",
  RECOMMENDED: "recommended",
  LIVE_COVERAGE: "breaking",
  MARKET_UPDATE: "markets",
  NEWSLETTER: "newsletters",
  BOOKMARKED_ARTICLE_UPDATE: "bookmarkUpdates",
  EDITORIAL_PICK: "editorialPicks",
  PREMIUM_CONTENT: "recommended",
  ANNOUNCEMENT: "announcements",
  SUBSCRIPTION: null,
  PROMOTIONAL: "promotional",
  SYSTEM: null,
  ARTICLE_COMMENT: null,
};

export const FREQUENCY_MODES = ["essential", "balanced", "frequent"] as const;
export type FrequencyMode = (typeof FREQUENCY_MODES)[number];

// ── Audience ───────────────────────────────────────────────────────────────

export const AUDIENCE_KINDS = [
  "all-push",
  "all-users",
  "anonymous",
  "authenticated",
  "free",
  "premium",
  "desks",
  "newsletter",
  "users",
  "active",
  "inactive",
  "test",
] as const;
export type AudienceKind = (typeof AUDIENCE_KINDS)[number];

export type AudienceSpec = {
  kind: AudienceKind;
  desks?: string[]; // desk/subsection slugs for kind "desks"
  letterId?: string; // newsletter template id for kind "newsletter"
  userIds?: string[]; // explicit account ids for kind "users"
  emails?: string[]; // explicit account emails for kind "users"
  days?: number; // activity window for "active" / "inactive"
};

// ── Mongo documents ────────────────────────────────────────────────────────

export type NotificationDoc = Document & {
  type: NotificationType;
  priority: Priority;
  title: string;
  body: string;
  image?: string;
  icon?: string;
  badge?: string;
  url: string;
  articleSlug?: string;
  articleSlugs?: string[];
  desk?: string;
  subsection?: string;
  tag?: string;
  meta?: Record<string, unknown>;
  expiresAt?: Date;
  createdAt: Date;
  campaignId?: ObjectId;
  recipientId?: ObjectId;
  articleId?: ObjectId;
  articleTitle?: string;
  isGrouped?: boolean;
  groupKey?: string;
  commentCount?: number;
  uniqueActorCount?: number;
  recentActors?: { userId: ObjectId; displayName: string; avatar: string | null }[];
  latestCommentId?: ObjectId;
  latestCommentExcerpt?: string;
  latestActorId?: ObjectId;
  version?: number;
  deliveryChannel?: "notification_center";
  read?: boolean;
  readAt?: Date | null;
  updatedAt?: Date;
  lastActivityAt?: Date;
  hidden?: boolean;
};

export type CampaignStats = {
  planned: number;
  inapp: number;
  push: number;
  pushAccepted: number;
  deviceReceived: number;
  pushFailed: number;
  inappRead: number;
  clicked: number;
  expired: number;
};

export type NotificationCampaignDoc = Document & {
  name: string;
  type: NotificationType;
  priority: Priority;
  content: { title: string; body: string; image?: string; url: string };
  audience: AudienceSpec;
  channels: Channel[];
  expiresAt?: Date;
  sendAt?: Date;
  timeZone: string;
  status: CampaignStatus;
  source: "manual" | "rule" | "article";
  ruleId?: string;
  articleSlug?: string;
  articleSlugs?: string[];
  desk?: string;
  meta?: Record<string, unknown>;
  refId?: string; // generic dedupe handle (e.g. newsletter edition id)
  createdBy: { id: string; email?: string; name: string };
  approvedBy?: { id: string; email?: string; at: Date };
  stats: CampaignStats;
  testMode?: boolean;
  sentAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
  cancelReason?: string;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
};

export type UserNotificationDoc = Document & {
  userId?: ObjectId; // signed-in inbox
  anonId?: string; // anonymous-install inbox (anonymous push subscribers)
  notificationId: ObjectId;
  campaignId?: ObjectId;
  createdAt: Date;
  readAt?: Date;
  clickedAt?: Date;
  dismissedAt?: Date;
};

// Written by the Express push service; the app only claims/unclaims the
// account link. Endpoint + encryption keys never leave these documents.
export type PushSubscriptionDoc = Document & {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  claimTokenHash?: string;
  anonId: string;
  userId?: ObjectId | null;
  device?: { browser?: string; os?: string; formFactor?: string };
  ua?: string;
  status: "active" | "expired" | "deactivated";
  createdAt: Date;
  lastSeenAt?: Date;
  lastSuccessAt?: Date;
  deactivatedAt?: Date;
};

export type CategoryPref = { inapp: boolean; push: boolean };

export type NotificationPreferenceDoc = Document & {
  _id: string; // `user:<ObjectId>` or `anon:<installId>`
  channels: { inapp: boolean; push: boolean };
  categories: Record<PrefCategory, CategoryPref>;
  desks: string[];
  frequency: FrequencyMode;
  quietHours: { enabled: boolean; start: string; end: string; timeZone: string };
  pushDailyLimit: number;
  articleComments: boolean;
  articleCommentsExplicit?: boolean;
  commentReplies: boolean;
  updatedAt: Date;
};

export type ArticleCommentNotificationEventDoc = Document & {
  recipientId: ObjectId;
  notificationId: ObjectId;
  articleId: ObjectId;
  commentId: ObjectId;
  actorId: ObjectId;
  type: "ARTICLE_COMMENT";
  displayName: string;
  avatar: string | null;
  createdAt: Date;
  visible: boolean;
};

export type ArticleCommentNotificationActorDoc = Document & {
  notificationId: ObjectId;
  actorId: ObjectId;
  displayName: string;
  avatar: string | null;
  lastActivityAt: Date;
};

export type NotificationDeliveryLogDoc = Document & {
  campaignId?: ObjectId;
  notificationId: ObjectId;
  userId?: ObjectId;
  anonId?: string;
  subscriptionId: ObjectId;
  channel: "WEB_PUSH";
  status: DeliveryStatus;
  attempts: number;
  responseCode?: number;
  error?: string;
  dedupeKey: string; // campaignId|notificationId + subscriptionId — idempotent fan-out
  leaseOwner?: string;
  leaseExpiresAt?: Date;
  nextRetryAt?: Date;
  scheduledAt: Date;
  sentAt?: Date;
  receivedAt?: Date;
  clickedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
};

export const RULE_KINDS = [
  "morningBriefing",
  "eveningRoundup",
  "deskDigest",
  "trending",
  "marketsClose",
  "weekendReads",
  "newsletterReady",
  "bookmarkUpdate",
  "subscriptionExpiry",
] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

export type NotificationRuleDoc = Document & {
  kind: RuleKind;
  name: string;
  description: string;
  enabled: boolean;
  schedule: { kind: "daily" | "weekdays" | "weekly" | "trading" | "event"; dayOfWeek?: number; time: string; timeZone: string };
  channels: Channel[];
  priority: Priority;
  audience?: AudienceSpec; // resolved server-side; defaults to all opted-in push
  audienceDesks?: string[]; // restrict desk-scoped rules to these desks
  config: {
    minArticles: number;
    maxArticles: number;
    windowHours: number;
    minReads?: number;
    respectQuietHours: boolean;
    expiresAfterHours: number;
    reminded?: Record<string, string>; // userId -> period key (dedupe reminders)
  };
  lastRunAt?: Date;
  nextRunAt?: Date;
  lastResult?: string;
  createdAt: Date;
  updatedAt: Date;
};

export type NotificationTemplateDoc = Document & {
  name: string;
  type: NotificationType;
  title: string;
  body: string;
  image?: string;
  url?: string;
  createdAt: Date;
  updatedAt: Date;
};

export type NotificationJobDoc = Document & {
  kind: "deliver-campaign" | "run-rule" | "article-notify" | "article-comment" | "article-comment-reconcile" | "article-audio";
  idempotencyKey: string; // unique — prevents duplicate delivery jobs
  runAt: Date;
  status: "QUEUED" | "PROCESSING" | "DONE" | "FAILED" | "CANCELLED";
  payload: { campaignId?: ObjectId; ruleId?: string; slug?: string; commentId?: ObjectId };
  attempts: number;
  nextRetryAt?: Date;
  leaseOwner?: string;
  leaseExpiresAt?: Date;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
  finishedAt?: Date;
};

export type NotificationRunDoc = Document & {
  trigger: "cron" | "manual";
  workerId: string;
  startedAt: Date;
  finishedAt?: Date;
  jobsDone: number;
  jobsFailed: number;
  pushSent: number;
  pushFailed: number;
  errors: string[];
};

// ── API payloads ───────────────────────────────────────────────────────────

// The payload pushed through the Web Push protocol — deliberately small:
// no personal data, no premium content, just enough to render + route.
export type PushPayload = {
  n: string; // notification id
  c?: string; // campaign id
  t: NotificationType;
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  image?: string;
  url: string;
  p: Priority;
  ts: number;
  tag?: string;
  exp?: number; // epoch seconds — SW hides stale pushes
};

// The "Notify Readers" panel stored on an article — the durable record that
// turns a publish into exactly one campaign, even across edits and
// scheduled-publish delays.
export type NotifyOnPublish = {
  enabled: boolean;
  title?: string;
  body?: string;
  image?: string;
  audience: AudienceSpec;
  channels: Channel[];
  breaking?: boolean;
};
