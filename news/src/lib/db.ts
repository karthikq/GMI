import type { Collection, Document, ObjectId } from "mongodb";
import { io } from "next/cache";
import { client, connectMongo, db } from "./mongodb";
import { sections, subsections } from "./data";
import { defaultSubsectionGroup, NAV_GROUPS, PRIMARY_NAV_SLUGS } from "./taxonomy";
import {
  defaultSectionConfig,
  type CollectionsConfig,
  type LayoutBlock,
  type SportsExploreConfig,
} from "./layouts";
import type {
  ArticleCommentNotificationActorDoc,
  ArticleCommentNotificationEventDoc,
  NotificationCampaignDoc,
  NotificationDeliveryLogDoc,
  NotificationDoc,
  NotificationJobDoc,
  NotificationPreferenceDoc,
  NotificationRuleDoc,
  NotificationRunDoc,
  NotificationTemplateDoc,
  PushSubscriptionDoc,
  UserNotificationDoc,
} from "./notifications/types";
import type { SportsMatch, SportsConfig, ProviderName, Sport } from "./sports/types";
import type { AuthorProfileFields } from "./authorBeats";

// The shared client/pool lives in ./mongodb — re-exported here so existing
// imports keep working.
export { client, db };

// Older documents may predate `letters`; readers guard accordingly.
export type SubscriberDoc = {
  email: string;
  subscribedAt: Date;
  letters: string[];
  // Per-letter email format picks, keyed by letter id.
  letterFormats?: Record<string, string>;
  // Per-letter delivery time overrides the reader picked, keyed by letter id.
  letterTimes?: Record<string, string>;
  // One global delivery time ("HH:MM") applied to every letter — when set it
  // wins over letterTimes and the template default.
  sendTime?: string;
  // Last local date (YYYY-MM-DD) each letter was delivered — dedupes the cron run.
  letterLastSent?: Record<string, string>;
  // Successful Morning Briefing sends counted toward the five-issue free limit.
  briefingFreeIssueCount?: number;
  briefingFreeIssueReservation?: {
    deliveryId: string;
    issueNumber: number;
    reservedAt: Date;
  };
  // IANA zone the reader's letterTimes are expressed in (captured at pick time).
  timeZone?: string;
};

// One row per newsletter email the app attempted, written after every send so
// the admin dashboard can tell "sent" from "never went out" per reader.
export type DeliveryDoc = {
  email: string;
  letter: string;
  kind: "confirm" | "issue";
  status: "sent" | "skipped" | "failed";
  sentAt: Date;
};

// Categories are stored in the `sections` collection: a document with no
// `parent` is a main section, one with `parent` set to a section's _id is a
// subsection. A subsection may also carry `parentSub` — the _id of a sibling
// subsection that aggregates it (South Cinema → the four southern cinemas,
// a World region → its member countries).
export type CategoryDoc = Document & {
  name: string;
  slug: string;
  blurb: string;
  parent?: ObjectId | null;
  // Aggregating subsection this child rolls up to (subsection docs only).
  parentSub?: ObjectId | null;
  // Landing-page grouping: "topics" | "states" | "countries" | "regions" |
  // "cinema" — absent means topics.
  group?: string;
  order: number;
  // Header nav ordering — falls back to `order` when unset so pre-upgrade
  // docs keep working.
  navOrder?: number;
  active?: boolean;
  showInNav?: boolean;
  showInMegaMenu?: boolean;
  showOnHomepage?: boolean;
  showInFooter?: boolean;
  // Eligible for newsletter subscription surfaces.
  newsletter?: boolean;
  icon?: string;
  featured?: boolean;
  // Soft-deleted: hidden from every public and admin list but kept so stored
  // references (articles, newsletters, URLs) never dangle.
  archived?: boolean;
  seoTitle?: string;
  seoDescription?: string;
  createdAt?: Date;
  updatedAt?: Date;
};

// An editorial series a story can be filed under ("The 2026 Vote", "Monsoon
// Audit") — referenced by articles.seriesId, surfaced on the article page.
export type SeriesDoc = Document & {
  slug: string;
  name: string;
  description?: string;
  active?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
};

// Admin-managed locations extend the built-in catalogue in lib/locations.ts.
// Ids are stable slugs ("city-hubballi"); `parentId` is a state/UT or country
// id from the same id space.
export type LocationDoc = Document & {
  locId: string;
  name: string;
  kind: "country" | "region" | "state" | "ut" | "city" | "district";
  parentId?: string;
  active?: boolean;
  order?: number;
  createdAt?: Date;
  updatedAt?: Date;
};

// ── Newsletter delivery centre ─────────────────────────────────────────────
// Durable scheduling: templates → editions → per-recipient deliveries, driven
// by an external trigger hitting /api/cron/deliver. Everything is keyed so a
// server restart, a missed window, or a duplicate run can never lose or
// double-send a newsletter.

export type LetterTemplateDoc = Document & {
  id: string; // stable public id — subscribers' letters[] references this
  name: string;
  description: string;
  cadence: string;
  schedule: { kind: string; dayOfWeek?: number; time: string; timeZone: string };
  topics: string[];
  deskSlug?: string;
  articleCount: number; // target stories per edition (5–15, default 7)
  formats: string[]; // current-format ids; legacy ids normalise at read time
  defaultFormat?: string; // format used when a subscriber never picked one
  premium: boolean;
  active: boolean;
  onEmpty: "skip" | "send-with-fallback" | "hold";
  minArticles: number;
  // Article-selection config (windows, desk fallback, premium, resend gap)
  // and optional content blocks — see letterTemplates.ts for the shape.
  selection?: Record<string, unknown>;
  content?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
};

// One generated issue per template per period (a local date, an ISO week, or
// an explicit event key). The article picks are frozen at generation so a
// manual retry later resends THIS edition, not whatever is newest then.
export type LetterEditionDoc = Document & {
  templateId: string;
  periodKey: string; // "2026-11-27" | "2026-W48" | "event-<slug>"
  editionDate: string; // display label, e.g. "FRI, NOV 27, 2026"
  subject: string;
  articleSlugs: string[];
  articleCount: number;
  schedule: { kind: string; dayOfWeek?: number; time: string; timeZone: string };
  scheduledAt: Date; // template-level send instant (UTC)
  status: "ready" | "skipped" | "empty" | "hold";
  skipReason?: string;
  // True when the picker couldn't reach the minimum five unique stories —
  // surfaced in the admin dashboard for manual review.
  insufficient?: boolean;
  createdAt: Date;
};

// A reader's answer to a newsletter poll or quiz — written by /engage pages
// the Reader's Edition format links to.
export type EngagementDoc = Document & {
  kind: "poll" | "quiz";
  letterId: string;
  question: string;
  option: number;
  label: string;
  correct?: boolean;
  email?: string;
  at: Date;
};

export type DeliveryStatus =
  | "SCHEDULED"
  | "QUEUED"
  | "PROCESSING"
  | "SENT"
  | "DELIVERED"
  | "FAILED"
  | "MISSED"
  | "DELAYED"
  | "BOUNCED"
  | "SKIPPED"
  | "SUPPRESSED"
  | "CANCELLED"
  | "UNKNOWN";

export type LetterDeliveryDoc = Document & {
  templateId: string;
  editionId: ObjectId;
  subscriberId?: ObjectId;
  userId?: ObjectId;
  email: string;
  name?: string;
  format: string;
  scheduledAt: Date; // recipient-effective send instant (their time, their zone)
  sentAt?: Date;
  sendStartedAt?: Date;
  deliveredAt?: Date;
  status: DeliveryStatus;
  providerMessageId?: string;
  lastOpenedAt?: Date;
  lastClickedAt?: Date;
  attempts: number;
  lastAttemptAt?: Date;
  nextRetryAt?: Date;
  leaseOwner?: string;
  leaseExpiresAt?: Date;
  providerCode?: string;
  failReason?: string;
  skipReason?: string;
  source: "automatic" | "manual";
  createdAt: Date;
  updatedAt: Date;
};

export type DeliveryAttemptDoc = Document & {
  deliveryId: ObjectId;
  at: Date;
  by: "scheduler" | "admin" | "webhook";
  userId?: string;
  outcome: "claim" | "sent" | "failed" | "skipped" | "retry-scheduled" | "event" | "suppressed";
  detail?: string;
  providerStatus?: number;
  providerMessageId?: string;
};

export type WebhookEventDoc = Document & {
  provider: string;
  eventId: string; // messageId + event + ts — dedupe key
  event: string;
  messageId?: string;
  email?: string;
  tsEvent?: number;
  payload: unknown;
  receivedAt: Date;
  processedAt?: Date;
  deliveryId?: ObjectId;
  result?: string;
};

export type SchedulerRunDoc = Document & {
  trigger: "cron" | "manual" | "reconcile";
  workerId: string;
  startedAt: Date;
  finishedAt?: Date;
  durationMs?: number;
  status?: "ok" | "error";
  plannedEditions: number;
  queued: number;
  claimed: number;
  sent: number;
  failed: number;
  skipped: number;
  missedMarked: number;
  errors: string[];
};

// Singleton document (_id "scheduler") — heartbeat + last good tick.
export type SchedulerStateDoc = Document & {
  _id: string;
  heartbeatAt: Date;
  lastSuccessfulHeartbeatAt?: Date;
  runningUntil?: Date;
  runningBy?: string;
  runningWorkerId?: string;
  lastRunStartedAt?: Date;
  lastRunFinishedAt?: Date;
  lastRunStatus?: "ok" | "error";
  lastRunId?: ObjectId;
  lastRunDurationMs?: number;
  lastRunTrigger?: "cron" | "manual" | "reconcile";
  timeZone: string;
};

// Permanent and provider-driven opt-outs: hard bounces, complaints and
// one-click unsubscribes land here and are re-checked at send time.
export type SuppressionDoc = Document & {
  email: string;
  reason: "bounce" | "complaint" | "unsubscribe" | "blocked" | "invalid";
  detail?: string;
  createdAt: Date;
};

export type ContactMessageDoc = Document & {
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  ip?: string;
  // Brevo delivery outcome — "pending" until the inbox send resolves.
  delivery: "sent" | "failed" | "skipped" | "ambiguous" | "pending";
  createdAt: Date;
};

export type NewsroomInvitationStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "expired"
  | "revoked";

export type NewsroomInvitationDoc = Document & {
  email: string;
  role: "admin" | "editor" | "journalist";
  tokenHash: string;
  invitedBy: ObjectId;
  status: NewsroomInvitationStatus;
  emailDeliveryStatus: "pending" | "sending" | "sent" | "failed";
  createdAt: Date;
  expiresAt: Date;
  acceptedAt?: Date;
  acceptedBy?: ObjectId;
  declinedAt?: Date;
  revokedAt?: Date;
  lastSentAt?: Date;
  resendCount: number;
  personalMessage?: string;
};

export type InvitationRateLimitDoc = Document & {
  bucket: string;
  windowStart: Date;
  count: number;
  expiresAt: Date;
};

export type AuditDoc = Document & {
  userId?: string;
  userEmail?: string;
  action: string;
  target: string;
  detail?: string;
  at: Date;
};

export type AdminAuditLogDoc = Document & {
  actorId: string;
  actorName: string;
  actorRole?: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: Record<string, string | number | boolean | null>;
  createdAt: Date;
};

// ── Premium Plus ───────────────────────────────────────────────────────────
// Generated article audio. One row per article — regenerated in place.
export type ArticleAudioDoc = Document & {
  slug: string;
  status: "pending" | "processing" | "ready" | "failed";
  // sha256 of the extracted narration text — regenerating only happens when
  // the article text actually changed.
  textHash: string;
  // True when the stored audio was made from an older version of the story.
  stale?: boolean;
  storage: "cloudinary" | "mongo" | "external";
  // Cloudinary delivery details when storage is "cloudinary".
  publicId?: string;
  url?: string;
  // Raw bytes when storage is "mongo" (dev/small installs).
  bytes?: unknown;
  format?: string;
  voice?: string;
  language?: string;
  chars?: number;
  durationSec?: number;
  estCostUsd?: number;
  error?: string;
  attempts?: number;
  requestedBy?: string;
  createdAt: Date;
  updatedAt: Date;
  generatedAt?: Date;
};

// Per-reader listening progress — powers "recently listened" and
// "continue listening" on the Premium Plus dashboard.
export type ListenDoc = Document & {
  userId: ObjectId;
  slug: string;
  positionSec: number;
  durationSec: number;
  listenedAt: Date;
};

// Curated archive collections — either a hand-picked slug list ("curated")
// or a calendar rule ("on-this-day") resolved at read time.
export type ArchiveCollectionDoc = Document & {
  slug: string;
  name: string;
  description?: string;
  kind: "curated" | "on-this-day";
  // Curated: explicit story slugs in display order.
  slugs?: string[];
  // On This Day: articles whose published month/day match (prior years).
  month?: number;
  day?: number;
  premiumOnly: boolean;
  active: boolean;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
};

// ── Editorial approval workflow ────────────────────────────────────────────
// The articles document carries a `review` block with the current state (see
// StoredArticle.review in queries.ts and the state machine in review.ts).
// These two collections hold what must never be mutated: one frozen revision
// per submission, and one event per decision.

export type RevisionStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "changes_requested"
  | "approved"
  | "rejected"
  | "withdrawn"
  | "superseded";

// A frozen copy of the story exactly as it was submitted — reviewers approve
// this revision, never the mutable article document. Edits to a live story
// land here too, so the public version stays untouched until approval.
export type ArticleRevisionDoc = Document & {
  articleId: ObjectId;
  slug: string;
  rev: number;
  status: RevisionStatus;
  content: {
    title: string;
    dek: string;
    lead: string;
    body: string[];
    author: string;
    authors?: string[];
    coAuthorSlugs?: string[];
    city: string;
    section: string;
    sectionId?: ObjectId;
    subsection?: string;
    subsectionId?: ObjectId;
    image?: string | null;
    tags: string[];
    sources: { label: string; url: string }[];
    related: string[];
    seo: { title?: string; description?: string };
    breaking: boolean;
    premium: boolean;
    pullQuote?: string | false | null;
    readMinutes: number;
    wordCount: number;
    publishAt?: Date | null;
    notifyOnPublish?: unknown;
  };
  submittedBy?: string;
  submittedAt?: Date;
  savedBy: string;
  savedAt: Date;
  checklist?: Record<string, boolean>;
  checklistBy?: string;
  checklistAt?: Date;
  reviewedBy?: string;
  reviewedAt?: Date;
  feedback?: string;
};

// Immutable audit trail — one row per editorial action. `actorRole` and the
// override flag make admin self-approvals visible forever.
export type ApprovalEventDoc = Document & {
  articleId: ObjectId;
  slug: string;
  rev: number;
  prevStatus: string;
  newStatus: string;
  action: string;
  actorId?: string;
  actorRole?: string;
  actorName?: string;
  override?: boolean;
  feedback?: string;
  note?: string;
  at: Date;
};

// One document per section (subsectionSlug null) or per subsection override —
// the editorial block program the section page renders. Documents missing
// entirely fall back to defaultSectionConfig() at read time.
export type LayoutDoc = Document & {
  sectionSlug: string;
  subsectionSlug: string | null;
  pageSlug?: "home" | "latest";
  blocks: LayoutBlock[];
  collections: CollectionsConfig;
  sportsExplore?: SportsExploreConfig;
  heroBanner?: string;
  adminCustomized?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
};

export type SportsAssetDoc = Document & {
  _id: string;
  contentType: "image/webp";
  content: Buffer;
  updatedAt: Date;
  uploadedBy: string;
};

// A reader's saved instruments — one doc per user+market slug.
export type MarketWatchDoc = Document & {
  userId: ObjectId;
  slug: string;
  createdAt: Date;
};

// A price alert set by a subscriber. Evaluated in marketData.ts whenever a
// fresh quote lands for the symbol; `triggeredAt` appears once it fires.
export type MarketAlertDoc = Document & {
  userId: ObjectId;
  slug: string;
  symbol: string;
  direction: "above" | "below" | "crosses";
  price: number;
  condition?: "above" | "below" | "crosses";
  targetPrice?: number;
  repeat?: boolean;
  cooldownMinutes?: number;
  channels?: { inApp: boolean; push: boolean; email: boolean };
  status?: "active" | "triggered" | "paused";
  lastEvaluatedPrice?: number;
  triggeredPrice?: number;
  dismissed?: boolean;
  lastPrice?: number;
  createdAt: Date;
  triggeredAt?: Date;
  updatedAt?: Date;
};

export type SportsCacheDoc = Document & {
  _id: string;
  matches: SportsMatch[];
  updatedAt: Date;
  provider: ProviderName;
};

export type ImportedSportsMatchDoc = Document & {
  _id: string;
  sport: Sport;
  provider: ProviderName;
  competitionId: string;
  season?: string;
  state: string;
  scheduledAt: Date;
  match: SportsMatch;
  manualData?: Record<string, unknown>;
  datasetHash?: string;
  updatedAt: Date;
};

export type SportsTeamDoc = Document & {
  _id: string;
  sport: Sport;
  name: string;
  source: ProviderName;
  updatedAt: Date;
};

export type SportsPlayerDoc = Document & {
  _id: string;
  sport: Sport;
  name: string;
  registryId?: string;
  updatedAt: Date;
};

export type SportsPlayerPerformanceDoc = Document & {
  _id: string;
  playerId: string;
  playerName: string;
  teamId: string;
  matchId: string;
  sport: "cricket";
  scheduledAt: Date;
  batting?: { runs: number; balls: number; fours: number; sixes: number; dismissal?: string };
  bowling?: { legalBalls: number; runs: number; wickets: number };
};

export type SportsSyncStateDoc = Document & {
  _id: string;
  lastAttemptAt?: Date;
  lastSuccessfulAt?: Date;
  status?: "running" | "success" | "error";
  importedMatches?: number;
  availableCompetitions?: string[];
  importedSeasons?: string[];
  treeSha?: string;
  datasetHashes?: Record<string, string>;
  fullImportCompletedAt?: Date;
  error?: string;
  updatedAt: Date;
};

export type SportsSettingsDoc = Document & {
  _id: string;
  value: SportsConfig;
  updatedAt?: Date;
  lastSync?: { at: Date; synchronized: number; errors: string[] };
};

export type SportsUsageDoc = Document & {
  _id: string;
  provider: ProviderName;
  date: string;
  requests: number;
};

export type SportsPredictionDoc = Document & {
  userId: ObjectId;
  userName: string;
  matchId: string;
  sport: string;
  teamId: string;
  teamName: string;
  createdAt: Date;
  correct?: boolean;
  settledAt?: Date;
};

export type SportsLockDoc = Document & {
  _id: string;
  token: string;
  leaseExpiresAt: Date;
  createdAt: Date;
};

export type AuthRateLimitDoc = Document & {
  _id: string;
  cooldownAt: Date;
  hourStartedAt: Date;
  hourCount: number;
  expiresAt: Date;
};

export type SmsUsageCounterDoc = Document & {
  _id: string;
  count: number;
  expiresAt: Date;
};

export type SmsAuthEventDoc = Document & {
  kind: "send" | "verify";
  purpose: string;
  status: "pending" | "accepted" | "failed" | "ambiguous" | "verified" | "rejected";
  providerRequestId?: string;
  deliveryStatus?: "delivered" | "failed" | "pending" | "blocked";
  amountDebited?: number;
  createdAt: Date;
};

export type PhoneAuthIdentityDoc = Document & {
  _id: string;
  userId: ObjectId;
  createdAt: Date;
};

export type PaymentDoc = Document & {
  provider?: "cashfree";
  transactionId?: string;
  providerPaymentId?: string;
  invoiceNumber?: string;
  cashfreeOrderId?: string;
  cashfreePaymentId?: string;
  userId?: ObjectId;
  planId?: string;
  planTier?: string;
  amount?: number;
  baseAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  totalAmount?: number;
  currency?: string;
  status?: string;
  verified?: boolean;
  paymentMethod?: string;
  paymentMethodDetails?: string;
  billingPeriodStart?: Date;
  billingPeriodEnd?: Date;
  retryOf?: ObjectId;
  retryGroupId?: ObjectId;
  retryRequestedAt?: Date;
  retryLockExpiresAt?: Date;
  refundAmount?: number;
  refundEventIds?: string[];
  refundedAt?: Date;
  verifiedAt?: Date;
  paidAt?: Date;
  responseHashVerifiedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
  refundStatus?: string;
};

export const collections = {
  sections: db.collection<CategoryDoc>("sections"),
  articles: db.collection("articles"),
  articleComments: db.collection("article_comments"),
  articleCommentVotes: db.collection("article_comment_votes"),
  articleCommentReports: db.collection("article_comment_reports"),
  commentSettings: db.collection<{ _id: "global"; value: Record<string, unknown>; updatedAt: Date }>("commentSettings"),
  webStories: db.collection("webStories"),
  marketWatchlist: db.collection<MarketWatchDoc>("marketWatchlist"),
  marketAlerts: db.collection<MarketAlertDoc>("marketAlerts"),
  sportsData: db.collection<SportsCacheDoc>("sportsData"),
  sportsMatches: db.collection<ImportedSportsMatchDoc>("sportsMatches"),
  sportsTeams: db.collection<SportsTeamDoc>("sportsTeams"),
  sportsPlayers: db.collection<SportsPlayerDoc>("sportsPlayers"),
  sportsPlayerPerformances: db.collection<SportsPlayerPerformanceDoc>("sportsPlayerPerformances"),
  sportsSyncStates: db.collection<SportsSyncStateDoc>("sportsSyncStates"),
  sportsSettings: db.collection<SportsSettingsDoc>("sportsSettings"),
  sportsAssets: db.collection<SportsAssetDoc>("sportsAssets"),
  sportsUsage: db.collection<SportsUsageDoc>("sportsUsage"),
  sportsPredictions: db.collection<SportsPredictionDoc>("sportsPredictions"),
  sportsLocks: db.collection<SportsLockDoc>("sportsLocks"),
  subscribers: db.collection<SubscriberDoc>("subscribers"),
  deliveries: db.collection<DeliveryDoc>("deliveries"),
  users: db.collection<Document & Partial<AuthorProfileFields>>("users"),
  payments: db.collection<PaymentDoc>("payments"),
  sessions: db.collection("sessions"),
  authTokens: db.collection("authTokens"),
  authRateLimits: db.collection<AuthRateLimitDoc>("authRateLimits"),
  phoneAuthChallenges: db.collection("phoneAuthChallenges"),
  phoneAuthIdentities: db.collection<PhoneAuthIdentityDoc>("phoneAuthIdentities"),
  smsUsageCounters: db.collection<SmsUsageCounterDoc>("smsUsageCounters"),
  smsAuthEvents: db.collection<SmsAuthEventDoc>("smsAuthEvents"),
  bookmarks: db.collection("bookmarks"),
  reads: db.collection("reads"),
  invites: db.collection<NewsroomInvitationDoc>("invites"),
  invitationRateLimits: db.collection<InvitationRateLimitDoc>("invitationRateLimits"),
  settings: db.collection<{ _id: string; value: string }>("settings"),
  layouts: db.collection<LayoutDoc>("layouts"),
  letterTemplates: db.collection<LetterTemplateDoc>("letterTemplates"),
  letterEditions: db.collection<LetterEditionDoc>("letterEditions"),
  letterDeliveries: db.collection<LetterDeliveryDoc>("letterDeliveries"),
  deliveryAttempts: db.collection<DeliveryAttemptDoc>("deliveryAttempts"),
  webhookEvents: db.collection<WebhookEventDoc>("webhookEvents"),
  schedulerRuns: db.collection<SchedulerRunDoc>("schedulerRuns"),
  schedulerState: db.collection<SchedulerStateDoc>("schedulerState"),
  suppressions: db.collection<SuppressionDoc>("suppressions"),
  auditLog: db.collection<AuditDoc>("auditLog"),
  adminAuditLog: db.collection<AdminAuditLogDoc>("adminAuditLog"),
  newsSources: db.collection("newsSources"),
  newsFetchLogs: db.collection("newsFetchLogs"),
  // /contact-us submissions — kept for rate limiting and as a delivery record.
  contactMessages: db.collection<ContactMessageDoc>("contactMessages"),
  engagements: db.collection<EngagementDoc>("engagements"),
  // ── Notification centre ──────────────────────────────────────────────
  notifications: db.collection<NotificationDoc>("notifications"),
  notificationCampaigns:
    db.collection<NotificationCampaignDoc>("notificationCampaigns"),
  userNotifications: db.collection<UserNotificationDoc>("userNotifications"),
  pushSubscriptions: db.collection<PushSubscriptionDoc>("pushSubscriptions"),
  notificationPreferences:
    db.collection<NotificationPreferenceDoc>("notificationPreferences"),
  notificationDeliveryLogs:
    db.collection<NotificationDeliveryLogDoc>("notificationDeliveryLogs"),
  notificationRules: db.collection<NotificationRuleDoc>("notificationRules"),
  notificationTemplates:
    db.collection<NotificationTemplateDoc>("notificationTemplates"),
  notificationJobs: db.collection<NotificationJobDoc>("notificationJobs"),
  notificationEvents:
    db.collection<ArticleCommentNotificationEventDoc>("notification_events"),
  notificationActors:
    db.collection<ArticleCommentNotificationActorDoc>("notification_actors"),
  notificationRuns: db.collection<NotificationRunDoc>("notificationRuns"),
  pushEvents: db.collection("pushEvents"),
  // Reader following — unified model for desks (kept in sync with the legacy
  // notificationPreferences.desks list) and authors (journalists + editors).
  follows: db.collection("follows"),
  // ── Editorial approval workflow ─────────────────────────────────────
  articleRevisions: db.collection<ArticleRevisionDoc>("articleRevisions"),
  approvalEvents: db.collection<ApprovalEventDoc>("approvalEvents"),
  // ── Editorial taxonomy ──────────────────────────────────────────────
  series: db.collection<SeriesDoc>("series"),
  locations: db.collection<LocationDoc>("locations"),
  // ── Premium Plus ────────────────────────────────────────────────────
  articleAudio: db.collection<ArticleAudioDoc>("articleAudio"),
  listens: db.collection<ListenDoc>("listens"),
  archiveCollections: db.collection<ArchiveCollectionDoc>("archiveCollections"),
};

// Replaces sections with the sample data. Articles and subscribers are kept
// untouched.
async function seed() {
  await collections.sections.deleteMany({});
  await collections.sections.insertMany(
    sections.map((section, order) => ({
      ...section,
      parent: null,
      order,
      createdAt: new Date(),
      updatedAt: new Date(),
    })),
  );
}

const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// Default header-nav position: the spec's primary order first, every other
// section after it in canonical order. Admin reordering edits navOrder on
// the stored doc — the default only applies when a doc is created.
const NAV_ORDER_DEFAULTS = new Map(
  sections.map((section, index) => {
    const pinned = (PRIMARY_NAV_SLUGS as readonly string[]).indexOf(section.slug);
    return [section.slug, pinned >= 0 ? pinned + 1 : PRIMARY_NAV_SLUGS.length + index + 1];
  }),
);

// Which mega-menu group a section belongs to by default ("news", "money", …).
const NAV_GROUP_DEFAULTS = new Map(
  NAV_GROUPS.flatMap((group) => group.sections.map((slug) => [slug, group.id] as const)),
);

// Upserts the canonical sections/subsections tree without touching existing
// categories or their articles: order is refreshed on every run while names,
// blurbs, flags, groups and SEO fields are only written on insert, so admin
// edits survive. Safe to run repeatedly.
async function upsertCategoryTree() {
  const { sections: sectionCollection } = collections;
  const now = new Date();
  await Promise.all(
    sections.map((section, order) =>
      sectionCollection.updateOne(
        { parent: null, slug: section.slug },
        {
          $set: { order, updatedAt: now },
          $setOnInsert: {
            name: section.name,
            blurb: section.blurb,
            parent: null,
            navOrder: NAV_ORDER_DEFAULTS.get(section.slug) ?? order + 1,
            navGroup: NAV_GROUP_DEFAULTS.get(section.slug),
            active: true,
            showInNav: true,
            showInMegaMenu: true,
            showOnHomepage: true,
            showInFooter: true,
            newsletter: true,
            featured: false,
            createdAt: now,
          },
        },
        { upsert: true },
      ),
    ),
  );
  const parents = await sectionCollection
    .find({ parent: null, slug: { $in: sections.map((s) => s.slug) } }, { projection: { slug: 1 } })
    .toArray();
  const parentIds = new Map(parents.map((doc) => [doc.slug, doc._id]));
  // First pass: upsert every subsection so parentSub lookups can resolve
  // against guaranteed ids in the second pass.
  const writes = sections.flatMap((section) => {
    const parentId = parentIds.get(section.slug);
    if (!parentId) return [];
    return (subsections[section.slug] ?? []).map((sub, order) =>
      sectionCollection.updateOne(
        { parent: parentId, slug: sub.slug ?? slugify(sub.name) },
        {
          $set: { order, updatedAt: now },
          $setOnInsert: {
            name: sub.name,
            blurb: sub.blurb ?? `Latest ${sub.name} news, analysis and updates.`,
            parent: parentId,
            group: sub.group ?? defaultSubsectionGroup(section.slug, sub.slug ?? slugify(sub.name)),
            active: true,
            showInNav: true,
            featured: order < 8,
            createdAt: now,
          },
        },
        { upsert: true },
      ),
    );
  });
  await Promise.all(writes);

  // Second pass: resolve parentSub slugs into ids. Only written on insert —
  // $setOnInsert can't run twice, so existing docs get their links from the
  // one-off migration script; re-runs stay no-ops.
  const linkJobs = sections.flatMap((section) => {
    const parentId = parentIds.get(section.slug);
    if (!parentId) return [];
    return (subsections[section.slug] ?? [])
      .filter((sub) => sub.parentSub)
      .map(async (sub) => {
        const parentSub = await sectionCollection.findOne(
          { parent: parentId, slug: sub.parentSub },
          { projection: { _id: 1 } },
        );
        if (!parentSub) return;
        await sectionCollection.updateOne(
          { parent: parentId, slug: sub.slug ?? slugify(sub.name), parentSub: { $exists: false } },
          { $set: { parentSub: parentSub._id, updatedAt: now } },
        );
      });
  });
  await Promise.all(linkJobs);
}

// Writes the stock block program for every canonical section exactly once —
// $setOnInsert means admin layout edits are never clobbered on re-runs.
async function upsertLayoutDefaults() {
  const now = new Date();
  await Promise.all(
    sections.map((section) => {
      const config = defaultSectionConfig(section.slug, section.name);
      return collections.layouts.updateOne(
        { sectionSlug: section.slug, subsectionSlug: null },
        {
          $setOnInsert: {
            sectionSlug: section.slug,
            subsectionSlug: null,
            blocks: config.blocks,
            collections: config.collections,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true },
      );
    }),
  );
}

// Seeds the newsletter template catalogue exactly once — $setOnInsert so
// admin edits (renames, schedule changes, activation) are never clobbered.
async function upsertLetterTemplates() {
  const { seedTemplates } = await import("./letterTemplates");
  const now = new Date();
  await Promise.all(
    seedTemplates().map((template) =>
      collections.letterTemplates.updateOne(
        { id: template.id },
        { $setOnInsert: { ...template, createdAt: now, updatedAt: now } },
        { upsert: true },
      ),
    ),
  );
  await migrateLegacyTemplateFormats();
}

// Templates seeded before the editorial formats shipped still list only
// legacy format ids, so the picker and save-validation hide/reject every
// newer format. Upgrade those docs once: keep their existing picks
// (normalised) and enable the full current catalogue. Only docs containing
// legacy ids match, so re-runs are no-ops and admin-curated format lists
// (always stored with current ids) are never touched.
async function migrateLegacyTemplateFormats() {
  const { LEGACY_FORMAT_MAP, migrateLegacyFormatList } = await import("./newsletterFormats");
  const legacyIds = Object.keys(LEGACY_FORMAT_MAP);
  const stale = await collections.letterTemplates
    .find({ formats: { $elemMatch: { $in: legacyIds } } })
    .project({ formats: 1 })
    .toArray();
  await Promise.all(
    stale.map((doc) => {
      const formats = migrateLegacyFormatList(doc.formats);
      if (!formats) return Promise.resolve();
      return collections.letterTemplates.updateOne(
        { _id: doc._id, formats: { $elemMatch: { $in: legacyIds } } },
        { $set: { formats, updatedAt: new Date() } },
      );
    }),
  );
}

// Articles published before the approval workflow existed have no `review`
// block. Stamp them once so status queries and dashboards treat them as
// published/scheduled — the filter on "review.status" missing makes re-runs
// no-ops, and nothing already queued is ever touched.
async function backfillReviewStates() {
  const now = new Date();
  await collections.articles.updateMany(
    { "review.status": { $exists: false }, publishedAt: { $lte: now } },
    { $set: { review: { status: "published", revision: 0, updatedAt: now } } },
  );
  await collections.articles.updateMany(
    { "review.status": { $exists: false }, publishedAt: { $gt: now } },
    { $set: { review: { status: "scheduled", revision: 0, updatedAt: now } } },
  );
}

async function migrateArticleCommentPreferenceDefault() {
  const migrationId = "migration.notification-preferences.article-comments-default-off-v1";
  const now = new Date();
  let claimed = false;
  try {
    const result = await collections.settings.findOneAndUpdate(
      {
        _id: migrationId,
        $or: [
          { value: { $exists: false } },
          { value: "pending" },
          { leaseUntil: { $lt: now } },
        ],
      } as never,
      {
        $set: { value: "running", leaseUntil: new Date(now.getTime() + 120_000) },
      } as never,
      { upsert: true, returnDocument: "after" },
    );
    claimed = Boolean(result);
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
  if (!claimed) return;

  try {
    await collections.notificationPreferences.updateMany(
      {},
      { $set: { articleComments: false } },
    );
    await collections.settings.updateOne(
      { _id: migrationId },
      { $set: { value: "done" }, $unset: { leaseUntil: "" } } as never,
    );
  } catch (error) {
    await collections.settings.updateOne(
      { _id: migrationId },
      { $set: { value: "pending", leaseUntil: new Date(0) } } as never,
    );
    throw error;
  }
}

// Init runs once per process (not per module reload): the promise is kept on
// globalThis so dev hot reloads don't rebuild every index, and concurrent
// callers share the same in-flight run. A failure clears the cache so the
// next request retries instead of serving a permanently rejected singleton.
const globalForDb = globalThis as unknown as { mongoAppReady?: Promise<void> };

async function dedupeNotificationRows(
  collection: Collection<UserNotificationDoc>,
  identityField: "userId" | "anonId",
): Promise<void> {
  const identityType = identityField === "userId" ? "objectId" : "string";
  const duplicateGroups = await collection
    .aggregate<{
      keepId: ObjectId;
      ids: ObjectId[];
    }>([
      { $match: { [identityField]: { $type: identityType } } },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $group: {
          _id: {
            [identityField]: `$${identityField}`,
            notificationId: "$notificationId",
          },
          keepId: { $first: "$_id" },
          ids: { $push: "$_id" },
        },
      },
      { $match: { "ids.1": { $exists: true } } },
    ])
    .toArray();

  for (const group of duplicateGroups) {
    const duplicateIds = group.ids.filter(
      (id) => id.toString() !== group.keepId.toString(),
    );
    await collection.deleteMany({ _id: { $in: duplicateIds } });
  }
}

export async function connect(): Promise<void> {
  // Mark every call request-time: Mongo reads (and seed()'s Date.now) must
  // never run inside a prerender pass. Resolves immediately at request time.
  await io();
  globalForDb.mongoAppReady ??= (async () => {
    await connectMongo();
    const { sections: sectionCollection, articles, subscribers, deliveries, users, sessions, bookmarks, reads, invites, layouts, letterTemplates, letterEditions, letterDeliveries, deliveryAttempts, webhookEvents, schedulerRuns, suppressions, auditLog, contactMessages } = collections;
    const usersExist = await db.listCollections({ name: "users" }, { nameOnly: true }).hasNext();
    if (usersExist) {
      const userIndexes = await users.listIndexes().toArray();
      const legacyEmailIndex = userIndexes.find(
        (index) =>
          index.unique === true
          && !index.partialFilterExpression
          && Object.keys(index.key).length === 1
          && index.key.email === 1,
      );
      if (legacyEmailIndex?.name) await users.dropIndex(legacyEmailIndex.name);
      const phoneIndex = userIndexes.find(
        (index) =>
          Object.keys(index.key).length === 1
          && index.key.phone === 1,
      );
      if (
        phoneIndex?.name
        && (phoneIndex.unique === true || phoneIndex.partialFilterExpression?.phone?.$type !== "string")
      ) {
        await users.dropIndex(phoneIndex.name);
      }
    }
    // The original global unique slug index predates subsections — two
    // different sections may now own a child with the same slug, so
    // uniqueness is enforced per parent instead.
    await sectionCollection.dropIndex("slug_1").catch(() => {});
    // Sparse uniques treat an explicit null recipient key as a real value, so
    // two null-keyed inbox rows collide (E11000). Replace them with typed
    // partial indexes that only enforce uniqueness when the id exists.
    await collections.userNotifications.dropIndex("userId_1_notificationId_1").catch(() => {});
    await collections.userNotifications.dropIndex("anonId_1_notificationId_1").catch(() => {});
    await dedupeNotificationRows(collections.userNotifications, "userId");
    await dedupeNotificationRows(collections.userNotifications, "anonId");
    await invites.dropIndex("email_1").catch(() => {});
    await invites.updateMany(
      { status: { $exists: false } },
      {
        $set: {
          status: "revoked",
          emailDeliveryStatus: "failed",
          expiresAt: new Date(0),
          resendCount: 0,
        },
      },
    );
    await articles.updateMany(
      { commentsEnabled: { $exists: false } },
      { $set: { commentsEnabled: true, commentCount: 0, commentModeration: "inherit" } },
    );
    await Promise.all([
      sectionCollection.createIndex({ parent: 1, slug: 1 }, { unique: true }),
      sectionCollection.createIndex({ parent: 1, order: 1 }),
      // Aggregating children of a subsection (South Cinema, Cricket, regions).
      sectionCollection.createIndex({ parentSub: 1 }, { sparse: true }),
      collections.series.createIndex({ slug: 1 }, { unique: true }),
      collections.locations.createIndex({ locId: 1 }, { unique: true }),
      collections.locations.createIndex({ parentId: 1, order: 1 }),
      articles.createIndex({ slug: 1 }, { unique: true }),
      // Weighted text index powering archive search — headline and tags weigh
      // most, body least. One text index per collection; ignore conflicts.
      articles
        .createIndex(
          { title: "text", dek: "text", lead: "text", body: "text", author: "text", tags: "text" },
          {
            name: "article_search_text",
            weights: { title: 10, tags: 8, dek: 6, lead: 5, author: 3, body: 2 },
          },
        )
        .catch(() => {}),
      articles.createIndex({ section: 1, publishedAt: -1 }),
      articles.createIndex({ sectionId: 1, publishedAt: -1 }),
      articles.createIndex({ subsectionId: 1, publishedAt: -1 }),
      // Classification feeds: cross-section listings, type pages, location
      // and series filtering, and topic tags.
      articles.createIndex({ relatedSectionIds: 1, publishedAt: -1 }),
      articles.createIndex({ relatedSubsectionIds: 1, publishedAt: -1 }),
      articles.createIndex({ articleType: 1, publishedAt: -1 }),
      articles.createIndex({ "locations.stateId": 1, publishedAt: -1 }),
      articles.createIndex({ "locations.countryId": 1, publishedAt: -1 }),
      articles.createIndex({ "locations.id": 1, publishedAt: -1 }),
      articles.createIndex({ seriesId: 1, publishedAt: -1 }),
      articles.createIndex({ topics: 1 }),
      articles.createIndex({ views: -1 }),
      articles.createIndex({ publishedAt: -1 }),
      articles.createIndex({ reads: -1 }),
      collections.articleComments.createIndex({ articleId: 1, status: 1, isPinned: -1, createdAt: -1 }),
      collections.articleComments.createIndex({ articleId: 1, parentId: 1, status: 1, createdAt: -1 }),
      collections.articleComments.createIndex({ rootId: 1, status: 1, createdAt: -1 }),
      collections.articleComments.createIndex({ userId: 1, createdAt: -1 }),
      collections.articleComments.createIndex({ status: 1, reportCount: -1, createdAt: -1 }),
      collections.articleComments.createIndex({ createdAt: -1 }),
      collections.articleCommentVotes.createIndex(
        { commentId: 1, userId: 1 },
        { unique: true },
      ),
      collections.articleCommentReports.createIndex(
        { commentId: 1, reportedBy: 1 },
        { unique: true },
      ),
      collections.articleCommentReports.createIndex({ status: 1, createdAt: -1 }),
      // Attribution: public author profiles join on authorId/authorIds, the
      // newsroom's "my stories" on createdBy.
      articles.createIndex({ authorId: 1, publishedAt: -1 }),
      articles.createIndex({ authorIds: 1 }),
      articles.createIndex({ createdBy: 1, publishedAt: -1 }),
      subscribers.createIndex({ email: 1 }, { unique: true }),
      // The dashboard reads the newest delivery per reader/letter pair.
      deliveries.createIndex({ email: 1, letter: 1, sentAt: -1 }),
      // Email-less phone accounts are intentionally omitted from the unique
      // index; present email addresses remain unique.
      users.createIndex(
        { email: 1 },
        { unique: true, partialFilterExpression: { email: { $type: "string" } } },
      ),
      // Contact numbers may be shared; phone-login identities have their own unique key.
      users.createIndex(
        { phone: 1 },
        {
          partialFilterExpression: { phone: { $type: "string" } },
        },
      ),
      collections.payments.createIndex({ transactionId: 1 }, { unique: true, sparse: true }),
      collections.payments.createIndex({ invoiceNumber: 1 }, { unique: true, sparse: true }),
      collections.payments.createIndex(
        { provider: 1, cashfreeOrderId: 1 },
        { unique: true, partialFilterExpression: { cashfreeOrderId: { $type: "string" } } },
      ),
      collections.payments.createIndex(
        { provider: 1, cashfreePaymentId: 1 },
        { unique: true, partialFilterExpression: { cashfreePaymentId: { $type: "string" } } },
      ),
      collections.payments.createIndex(
        { provider: 1, providerPaymentId: 1 },
        { unique: true, partialFilterExpression: { providerPaymentId: { $type: "string" } } },
      ),
      collections.payments.createIndex({ userId: 1, createdAt: -1 }),
      collections.payments.createIndex({ provider: 1, userId: 1, retryGroupId: 1, status: 1 }),
      collections.payments.createIndex({ status: 1, updatedAt: -1 }),
      // Case-insensitive; Google-only accounts have no username.
      users.createIndex(
        { username: 1 },
        {
          unique: true,
          collation: { locale: "en", strength: 2 },
          partialFilterExpression: { username: { $type: "string" } },
        },
      ),
      sessions.createIndex({ token: 1 }, { unique: true }),
      // Sessions clean themselves up once they expire.
      sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      collections.authTokens.createIndex(
        { tokenHash: 1 },
        { unique: true },
      ),
      collections.authTokens.createIndex(
        { userId: 1, purpose: 1, consumedAt: 1 },
      ),
      collections.authTokens.createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0 },
      ),
      collections.authRateLimits.createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0 },
      ),
      collections.phoneAuthChallenges.createIndex(
        { challengeId: 1 },
        { unique: true },
      ),
      collections.phoneAuthChallenges.createIndex(
        { phone: 1, purpose: 1, createdAt: -1 },
      ),
      collections.phoneAuthChallenges.createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0 },
      ),
      collections.smsUsageCounters.createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0 },
      ),
      collections.smsAuthEvents.createIndex({ createdAt: -1 }),
      collections.smsAuthEvents.createIndex(
        { providerRequestId: 1 },
        { unique: true, partialFilterExpression: { providerRequestId: { $type: "string" } } },
      ),
      collections.smsAuthEvents.createIndex(
        { createdAt: 1 },
        { expireAfterSeconds: 90 * 24 * 60 * 60 },
      ),
      bookmarks.createIndex({ userId: 1, slug: 1 }, { unique: true }),
      reads.createIndex({ userId: 1, slug: 1 }, { unique: true }),
      reads.createIndex({ userId: 1, readAt: -1 }),
      // Old invitations have no status and remain inert; only one pending
      // invite per email/role is now allowed.
      invites.createIndex(
        { email: 1, role: 1 },
        { unique: true, partialFilterExpression: { status: "pending" } },
      ),
      invites.createIndex({ tokenHash: 1 }, { unique: true, sparse: true }),
      invites.createIndex({ status: 1, createdAt: -1 }),
      invites.createIndex({ emailDeliveryStatus: 1, createdAt: -1 }),
      invites.createIndex({ invitedBy: 1, createdAt: -1 }),
      collections.invitationRateLimits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      collections.invitationRateLimits.createIndex({ bucket: 1 }, { unique: true }),
      layouts.createIndex({ sectionSlug: 1, subsectionSlug: 1 }, { unique: true }),
      letterTemplates.createIndex({ id: 1 }, { unique: true }),
      letterEditions.createIndex({ templateId: 1, periodKey: 1 }, { unique: true }),
      letterEditions.createIndex({ scheduledAt: 1 }),
      // One delivery row per edition per recipient — the dedupe backbone that
      // makes retries and duplicate ticks safe.
      letterDeliveries.createIndex({ editionId: 1, email: 1 }, { unique: true }),
      letterDeliveries.createIndex({ status: 1, nextRetryAt: 1 }),
      letterDeliveries.createIndex({ status: 1, scheduledAt: 1 }),
      letterDeliveries.createIndex({ email: 1, scheduledAt: -1 }),
      letterDeliveries.createIndex({ templateId: 1, scheduledAt: -1 }),
      letterDeliveries.createIndex({ leaseExpiresAt: 1 }, { sparse: true }),
      deliveryAttempts.createIndex({ deliveryId: 1, at: -1 }),
      webhookEvents.createIndex({ eventId: 1 }, { unique: true }),
      webhookEvents.createIndex({ messageId: 1 }),
      schedulerRuns.createIndex({ startedAt: -1 }),
      suppressions.createIndex({ email: 1 }, { unique: true }),
      collections.engagements.createIndex({ letterId: 1, kind: 1, at: -1 }),
      contactMessages.createIndex({ email: 1, createdAt: -1 }),
      contactMessages.createIndex({ ip: 1, createdAt: -1 }),
      // Contact messages age out after 90 days.
      contactMessages.createIndex({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 }),
      auditLog.createIndex({ at: -1 }),
      collections.adminAuditLog.createIndex({ createdAt: -1 }),
      collections.adminAuditLog.createIndex({ action: 1, createdAt: -1 }),
      // ── Notification centre ──────────────────────────────────────────
      collections.notifications.createIndex({ createdAt: -1 }),
      collections.notifications.createIndex({ type: 1, createdAt: -1 }),
      collections.notifications.createIndex(
        { "meta.subscriptionActivationKey": 1 },
        { unique: true, sparse: true },
      ),
      collections.notifications.createIndex(
        { recipientId: 1, articleId: 1, type: 1 },
        {
          name: "unique_unread_article_comment_group",
          unique: true,
          partialFilterExpression: { type: "ARTICLE_COMMENT", read: false },
        },
      ),
      collections.notifications.createIndex({ recipientId: 1, read: 1, lastActivityAt: -1 }),
      collections.notifications.createIndex({ recipientId: 1, type: 1, lastActivityAt: -1 }),
      collections.notificationEvents.createIndex(
        { recipientId: 1, commentId: 1, type: 1 },
        { name: "unique_article_comment_event", unique: true },
      ),
      collections.notificationEvents.createIndex({ notificationId: 1, createdAt: -1 }),
      collections.notificationActors.createIndex(
        { notificationId: 1, actorId: 1 },
        { name: "unique_article_comment_actor", unique: true },
      ),
      collections.notificationActors.createIndex({ notificationId: 1, lastActivityAt: -1 }),
      collections.notificationCampaigns.createIndex({ status: 1, createdAt: -1 }),
      collections.notificationCampaigns.createIndex({ createdAt: -1 }),
      collections.notificationCampaigns.createIndex(
        { "meta.webStoryPublishKey": 1 },
        { name: "unique_web_story_publish_campaign", unique: true, sparse: true },
      ),
      // One inbox row per recipient per notification — duplicates from a
      // retried fan-out are impossible by construction.
      collections.userNotifications.createIndex(
        { userId: 1, notificationId: 1 },
        { unique: true, partialFilterExpression: { userId: { $type: "objectId" } } },
      ),
      collections.userNotifications.createIndex(
        { anonId: 1, notificationId: 1 },
        { unique: true, partialFilterExpression: { anonId: { $type: "string" } } },
      ),
      collections.userNotifications.createIndex({ userId: 1, createdAt: -1 }),
      collections.userNotifications.createIndex({ anonId: 1, createdAt: -1 }),
      // Push endpoints are unique and written by the Express push service.
      collections.pushSubscriptions.createIndex({ endpoint: 1 }, { unique: true }),
      collections.pushSubscriptions.createIndex({ anonId: 1 }),
      collections.pushSubscriptions.createIndex({ userId: 1, status: 1 }),
      collections.pushSubscriptions.createIndex({ status: 1, lastSeenAt: -1 }),
      // The durable push work queue — one row per subscription per send.
      collections.notificationDeliveryLogs.createIndex({ dedupeKey: 1 }, { unique: true }),
      collections.notificationDeliveryLogs.createIndex({ status: 1, scheduledAt: 1 }),
      collections.notificationDeliveryLogs.createIndex({ status: 1, nextRetryAt: 1 }),
      collections.notificationDeliveryLogs.createIndex({ campaignId: 1, status: 1 }),
      collections.notificationDeliveryLogs.createIndex({ notificationId: 1 }),
      collections.notificationDeliveryLogs.createIndex({ userId: 1, createdAt: -1 }),
      collections.notificationDeliveryLogs.createIndex({ leaseExpiresAt: 1 }, { sparse: true }),
      collections.notificationJobs.createIndex({ idempotencyKey: 1 }, { unique: true }),
      collections.notificationJobs.createIndex({ status: 1, runAt: 1 }),
      collections.notificationJobs.createIndex({ leaseExpiresAt: 1 }, { sparse: true }),
      collections.notificationRules.createIndex({ kind: 1 }, { unique: true }),
      collections.notificationRuns.createIndex({ startedAt: -1 }),
      collections.pushEvents.createIndex({ notificationId: 1, event: 1 }),
      collections.pushEvents.createIndex({ at: -1 }),
      // ── Reader following ─────────────────────────────────────────────
      collections.follows.createIndex(
        { userId: 1, targetType: 1, targetId: 1 },
        { unique: true },
      ),
      collections.follows.createIndex({ targetType: 1, targetId: 1 }),
      collections.follows.createIndex({ userId: 1, targetType: 1, createdAt: -1 }),
      collections.follows.createIndex({ targetId: 1, createdAt: -1 }),
      // Follow-source notifications dedupe on this find-or-create key.
      collections.notifications.createIndex(
        { "meta.followKey": 1 },
        { unique: true, sparse: true },
      ),
      // Editorial workflow notices dedupe the same way.
      collections.notifications.createIndex(
        { "meta.reviewKey": 1 },
        { unique: true, sparse: true },
      ),
      // ── Editorial approval workflow ──────────────────────────────────
      // One revision number per story — a resubmission can't collide with
      // the version currently under review.
      collections.articleRevisions.createIndex(
        { articleId: 1, rev: 1 },
        { unique: true },
      ),
      collections.articleRevisions.createIndex({ articleId: 1, status: 1 }),
      collections.articleRevisions.createIndex({ submittedAt: -1 }),
      collections.approvalEvents.createIndex({ articleId: 1, at: -1 }),
      collections.approvalEvents.createIndex({ at: -1 }),
      collections.approvalEvents.createIndex({ actorId: 1, at: -1 }),
      // Approval queue lookups: by review status, desk, reviewer, author
      // and how long a submission has been waiting.
      articles.createIndex({ "review.status": 1, "review.submittedAt": 1 }),
      articles.createIndex({ "review.desk": 1, "review.status": 1 }),
      articles.createIndex({ "review.reviewerId": 1 }),
      articles.createIndex({ authorId: 1, "review.status": 1 }),
      // ── Market watchlist + price alerts ─────────────────────────────
      collections.marketWatchlist.createIndex({ userId: 1, slug: 1 }, { unique: true }),
      collections.marketAlerts.createIndex({ userId: 1, slug: 1 }),
      collections.marketAlerts.createIndex({ status: 1, symbol: 1 }),
      collections.marketAlerts.createIndex({ userId: 1, symbol: 1, status: 1 }),
      collections.sportsData.createIndex({ updatedAt: 1 }),
      collections.sportsMatches.createIndex({ sport: 1, state: 1, scheduledAt: 1 }),
      collections.sportsMatches.createIndex({ sport: 1, competitionId: 1, scheduledAt: 1 }),
      collections.sportsMatches.createIndex({ sport: 1, "match.teams.id": 1, scheduledAt: -1 }),
      collections.sportsMatches.createIndex({ provider: 1, competitionId: 1, season: 1 }),
      collections.sportsTeams.createIndex({ sport: 1, name: 1 }),
      collections.sportsPlayers.createIndex({ sport: 1, name: 1 }),
      collections.sportsPlayerPerformances.createIndex({ playerId: 1, matchId: 1 }, { unique: true }),
      collections.sportsPlayerPerformances.createIndex({ playerId: 1, sport: 1 }),
      collections.sportsPlayerPerformances.createIndex({ teamId: 1, matchId: 1 }),
      collections.sportsSyncStates.createIndex({ updatedAt: -1 }),
      collections.sportsUsage.createIndex({ date: 1, provider: 1 }),
      collections.sportsPredictions.createIndex({ userId: 1, matchId: 1 }, { unique: true }),
      collections.sportsPredictions.createIndex({ matchId: 1, teamId: 1 }),
      collections.sportsPredictions.createIndex({ userId: 1, createdAt: -1 }),
      // Alert evaluation looks up pending alerts by symbol.
      collections.marketAlerts.createIndex({ symbol: 1, triggeredAt: 1 }),
      // ── Premium Plus ──────────────────────────────────────────────
      // Deep-dive landing + access-level filtered lists.
      articles.createIndex({ accessLevel: 1, publishedAt: -1 }, { sparse: true }),
      collections.webStories.createIndex({ slug: 1 }, { unique: true }),
      collections.webStories.createIndex({ status: 1, publishedAt: -1 }),
      collections.webStories.createIndex({ deskId: 1, status: 1, publishedAt: -1 }),
      collections.webStories.createIndex({ featured: 1, status:  1, publishedAt: -1 }),
      collections.webStories.createIndex({ "analytics.views": -1, status: 1, publishedAt: -1 }),
      collections.webStories.createIndex({ createdBy: 1, status: 1, updatedAt: -1 }),
      // Early-access monitor + release gating.
      articles.createIndex(
        { "earlyAccess.enabled": 1, "earlyAccess.releaseAt": 1 },
        { sparse: true },
      ),
      collections.articleAudio.createIndex({ slug: 1 }, { unique: true }),
      collections.articleAudio.createIndex({ status: 1, updatedAt: -1 }),
      collections.articleAudio.createIndex({ generatedAt: -1 }, { sparse: true }),
      collections.listens.createIndex({ userId: 1, slug: 1 }, { unique: true }),
      collections.listens.createIndex({ userId: 1, listenedAt: -1 }),
      collections.archiveCollections.createIndex({ slug: 1 }, { unique: true }),
      collections.archiveCollections.createIndex({ kind: 1, active: 1 }),
    ]);
    if ((await articles.estimatedDocumentCount()) === 0) {
      await seed();
      console.log("Empty database: seeded sample sections.");
    }
    // Older databases only carry the original desks; upsert the canonical
    // section/subsection tree so new categories appear without touching
    // stored stories or admin-made edits.
    await upsertCategoryTree();
    await upsertLayoutDefaults();
    await upsertLetterTemplates();
    await backfillReviewStates();
    await migrateArticleCommentPreferenceDefault();
  })().catch((error) => {
    globalForDb.mongoAppReady = undefined;
    throw error;
  });
  return globalForDb.mongoAppReady;
}
