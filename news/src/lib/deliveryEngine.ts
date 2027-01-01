// The durable newsletter delivery engine. A trigger (Hostinger cron,
// cron-job.org, Vercel cron, or the admin Run-now button) calls
// runSchedulerTick() as often as every minute. All state lives in Mongo, so
// the trigger only controls latency — never correctness:
//
//   letterTemplates   what to send, when, to whom (seeded from code, admin-edited)
//   letterEditions    one frozen issue per template per period
//   letterDeliveries  one row per recipient per edition — the work queue
//   deliveryAttempts  append-only history of everything done to a delivery
//   schedulerState    singleton heartbeat / last-good-run
//   schedulerRuns     one log row per tick
//
// Atomic claims (status lease) make overlapping triggers and multiple
// workers safe; the unique (editionId, email) index makes retries and
// duplicate ticks idempotent.

import { randomBytes, randomUUID } from "node:crypto";
import { ObjectId, type Filter, type UpdateFilter } from "mongodb";
import {
  collections,
  connect,
  type DeliveryAttemptDoc,
  type LetterDeliveryDoc,
  type LetterEditionDoc,
} from "./db";
import { sendEditionEmail } from "./email";
import { effectivePlan, type PlanId } from "./entitlements";
import { newsletterForTemplate, seedTemplates, type LetterTemplate } from "./letterTemplates";
import { NEWSLETTERS } from "./newsletters";
import {
  FREE_BRIEFING_EMAIL_LIMIT,
  finishBriefingFreeEmail,
  getBriefingFreeEmailCount,
  hasNewsletterTierAccess,
  newsletterPlanForEmail,
  reserveBriefingFreeEmail,
} from "./newsletterAccess";
import {
  DEFAULT_FORMAT_ID,
  getFormat,
  isKnownFormatId,
  normalizeFormatId,
  normalizeFormatsForDesk,
} from "./newsletterFormats";
import { selectEditionArticles, requiredArticleCount } from "./articleSelection";
import { dueSlots, recipientSendAt, GLOBAL_SEND_TIME, type Schedule } from "./scheduler";
import { SCHEDULER_INTERVAL_MINUTES } from "./schedulerConfig";
import { canRetryDelivery, interruptedDeliveryStatus } from "./deliveryRecovery";

export const DEFAULT_TZ = "Asia/Kolkata";
const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;

const CATCH_UP_HOURS = Number(process.env.DELIVERY_CATCH_UP_HOURS) || 24;
const WORKER_BATCH = Number(process.env.DELIVERY_BATCH_SIZE) || 20;
export const DELIVERY_MAX_ATTEMPTS = Number(process.env.DELIVERY_MAX_ATTEMPTS) || 5;
const LEASE_MS = Number(process.env.DELIVERY_LEASE_MS) || 120_000;
const TICK_LOCK_MS = Math.max(
  10_000,
  Number(process.env.SCHEDULER_LOCK_TTL_MS) || Math.max(120_000, SCHEDULER_INTERVAL_MINUTES * 120_000),
);

const workerId = process.env.HOSTNAME || `worker-${randomBytes(3).toString("hex")}`;

// ── Templates ──────────────────────────────────────────────────────────────

// DB templates are authoritative after seeding; the code catalogue fills any
// gap (fresh dev DB before connect() seeds, or a template deleted by hand).
// Docs written against the legacy format catalogue keep their ids — migrate
// them at read time so admins and renders always see current format ids.
function normalizeTemplate(template: LetterTemplate): LetterTemplate {
  const availableFormats = normalizeFormatsForDesk(template.formats, template.id, template.deskSlug);
  const recommendedFormat =
    isKnownFormatId(template.recommendedFormat) && availableFormats.includes(normalizeFormatId(template.recommendedFormat))
      ? normalizeFormatId(template.recommendedFormat)
      : undefined;
  return {
    ...template,
    formats: availableFormats.length ? availableFormats : [DEFAULT_FORMAT_ID],
    defaultFormat: isKnownFormatId(template.defaultFormat)
      ? normalizeFormatId(template.defaultFormat)
      : DEFAULT_FORMAT_ID,
    ...(recommendedFormat ? { recommendedFormat } : {}),
  };
}

// What to send a reader whose stored format is a premium layout they can no
// longer access — prefer the template's default when it's free, else the
// global default (always free).
function freeFallbackFormat(template: LetterTemplate) {
  return !getFormat(template.defaultFormat).premium ? normalizeFormatId(template.defaultFormat) : DEFAULT_FORMAT_ID;
}

export async function getTemplates(onlyActive = false): Promise<LetterTemplate[]> {
  await connect();
  const docs = await collections.letterTemplates.find({}).toArray();
  const byId = new Map(docs.map((doc) => [doc.id, doc as unknown as LetterTemplate]));
  const seeded = seedTemplates();
  const merged = new Map(seeded.map((template) => [template.id, template]));
  for (const doc of docs) merged.set(doc.id, doc as unknown as LetterTemplate);
  const out = [...merged.values()];
  // Drop code-catalogue ids the DB says are inactive, keep admin-created ones.
  return out
    .map((template) => normalizeTemplate(byId.get(template.id) ?? template))
    .filter((template) => (onlyActive ? template.active : true));
}

export async function getTemplate(id: string): Promise<LetterTemplate | null> {
  const all = await getTemplates();
  return all.find((template) => template.id === id) ?? null;
}

// ── Editions ───────────────────────────────────────────────────────────────

const DAY_LONG = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
const MONTH_SHORT = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function editionDateLabel(localDate: string): string {
  const [y, m, d] = localDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return `${DAY_LONG[date.getUTCDay()].slice(0, 3)}, ${MONTH_SHORT[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

// Freeze the edition's article picks once: the shared selection engine picks
// the best published stories on the template's desks inside its configured
// windows. Stored slugs make retries deterministic. Exported for admin
// previews and test sends.
export async function pickEditionArticles(template: LetterTemplate) {
  return selectEditionArticles(template);
}

async function generateEdition(
  template: LetterTemplate,
  slot: { localDate: string; periodKey: string; scheduledAt: Date; missed: boolean },
  now: Date,
): Promise<LetterEditionDoc | null> {
  const existing = await collections.letterEditions.findOne({
    templateId: template.id,
    periodKey: slot.periodKey,
  });
  if (existing) return existing as LetterEditionDoc;

  const picks = await selectEditionArticles(template);
  const slugs = picks.slugs;
  const required = requiredArticleCount(template);
  const editionDate = editionDateLabel(slot.localDate);
  let status: LetterEditionDoc["status"] = "ready";
  let skipReason: string | undefined;
  let insufficient = false;
  if (slugs.length < required || picks.insufficient) {
    insufficient = true;
    skipReason = picks.reason ?? `Only ${slugs.length} published stories (minimum ${required}).`;
    if (template.onEmpty === "send-with-fallback") {
      status = "ready"; // mails what real stories exist — never fabricated
    } else {
      status = template.onEmpty === "hold" ? "hold" : "skipped";
    }
  }

  const doc = {
    templateId: template.id,
    periodKey: slot.periodKey,
    editionDate,
    subject: `${template.name} — ${editionDate}`,
    articleSlugs: slugs,
    articleCount: slugs.length,
    schedule: template.schedule,
    scheduledAt: slot.scheduledAt,
    status,
    ...(skipReason ? { skipReason } : {}),
    ...(insufficient ? { insufficient } : {}),
    createdAt: now,
  };
  try {
    const result = await collections.letterEditions.insertOne(doc);
    return { ...doc, _id: result.insertedId } as LetterEditionDoc;
  } catch (error) {
    // Another worker generated it first — take theirs.
    if ((error as { code?: number }).code === 11000) {
      return (await collections.letterEditions.findOne({
        templateId: template.id,
        periodKey: slot.periodKey,
      })) as LetterEditionDoc | null;
    }
    throw error;
  }
}

// ── Recipient planning ────────────────────────────────────────────────────

type SubscriberRow = {
  _id: ObjectId;
  email: string;
  letters?: string[];
  sendTime?: string;
  letterFormats?: Record<string, string>;
  timeZone?: string;
};

function requiredNewsletterTier(template: LetterTemplate): "free" | "premium" | "premium_plus" {
  return (
    NEWSLETTERS.find((letter) => letter.id === template.id)?.tier ??
    (template.premium ? "premium" : "free")
  );
}

// Upsert a delivery row per subscribed recipient for one edition. Idempotent
// via the unique (editionId, email) index — reruns just skip existing rows.
async function planEditionDeliveries(
  template: LetterTemplate,
  edition: LetterEditionDoc,
  slot: { localDate: string; missed: boolean },
  now: Date,
): Promise<{ planned: number; missed: number }> {
  const subs = (await collections.subscribers
    .find({ letters: template.id })
    .toArray()) as unknown as SubscriberRow[];
  if (!subs.length) return { planned: 0, missed: 0 };

  const suppressed = new Set(
    (
      await collections.suppressions
        .find({ email: { $in: subs.map((sub) => sub.email) } }, { projection: { email: 1 } })
        .toArray()
    ).map((doc) => doc.email),
  );
  // Resolve plans once so tier gating and premium-format fallbacks share the
  // same current entitlement decision.
  const picks = new Map(
    subs.map((sub) => [
      sub.email,
      normalizeFormatId(sub.letterFormats?.[template.id] ?? template.defaultFormat),
    ]),
  );
  const users = await collections.users
    .find(
      { email: { $in: subs.map((sub) => sub.email) } },
      { projection: { email: 1, name: 1, plan: 1, subscription: 1 } },
    )
    .toArray();
  const names = new Map(users.map((user) => [String(user.email).toLowerCase(), String(user.name ?? "")]));
  const plans = new Map<string, PlanId>(
    users.map((user) => [
      String(user.email).trim().toLowerCase(),
      effectivePlan({
        plan: typeof user.plan === "string" ? user.plan : undefined,
        subscription: user.subscription,
      }),
    ]),
  );
  const tier = requiredNewsletterTier(template);

  let planned = 0;
  let missed = 0;
  const writes = subs.map((sub) => {
    const suppressedHit = suppressed.has(sub.email);
    const plan = plans.get(sub.email.trim().toLowerCase()) ?? "free";
    const premiumBlocked = !hasNewsletterTierAccess(plan, tier);
    // A premium format the reader can no longer access falls back to a free
    // one — their stored pick is untouched, so upgrading restores it.
    const picked = picks.get(sub.email) ?? DEFAULT_FORMAT_ID;
    const format =
      getFormat(picked).premium && plan === "free"
        ? freeFallbackFormat(template)
        : picked;
    // One global send time for every letter — the reader's own pick or the
    // 7:30 AM default; the day still comes from the template's schedule.
    const sendAt = recipientSendAt(
      { time: template.schedule.time, timeZone: template.schedule.timeZone },
      { time: sub.sendTime ?? GLOBAL_SEND_TIME, timeZone: sub.timeZone },
      slot.localDate,
    );
    const status = suppressedHit
      ? "SUPPRESSED"
      : premiumBlocked
        ? "SUPPRESSED"
        : edition.status !== "ready"
          ? "SKIPPED"
          : slot.missed || sendAt.getTime() + CATCH_UP_HOURS * HOUR_MS < now.getTime()
            ? "MISSED"
            : sendAt <= now
              ? "QUEUED"
              : "SCHEDULED";
    const reason = suppressedHit
      ? "Address is on the suppression list."
      : premiumBlocked
        ? tier === "premium_plus"
          ? "Premium Plus subscription required."
          : "Premium plan no longer active."
        : edition.status !== "ready"
          ? edition.skipReason ?? "Edition has no content."
          : status === "MISSED"
            ? "Send window expired before the scheduler ran."
            : undefined;
    if (status === "MISSED") missed += 1;
    else if (status === "QUEUED" || status === "SCHEDULED") planned += 1;
    return collections.letterDeliveries.updateOne(
      { editionId: edition._id, email: sub.email },
      {
        $setOnInsert: {
          templateId: template.id,
          editionId: edition._id,
          subscriberId: sub._id,
          email: sub.email,
          name: names.get(sub.email) || undefined,
          format,
          scheduledAt: sendAt,
          status,
          attempts: 0,
          source: "automatic",
          ...(reason ? { skipReason: reason } : {}),
          createdAt: now,
          updatedAt: now,
        } as Partial<LetterDeliveryDoc>,
      },
      { upsert: true },
    );
  });
  await Promise.all(writes);
  return { planned, missed };
}

// ── The tick ───────────────────────────────────────────────────────────────

export type TickResult = {
  runId: string;
  durationMs: number;
  plannedEditions: number;
  queued: number;
  claimed: number;
  sent: number;
  failed: number;
  skipped: number;
  missedMarked: number;
  reaped: number;
  promoted: number;
  errors: string[];
};

async function attempt(
  deliveryId: ObjectId,
  outcome: DeliveryAttemptDoc["outcome"],
  fields: Omit<DeliveryAttemptDoc, "_id" | "deliveryId" | "at" | "outcome">,
) {
  const doc = { deliveryId, at: new Date(), outcome, ...fields } as DeliveryAttemptDoc;
  await collections.deliveryAttempts.insertOne(doc);
}

function backoffMs(attempts: number, retryAfterSec?: number): number {
  if (retryAfterSec) return Math.min(retryAfterSec * 1000, HOUR_MS);
  return Math.min(MIN_MS * Math.pow(2, Math.min(attempts, 8)), HOUR_MS);
}

// Revalidate right before sending — the spec is explicit that subscription,
// suppression and premium are checked at send time, not plan time.
async function recipientEligible(
  template: LetterTemplate,
  delivery: LetterDeliveryDoc,
): Promise<{ ok: true } | { ok: false; status: "SUPPRESSED" | "SKIPPED"; reason: string }> {
  const [suppression, sub] = await Promise.all([
    collections.suppressions.findOne({ email: delivery.email }),
    collections.subscribers.findOne({ email: delivery.email }),
  ]);
  if (suppression) {
    return { ok: false, status: "SUPPRESSED", reason: `Suppressed: ${suppression.reason}` };
  }
  if (!sub || !Array.isArray(sub.letters) || !sub.letters.includes(template.id)) {
    return { ok: false, status: "SKIPPED", reason: "Recipient unsubscribed since planning." };
  }
  const plan = await newsletterPlanForEmail(delivery.email);
  const tier = requiredNewsletterTier(template);
  if (!hasNewsletterTierAccess(plan, tier)) {
    return {
      ok: false,
      status: "SUPPRESSED",
      reason: tier === "premium_plus" ? "Premium Plus subscription required." : "Premium plan no longer active.",
    };
  }
  if (
    template.id === "briefing" &&
    plan === "free" &&
    (await getBriefingFreeEmailCount(delivery.email)) >= FREE_BRIEFING_EMAIL_LIMIT
  ) {
    return {
      ok: false,
      status: "SUPPRESSED",
      reason: "The five free Morning Briefing emails have been used; upgrade to Premium to continue.",
    };
  }
  return { ok: true };
}

async function updateClaimedDelivery(delivery: LetterDeliveryDoc, update: UpdateFilter<LetterDeliveryDoc>) {
  const result = await collections.letterDeliveries.updateOne(
    {
      _id: delivery._id,
      status: "PROCESSING",
      leaseOwner: delivery.leaseOwner,
      leaseExpiresAt: { $gt: new Date() },
    },
    update,
  );
  if (!result.modifiedCount) throw new Error("Delivery lease ownership was lost.");
}

async function sendDelivery(delivery: LetterDeliveryDoc, template: LetterTemplate): Promise<"sent" | "failed" | "skipped"> {
  const now = new Date();
  if (!delivery.leaseOwner) throw new Error("Delivery lease owner is missing.");
  const renewLease = async () => {
    const leaseTime = new Date();
    const renewed = await collections.letterDeliveries.updateOne(
      {
        _id: delivery._id,
        status: "PROCESSING",
        leaseOwner: delivery.leaseOwner,
        leaseExpiresAt: { $gt: leaseTime },
      },
      { $set: { leaseExpiresAt: new Date(leaseTime.getTime() + LEASE_MS), updatedAt: leaseTime } },
    );
    if (!renewed.modifiedCount) throw new Error("Delivery lease ownership was lost.");
  };
  await renewLease();
  let leaseError: string | null = null;
  const leaseTimer = setInterval(() => {
    renewLease().catch((error: unknown) => {
      leaseError = error instanceof Error ? error.message : "Delivery lease renewal failed.";
    });
  }, Math.max(1_000, Math.floor(LEASE_MS / 3)));
  try {
  const eligibility = await recipientEligible(template, delivery);
  if (!eligibility.ok) {
    await updateClaimedDelivery(
      delivery,
      {
        $set: { status: eligibility.status, skipReason: eligibility.reason, updatedAt: now },
        $unset: { leaseOwner: "", leaseExpiresAt: "" },
      },
    );
    await attempt(delivery._id, "skipped", { detail: eligibility.reason, by: "scheduler" });
    return "skipped";
  }

  const edition = await collections.letterEditions.findOne({ _id: delivery.editionId });
  if (!edition || edition.status !== "ready") {
    const reason = edition?.skipReason ?? "Edition unavailable.";
    await updateClaimedDelivery(
      delivery,
      {
        $set: { status: "SKIPPED", skipReason: reason, updatedAt: now },
        $unset: { leaseOwner: "", leaseExpiresAt: "" },
      },
    );
    await attempt(delivery._id, "skipped", { detail: reason, by: "scheduler" });
    return "skipped";
  }

  // A reader's plan may have lapsed between planning and sending — if the
  // stored delivery format is a premium layout they can no longer access,
  // render the free fallback instead of blocking the edition outright.
  let format = normalizeFormatId(delivery.format);
  if (getFormat(format).premium && (await newsletterPlanForEmail(delivery.email)) === "free") {
    format = freeFallbackFormat(template);
  }
  if (leaseError) throw new Error(leaseError);

  const reservationId = String(delivery._id);
  const reservation =
    template.id === "briefing"
      ? await reserveBriefingFreeEmail(delivery.email, reservationId)
      : { kind: "unlimited" as const };
  if (reservation.kind === "limit" || reservation.kind === "not-subscribed") {
    const reason =
      reservation.kind === "limit"
        ? "The five free Morning Briefing emails have been used; upgrade to Premium to continue."
        : "Recipient unsubscribed since planning.";
    await updateClaimedDelivery(delivery, {
      $set: {
        status: reservation.kind === "limit" ? "SUPPRESSED" : "SKIPPED",
        skipReason: reason,
        updatedAt: new Date(),
      },
      $unset: { leaseOwner: "", leaseExpiresAt: "" },
    });
    await attempt(delivery._id, "skipped", { detail: reason, by: "scheduler" });
    return "skipped";
  }
  if (reservation.kind === "busy") {
    await updateClaimedDelivery(delivery, {
      $set: {
        status: "QUEUED",
        nextRetryAt: new Date(Date.now() + MIN_MS),
        updatedAt: new Date(),
      },
      $unset: { leaseOwner: "", leaseExpiresAt: "" },
    });
    await attempt(delivery._id, "skipped", {
      detail: "Another Morning Briefing send is being finalized.",
      by: "scheduler",
    });
    return "skipped";
  }

  await updateClaimedDelivery(delivery, {
    $set: { sendStartedAt: new Date(), updatedAt: new Date() },
  });
  const letter = newsletterForTemplate(template);
  const result = await sendEditionEmail({
    to: delivery.email,
    name: delivery.name,
    letter,
    edition: {
      id: String(edition._id),
      editionDate: edition.editionDate,
      articleSlugs: edition.articleSlugs,
    },
    format,
    deliveryId: String(delivery._id),
    letterId: template.id,
    template,
    briefingFreeFinalNotice:
      reservation.kind === "reserved" && reservation.issueNumber === FREE_BRIEFING_EMAIL_LIMIT,
  });
  if (reservation.kind === "reserved") {
    await finishBriefingFreeEmail(
      delivery.email,
      reservationId,
      result.outcome === "sent" || result.outcome === "ambiguous" ? "sent" : "failed",
    );
  }

  const base = { updatedAt: new Date(), lastAttemptAt: now };
  if (result.outcome === "sent") {
    await updateClaimedDelivery(
      delivery,
      {
        $set: {
          ...base,
          status: "SENT",
          sentAt: now,
          ...(result.messageId ? { providerMessageId: result.messageId } : {}),
        },
        $inc: { attempts: 1 },
        $unset: { leaseOwner: "", leaseExpiresAt: "", nextRetryAt: "", failReason: "", sendStartedAt: "" },
      },
    );
    await attempt(delivery._id, "sent", {
      by: "scheduler",
      providerMessageId: result.messageId,
      detail: "Accepted by provider.",
    });
    return "sent";
  }
  if (result.outcome === "ambiguous") {
    // Timeout/network failure after the request may have been accepted — do
    // NOT resend blind. Mark UNKNOWN; reconciliation or the admin decides.
    await updateClaimedDelivery(
      delivery,
      {
        $set: { ...base, status: "UNKNOWN", providerCode: "timeout", failReason: result.detail },
        $inc: { attempts: 1 },
        $unset: { leaseOwner: "", leaseExpiresAt: "", sendStartedAt: "" },
      },
    );
    await attempt(delivery._id, "failed", { by: "scheduler", detail: `Ambiguous: ${result.detail}` });
    return "failed";
  }

  const attempts = delivery.attempts + 1;
  const exhausted = !result.retryable || attempts >= DELIVERY_MAX_ATTEMPTS;
  const nextRetryAt = exhausted ? undefined : new Date(now.getTime() + backoffMs(attempts, result.retryAfterSec));
  await updateClaimedDelivery(
    delivery,
    {
      $set: {
        ...base,
        status: exhausted ? "FAILED" : "QUEUED",
        failReason: result.detail,
        ...(result.providerCode ? { providerCode: result.providerCode } : {}),
        ...(nextRetryAt ? { nextRetryAt } : {}),
      },
      $inc: { attempts: 1 },
      $unset: {
        leaseOwner: "",
        leaseExpiresAt: "",
        ...(nextRetryAt ? {} : { nextRetryAt: "" }),
        sendStartedAt: "",
      } as never,
    },
  );
  await attempt(delivery._id, exhausted ? "failed" : "retry-scheduled", {
    by: "scheduler",
    detail: result.detail,
    providerStatus: result.providerStatus,
  });
  return exhausted ? "failed" : "skipped";
  } finally {
    clearInterval(leaseTimer);
  }
}

// Atomically claim due deliveries one at a time — a lease (owner + expiry)
// instead of a lock so a crashed worker's jobs are taken over, not lost.
async function claimOne(now: Date): Promise<LetterDeliveryDoc | null> {
  return (await collections.letterDeliveries.findOneAndUpdate(
    {
      status: "QUEUED",
      scheduledAt: { $lte: now },
      $or: [{ nextRetryAt: { $exists: false } }, { nextRetryAt: { $lte: now } }],
    },
    {
      $set: {
        status: "PROCESSING",
        leaseOwner: `${workerId}:${randomUUID()}`,
        leaseExpiresAt: new Date(now.getTime() + LEASE_MS),
        updatedAt: now,
      },
    },
    { sort: { scheduledAt: 1 }, returnDocument: "after" },
  )) as LetterDeliveryDoc | null;
}

export async function runSchedulerTick(trigger: "cron" | "manual" | "reconcile"): Promise<TickResult | { error: string }> {
  await connect();
  const now = new Date();
  const lockOwner = randomUUID();

  let lock: unknown = null;
  try {
    lock = await collections.schedulerState.findOneAndUpdate(
      {
        _id: "scheduler",
        $or: [
          { runningUntil: { $exists: false } },
          { runningUntil: { $lt: now } },
        ],
      },
      {
        $set: {
          heartbeatAt: now,
          runningUntil: new Date(now.getTime() + TICK_LOCK_MS),
          runningBy: lockOwner,
          runningWorkerId: workerId,
          lastRunTrigger: trigger,
          timeZone: DEFAULT_TZ,
          lastRunStartedAt: now,
        },
      },
      { upsert: true, returnDocument: "after" },
    );
  } catch (error) {
    if ((error as { code?: number }).code === 11000) lock = null;
    else throw error;
  }
  if (!lock) return { error: "Another scheduler tick is already running." };

  let run: Awaited<ReturnType<typeof collections.schedulerRuns.insertOne>>;
  try {
    run = await collections.schedulerRuns.insertOne({
      trigger,
      workerId,
      startedAt: now,
      plannedEditions: 0,
      queued: 0,
      claimed: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      missedMarked: 0,
      errors: [],
    });
  } catch (error) {
    await collections.schedulerState.updateOne(
      { _id: "scheduler", runningBy: lockOwner },
      {
        $set: { heartbeatAt: new Date(), lastRunFinishedAt: new Date(), lastRunStatus: "error" },
        $unset: { runningUntil: "", runningBy: "", runningWorkerId: "" },
      },
    );
    throw error;
  }
  const result: TickResult = {
    runId: String(run.insertedId),
    durationMs: 0,
    plannedEditions: 0,
    queued: 0,
    claimed: 0,
    sent: 0,
    failed: 0,
    skipped: 0,
    missedMarked: 0,
    reaped: 0,
    promoted: 0,
    errors: [],
  };

  let heartbeatError: string | null = null;
  const renewLock = async () => {
    const heartbeatAt = new Date();
    const renewed = await collections.schedulerState.updateOne(
      { _id: "scheduler", runningBy: lockOwner, runningUntil: { $gt: heartbeatAt } },
      {
        $set: {
          heartbeatAt,
          runningUntil: new Date(heartbeatAt.getTime() + TICK_LOCK_MS),
        },
      },
    );
    if (!renewed.modifiedCount) throw new Error("Scheduler lock ownership was lost.");
  };
  const heartbeatTimer = setInterval(() => {
    renewLock()
      .then(() => {
        heartbeatError = null;
      })
      .catch((error: unknown) => {
        heartbeatError = error instanceof Error ? error.message : "Scheduler heartbeat renewal failed.";
      });
  }, Math.max(1_000, Math.floor(TICK_LOCK_MS / 3)));

  try {
    // 1. Take over jobs whose worker died mid-send.
    const interrupted = await collections.letterDeliveries
      .find({ status: "PROCESSING", leaseExpiresAt: { $lt: now }, sendStartedAt: { $exists: true } })
      .sort({ leaseExpiresAt: 1 })
      .limit(WORKER_BATCH)
      .toArray();
    for (const delivery of interrupted) {
      const recoveryStatus = interruptedDeliveryStatus(delivery.sendStartedAt);
      const recovered = await collections.letterDeliveries.updateOne(
        {
          _id: delivery._id,
          status: "PROCESSING",
          leaseOwner: delivery.leaseOwner,
          leaseExpiresAt: { $lt: now },
          sendStartedAt: { $exists: true },
        },
        {
          $set: {
            status: recoveryStatus,
            ...(recoveryStatus === "UNKNOWN"
              ? { failReason: "Worker lease expired while provider acceptance was unknown." }
              : {}),
            updatedAt: now,
          },
          $inc: { attempts: 1 },
          $unset: { leaseOwner: "", leaseExpiresAt: "", sendStartedAt: "" },
        },
      );
      if (recovered.modifiedCount) {
        result.reaped += 1;
        await attempt(delivery._id, "failed", {
          by: "scheduler",
          detail: "Worker lease expired during a provider send; delivery requires review.",
        });
      }
    }
    const reaped = await collections.letterDeliveries.updateMany(
      {
        status: "PROCESSING",
        leaseExpiresAt: { $lt: now },
        sendStartedAt: { $exists: false },
      },
      { $set: { status: "QUEUED", updatedAt: now }, $unset: { leaseOwner: "", leaseExpiresAt: "" } },
    );
    result.reaped += reaped.modifiedCount;

    // 2. Promote scheduled deliveries whose time has arrived.
    const promoted = await collections.letterDeliveries.updateMany(
      { status: "SCHEDULED", scheduledAt: { $lte: now } },
      { $set: { status: "QUEUED", updatedAt: now } },
    );
    result.promoted = promoted.modifiedCount;

    // 3. Past the catch-up window unattempted → MISSED (visible, retryable
    //    by an admin — never silently dropped).
    const missed = await collections.letterDeliveries.updateMany(
      {
        status: { $in: ["SCHEDULED", "QUEUED"] },
        attempts: 0,
        scheduledAt: { $lt: new Date(now.getTime() - CATCH_UP_HOURS * HOUR_MS) },
      },
      { $set: { status: "MISSED", skipReason: "Send window expired before the scheduler ran.", updatedAt: now } },
    );
    result.missedMarked = missed.modifiedCount;

    // 4. Plan: due slots → editions → delivery rows.
    const templates = await getTemplates(true);
    for (const template of templates) {
      try {
        const slots = dueSlots(
          template.schedule as Schedule,
          now,
          { catchUpHours: CATCH_UP_HOURS, lookbackDays: template.schedule.kind === "weekly" ? 14 : 7 },
        );
        for (const slot of slots) {
          const edition = await generateEdition(template, slot, now);
          if (!edition) continue;
          const { planned, missed: m } = await planEditionDeliveries(template, edition, slot, now);
          result.plannedEditions += planned;
          result.missedMarked += m;
        }
      } catch (error) {
        result.errors.push(`${template.id}: ${error instanceof Error ? error.message : "planning failed"}`);
      }
    }

    // 5. Work: claim + send up to the batch limit. Remaining jobs are picked
    //    up by the next tick — the queue is durable, nothing is lost.
    const byId = new Map(templates.map((template) => [template.id, template]));
    while (result.claimed < WORKER_BATCH) {
      if (heartbeatError) throw new Error(heartbeatError);
      const delivery = await claimOne(now);
      if (!delivery) break;
      result.claimed += 1;
      const template = byId.get(delivery.templateId) ?? (await getTemplate(delivery.templateId));
      if (!template) {
        await collections.letterDeliveries.updateOne(
          { _id: delivery._id, status: "PROCESSING", leaseOwner: delivery.leaseOwner },
          { $set: { status: "SKIPPED", skipReason: "Template removed.", updatedAt: new Date() }, $unset: { leaseOwner: "", leaseExpiresAt: "" } },
        );
        result.skipped += 1;
        continue;
      }
      try {
        const outcome = await sendDelivery(delivery, template);
        result[outcome === "sent" ? "sent" : outcome === "failed" ? "failed" : "skipped"] += 1;
      } catch (error) {
        result.failed += 1;
        const message = error instanceof Error ? error.message : "send failed";
        result.errors.push(`${delivery.email}/${delivery.templateId}: ${message}`);
        const activeDelivery = await collections.letterDeliveries.findOne({
          _id: delivery._id,
          status: "PROCESSING",
          leaseOwner: delivery.leaseOwner,
        });
        if (activeDelivery) {
          const sendMayHaveStarted = Boolean(activeDelivery.sendStartedAt);
          const released = await collections.letterDeliveries.updateOne(
            {
              _id: delivery._id,
              status: "PROCESSING",
              leaseOwner: delivery.leaseOwner,
              sendStartedAt: sendMayHaveStarted ? { $exists: true } : { $exists: false },
            },
            {
              $set: sendMayHaveStarted
                ? {
                    status: "UNKNOWN",
                    failReason: "Worker failed while provider acceptance was unknown.",
                    updatedAt: new Date(),
                  }
                : {
                    status: "QUEUED",
                    failReason: message,
                    nextRetryAt: new Date(now.getTime() + backoffMs(delivery.attempts + 1)),
                    updatedAt: new Date(),
                  },
              $inc: { attempts: 1 },
              $unset: { leaseOwner: "", leaseExpiresAt: "", sendStartedAt: "" },
            },
          );
          if (released.modifiedCount) {
            await attempt(
              delivery._id,
              sendMayHaveStarted ? "failed" : "retry-scheduled",
              { by: "scheduler", detail: sendMayHaveStarted ? "Provider acceptance is unknown; inspect before retrying." : message },
            );
          }
        }
      }
    }

    await renewLock();
    if (heartbeatError) result.errors.push(heartbeatError);
    result.durationMs = Date.now() - now.getTime();
    const runStatus = result.errors.length || result.failed ? "error" : "ok";
    await collections.schedulerRuns.updateOne(
      { _id: run.insertedId },
      {
        $set: {
          finishedAt: new Date(),
          durationMs: result.durationMs,
          status: runStatus,
          plannedEditions: result.plannedEditions,
          queued: result.queued,
          claimed: result.claimed,
          sent: result.sent,
          failed: result.failed,
          skipped: result.skipped,
          missedMarked: result.missedMarked,
          errors: result.errors,
        },
      },
    );
    const completedAt = new Date();
    const completion = await collections.schedulerState.updateOne(
      { _id: "scheduler", runningBy: lockOwner },
      {
        $set: {
          heartbeatAt: completedAt,
          ...(runStatus === "ok" ? { lastSuccessfulHeartbeatAt: completedAt } : {}),
          lastRunFinishedAt: completedAt,
          lastRunStatus: runStatus,
          lastRunId: run.insertedId,
          lastRunDurationMs: result.durationMs,
          lastRunTrigger: trigger,
        },
        $unset: { runningUntil: "", runningBy: "", runningWorkerId: "" },
      },
    );
    if (!completion.modifiedCount) {
      result.errors.push("Scheduler lock ownership was lost before completion.");
      await collections.schedulerRuns.updateOne(
        { _id: run.insertedId },
        { $set: { status: "error", errors: result.errors } },
      );
    }
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Scheduler run failed.";
    result.errors.push(message);
    result.durationMs = Date.now() - now.getTime();
    const completedAt = new Date();
    await collections.schedulerRuns.updateOne(
      { _id: run.insertedId },
      {
        $set: {
          finishedAt: completedAt,
          durationMs: result.durationMs,
          status: "error",
          plannedEditions: result.plannedEditions,
          queued: result.queued,
          claimed: result.claimed,
          sent: result.sent,
          failed: result.failed,
          skipped: result.skipped,
          missedMarked: result.missedMarked,
          errors: result.errors,
        },
      },
    );
    await collections.schedulerState.updateOne(
      { _id: "scheduler", runningBy: lockOwner },
      {
        $set: {
          heartbeatAt: completedAt,
          lastRunFinishedAt: completedAt,
          lastRunStatus: "error",
          lastRunId: run.insertedId,
          lastRunDurationMs: result.durationMs,
          lastRunTrigger: trigger,
        },
        $unset: { runningUntil: "", runningBy: "", runningWorkerId: "" },
      },
    );
    return result;
  } finally {
    clearInterval(heartbeatTimer);
  }
}

// ── Manual operations used by the admin centre ─────────────────────────────

const RETRYABLE: LetterDeliveryDoc["status"][] = ["FAILED", "MISSED", "QUEUED", "SKIPPED", "UNKNOWN", "DELAYED"];

export function retryableFilter(): Filter<LetterDeliveryDoc> {
  return {
    status: { $in: RETRYABLE },
    attempts: { $lt: DELIVERY_MAX_ATTEMPTS },
    // Never retry while another worker holds a live lease.
    $or: [
      { leaseExpiresAt: { $exists: false } },
      { leaseExpiresAt: { $lt: new Date() } },
    ],
  };
}

// Queue one delivery for resend — revalidated against subscription and
// suppression before it actually sends, so stale recipients are skipped.
export async function retryDeliveries(
  filter: Filter<LetterDeliveryDoc>,
  by: { userId?: string },
): Promise<{ ok: true; queued: number } | { error: string }> {
  await connect();
  const now = new Date();
  const eligible = await collections.letterDeliveries
    .find(
      { $and: [retryableFilter(), filter] },
      {
        projection: {
          _id: 1,
          email: 1,
          templateId: 1,
          status: 1,
          attempts: 1,
          sentAt: 1,
          providerMessageId: 1,
        },
      },
    )
    .limit(2000)
    .toArray();
  if (!eligible.length) return { error: "No eligible deliveries match that selection." };

  // Don't requeue recipients who have since unsubscribed or been suppressed.
  const emails = eligible.map((d) => d.email);
  const [suppressed, subs, sentAttempts] = await Promise.all([
    collections.suppressions.find({ email: { $in: emails } }, { projection: { email: 1 } }).toArray(),
    collections.subscribers.find({ email: { $in: emails } }).toArray(),
    collections.deliveryAttempts
      .find({ deliveryId: { $in: eligible.map((delivery) => delivery._id) }, outcome: "sent" })
      .toArray(),
  ]);
  const suppressedSet = new Set(suppressed.map((s) => s.email));
  const letterSets = new Map(
    (subs as unknown as SubscriberRow[]).map((s) => [s.email, new Set(s.letters ?? [])]),
  );
  const alreadySent = new Set(sentAttempts.map((attempt) => String(attempt.deliveryId)));
  const retryable = eligible.filter(
    (delivery) =>
      canRetryDelivery({
        status: delivery.status,
        retryableStatuses: RETRYABLE,
        attempts: delivery.attempts,
        maxAttempts: DELIVERY_MAX_ATTEMPTS,
        subscribed: letterSets.get(delivery.email)?.has(delivery.templateId) ?? false,
        suppressed: suppressedSet.has(delivery.email),
        alreadySent:
          Boolean(delivery.sentAt || delivery.providerMessageId) || alreadySent.has(String(delivery._id)),
      }),
  );
  const outcomes = await Promise.all(
    retryable.map(async (delivery) => {
      const update = await collections.letterDeliveries.updateOne(
        {
          _id: delivery._id,
          status: { $in: RETRYABLE },
          attempts: { $lt: DELIVERY_MAX_ATTEMPTS },
          $or: [{ leaseExpiresAt: { $exists: false } }, { leaseExpiresAt: { $lt: now } }],
        },
        {
          $set: { status: "QUEUED", nextRetryAt: now, source: "manual", updatedAt: now },
          $unset: { failReason: "", skipReason: "", leaseOwner: "", leaseExpiresAt: "" },
        },
      );
      if (update.modifiedCount) {
        await attempt(delivery._id, "retry-scheduled", {
          by: "admin",
          userId: by.userId,
          detail: "Manual retry queued.",
        });
      }
      return update.modifiedCount;
    }),
  );
  const queued = outcomes.reduce((total, count) => total + count, 0);
  if (!queued) {
    return {
      error: "No selected deliveries remain eligible; check subscription, suppression, delivery history, and retry limit.",
    };
  }
  return { ok: true, queued };
}

// Reconciliation: find expected sends with no delivery row, and demote
// UNKNOWN rows back to QUEUED after an admin confirms nothing was delivered.
export async function reconcileNow(): Promise<{ created: number; requeued: number }> {
  await connect();
  // Re-run the planner — it creates any missing delivery rows via the unique
  // index, which is exactly what "scheduled recipients without jobs" means.
  const tick = await runSchedulerTick("reconcile");
  if ("error" in tick) return { created: 0, requeued: 0 };
  return { created: tick.plannedEditions + tick.queued, requeued: tick.claimed };
}
