// Automated notification rules. Rules are seeded disabled — an admin
// configures and enables each one. The tick computes due slots from each
// rule's schedule and enqueues `run-rule` jobs keyed to the rule period, so
// missed windows are caught up once and duplicate runs are impossible.
//
// Content pickers only ever use real data — published articles, actual
// engagement counts, the markets collection and newsletter editions. A rule
// with nothing honest to send records a skip; it never fabricates content.
import { ObjectId } from "mongodb";
import { collections, connect } from "../db";
import { RELEASED, fetchMarketViews } from "../queries";
import { dueSlots, type Schedule } from "../scheduler";
import { createCampaign, enqueueJob, queueCampaign, type CampaignInput } from "./engine";
import type {
  AudienceSpec,
  NotificationRuleDoc,
} from "./types";

const HOUR = 3_600_000;

type RuleSeed = Omit<NotificationRuleDoc, "_id" | "createdAt" | "updatedAt" | "lastRunAt" | "nextRunAt" | "lastResult">;

const RULE_SEEDS: RuleSeed[] = [
  {
    kind: "morningBriefing",
    name: "Morning Briefing",
    description: "One roundup of the most important stories, sent to start the day.",
    enabled: false,
    schedule: { kind: "daily", time: "07:30", timeZone: "Asia/Kolkata" },
    channels: ["IN_APP", "WEB_PUSH"],
    priority: "HIGH",
    audience: { kind: "all-push" },
    config: { minArticles: 5, maxArticles: 7, windowHours: 24, respectQuietHours: true, expiresAfterHours: 6 },
  },
  {
    kind: "eveningRoundup",
    name: "Evening Roundup",
    description: "The day's important developments in one digest.",
    enabled: false,
    schedule: { kind: "daily", time: "19:00", timeZone: "Asia/Kolkata" },
    channels: ["IN_APP", "WEB_PUSH"],
    priority: "NORMAL",
    audience: { kind: "all-push" },
    config: { minArticles: 5, maxArticles: 7, windowHours: 24, respectQuietHours: true, expiresAfterHours: 8 },
  },
  {
    kind: "deskDigest",
    name: "Desk updates",
    description: "Groups new stories by desk and notifies readers who follow them.",
    enabled: false,
    schedule: { kind: "daily", time: "18:00", timeZone: "Asia/Kolkata" },
    channels: ["IN_APP", "WEB_PUSH"],
    priority: "NORMAL",
    config: { minArticles: 2, maxArticles: 4, windowHours: 24, respectQuietHours: true, expiresAfterHours: 10 },
  },
  {
    kind: "trending",
    name: "Trending stories",
    description: "Alerts when real engagement crosses the configured threshold.",
    enabled: false,
    schedule: { kind: "daily", time: "12:00", timeZone: "Asia/Kolkata" },
    channels: ["WEB_PUSH"],
    priority: "NORMAL",
    audience: { kind: "all-push" },
    config: { minArticles: 1, maxArticles: 3, windowHours: 12, minReads: 500, respectQuietHours: true, expiresAfterHours: 6 },
  },
  {
    kind: "marketsClose",
    name: "Markets close",
    description: "Index summary after the trading session on trading days.",
    enabled: false,
    schedule: { kind: "trading", time: "15:45", timeZone: "Asia/Kolkata" },
    channels: ["IN_APP", "WEB_PUSH"],
    priority: "NORMAL",
    audience: { kind: "all-push" },
    config: { minArticles: 1, maxArticles: 1, windowHours: 6, respectQuietHours: true, expiresAfterHours: 8 },
  },
  {
    kind: "weekendReads",
    name: "Weekend reads",
    description: "Editorial picks and longform for the weekend.",
    enabled: false,
    schedule: { kind: "weekly", dayOfWeek: 6, time: "09:00", timeZone: "Asia/Kolkata" },
    channels: ["IN_APP", "WEB_PUSH"],
    priority: "NORMAL",
    audience: { kind: "all-push" },
    config: { minArticles: 3, maxArticles: 6, windowHours: 168, respectQuietHours: true, expiresAfterHours: 24 },
  },
  {
    kind: "newsletterReady",
    name: "Newsletter ready",
    description: "Alerts subscribers when a newsletter edition becomes available.",
    enabled: false,
    schedule: { kind: "daily", time: "08:00", timeZone: "Asia/Kolkata" },
    channels: ["IN_APP", "WEB_PUSH"],
    priority: "NORMAL",
    config: { minArticles: 1, maxArticles: 3, windowHours: 26, respectQuietHours: true, expiresAfterHours: 12 },
  },
  {
    kind: "bookmarkUpdate",
    name: "Bookmarked article updates",
    description: "Tells readers when a story they saved gets a significant editorial update.",
    enabled: false,
    schedule: { kind: "daily", time: "10:00", timeZone: "Asia/Kolkata" },
    channels: ["IN_APP", "WEB_PUSH"],
    priority: "NORMAL",
    config: { minArticles: 1, maxArticles: 5, windowHours: 26, respectQuietHours: true, expiresAfterHours: 12 },
  },
  {
    kind: "subscriptionExpiry",
    name: "Subscription expiry reminders",
    description: "Reminds premium readers before access lapses — once per expiry.",
    enabled: false,
    schedule: { kind: "daily", time: "11:00", timeZone: "Asia/Kolkata" },
    channels: ["IN_APP"],
    priority: "NORMAL",
    config: { minArticles: 1, maxArticles: 1, windowHours: 24, respectQuietHours: true, expiresAfterHours: 48 },
  },
];

// Seeded once; admin edits live in the DB afterwards.
export async function upsertDefaultRules(): Promise<void> {
  await connect();
  const now = new Date();
  await Promise.all(
    RULE_SEEDS.map((rule) =>
      collections.notificationRules.updateOne(
        { kind: rule.kind },
        { $setOnInsert: { ...rule, createdAt: now, updatedAt: now } },
        { upsert: true },
      ),
    ),
  );
}

export async function getRules(): Promise<NotificationRuleDoc[]> {
  await upsertDefaultRules();
  return collections.notificationRules.find({}).sort({ name: 1 }).toArray();
}

// Partial admin update — only whitelisted fields can be changed; kind, name
// and description stay fixed since they describe the rule's behaviour.
export async function updateRule(
  id: string,
  input: Record<string, unknown>,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown rule." };
  const $set: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof input.enabled === "boolean") $set.enabled = input.enabled;
  if (input.schedule && typeof input.schedule === "object") {
    const s = input.schedule as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    if (typeof s.kind === "string" && ["daily", "weekdays", "weekly", "trading", "event"].includes(s.kind)) {
      patch["schedule.kind"] = s.kind;
    }
    if (typeof s.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time)) {
      patch["schedule.time"] = s.time;
    }
    if (typeof s.timeZone === "string" && s.timeZone.trim()) {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: s.timeZone });
        patch["schedule.timeZone"] = s.timeZone;
      } catch { /* invalid zone — ignored */ }
    }
    if (typeof s.dayOfWeek === "number" && s.dayOfWeek >= 0 && s.dayOfWeek <= 6) {
      patch["schedule.dayOfWeek"] = Math.trunc(s.dayOfWeek);
    }
    Object.assign($set, patch);
  }
  if (Array.isArray(input.channels)) {
    $set.channels = input.channels.filter((c) => c === "IN_APP" || c === "WEB_PUSH");
  }
  if (typeof input.priority === "string" && ["LOW", "NORMAL", "HIGH", "URGENT"].includes(input.priority)) {
    $set.priority = input.priority;
  }
  if (Array.isArray(input.audienceDesks)) {
    $set.audienceDesks = input.audienceDesks.map(String).filter(Boolean).slice(0, 60);
  }
  if (input.config && typeof input.config === "object") {
    const c = input.config as Record<string, unknown>;
    const clamp = (v: unknown, lo: number, hi: number, fb: number) =>
      Math.min(Math.max(Math.trunc(Number(v)) || fb, lo), hi);
    if (typeof c.minArticles === "number") $set["config.minArticles"] = clamp(c.minArticles, 1, 20, 3);
    if (typeof c.maxArticles === "number") $set["config.maxArticles"] = clamp(c.maxArticles, 1, 20, 6);
    if (typeof c.windowHours === "number") $set["config.windowHours"] = clamp(c.windowHours, 1, 168, 24);
    if (typeof c.minReads === "number") $set["config.minReads"] = clamp(c.minReads, 0, 1_000_000, 0);
    if (typeof c.respectQuietHours === "boolean") $set["config.respectQuietHours"] = c.respectQuietHours;
    if (typeof c.expiresAfterHours === "number") $set["config.expiresAfterHours"] = clamp(c.expiresAfterHours, 1, 720, 24);
  }
  const result = await collections.notificationRules.updateOne({ _id: new ObjectId(id) }, { $set });
  return result.matchedCount ? { ok: true } : { error: "Unknown rule." };
}

// Every enabled rule's due slots become durable jobs. The job key carries the
// period so an overdue rule runs once, and a fresh rule doesn't backfill
// history (slots older than the catch-up window are simply skipped).
export async function planDueRules(now: Date): Promise<number> {
  const rules = await collections.notificationRules.find({ enabled: true }).toArray();
  let planned = 0;
  for (const rule of rules) {
    const slots = dueSlots(rule.schedule as Schedule, now, { catchUpHours: 24, lookbackDays: 7 });
    for (const slot of slots.slice(0, 3)) {
      if (slot.missed) continue;
      const result = await enqueueJob({
        kind: "run-rule",
        idempotencyKey: `rule:${String(rule._id)}:${slot.periodKey}`,
        runAt: slot.scheduledAt,
        payload: { ruleId: String(rule._id) },
      });
      if ("ok" in result) planned += 1;
    }
    await collections.notificationRules.updateOne(
      { _id: rule._id },
      {
        $set: {
          nextRunAt: slots.filter((s) => !s.missed).at(-1)?.scheduledAt ?? rule.nextRunAt,
          updatedAt: now,
        },
      },
    );
  }
  return planned;
}

// ── Content pickers ────────────────────────────────────────────────────────

async function recentArticles({
  windowHours,
  desks,
  limit,
  minReads,
}: {
  windowHours: number;
  desks?: string[];
  limit: number;
  minReads?: number;
}) {
  const since = new Date(Date.now() - windowHours * HOUR);
  const filter: Record<string, unknown> = {
    publishedAt: { $gte: since, $lte: new Date() },
    // Members-first embargo — notifications never promote a story before
    // its public release instant.
    $and: [RELEASED()],
  };
  if (desks?.length) filter.section = { $in: desks };
  if (minReads) filter.reads = { $gte: minReads };
  return (await collections.articles
    .find(filter, { projection: { body: 0 } })
    .sort({ reads: -1, publishedAt: -1 })
    .limit(limit * 3)
    .toArray()) as unknown as {
    slug: string;
    title: string;
    image?: string;
    section: string;
    reads: number;
    featured?: boolean;
    publishedAt: Date;
  }[];
}

const articleUrl = (slug: string) => `/article/${slug}`;

type Picked = {
  content: CampaignInput["content"];
  extra: Partial<Pick<CampaignInput, "articleSlugs" | "desk" | "meta">>;
};

function roundupContent(
  label: string,
  articles: { slug: string; title: string; image?: string }[],
  url: string,
): Picked {
  const preview = articles.slice(0, 3).map((a) => a.title);
  return {
    content: {
      title: `${label} — ${articles.length} ${articles.length === 1 ? "story" : "stories"}`,
      body: preview.join(" · "),
      url,
      ...(articles[0]?.image ? { image: articles[0].image } : {}),
    },
    extra: {
      articleSlugs: articles.map((a) => a.slug),
      meta: { count: articles.length, preview },
    },
  };
}

// Builds the campaign(s) for one rule run. Returns skip reasons honestly —
// no content is ever invented to satisfy a rule.
async function buildRuleCampaigns(rule: NotificationRuleDoc, now: Date): Promise<{ campaigns: { input: CampaignInput; refId?: string }[]; note: string }> {
  const cfg = rule.config;
  const hours = Math.min(Math.max(cfg.windowHours || 24, 1), 24 * 30);
  const min = Math.max(cfg.minArticles || 1, 1);
  const max = Math.min(Math.max(cfg.maxArticles || 5, min), 10);
  const expiresAt = new Date(now.getTime() + (cfg.expiresAfterHours || 12) * HOUR);
  const base = {
    priority: rule.priority,
    channels: rule.channels,
    expiresAt,
    timeZone: rule.schedule.timeZone,
  };
  const audience: AudienceSpec = rule.audience ?? { kind: "all-push" };

  switch (rule.kind) {
    case "morningBriefing":
    case "eveningRoundup": {
      const label = rule.kind === "morningBriefing" ? "The Morning Briefing" : "Evening Roundup";
      const articles = (await recentArticles({ windowHours: hours, limit: max })).slice(0, max);
      if (articles.length < min) {
        return { campaigns: [], note: `Only ${articles.length} stories in the last ${hours}h (need ${min}).` };
      }
      const picked = roundupContent(label, articles, "/");
      return {
        campaigns: [{
          input: {
            ...base,
            name: `${label} ${now.toISOString().slice(0, 10)}`,
            type: "ARTICLE_ROUNDUP",
            content: picked.content,
            ...picked.extra,
            audience,
          },
        }],
        note: `${articles.length} stories.`,
      };
    }
    case "deskDigest": {
      const articles = await recentArticles({ windowHours: hours, desks: rule.audienceDesks, limit: 60 });
      const byDesk = new Map<string, typeof articles>();
      for (const article of articles) {
        const list = byDesk.get(article.section) ?? [];
        list.push(article);
        byDesk.set(article.section, list);
      }
      const campaigns: { input: CampaignInput }[] = [];
      for (const [desk, list] of byDesk) {
        const picked = list.slice(0, max);
        if (picked.length < min) continue;
        const roundup = roundupContent(`New on the ${desk} desk`, picked, `/${desk}`);
        campaigns.push({
          input: {
            ...base,
            name: `Desk update: ${desk} ${now.toISOString().slice(0, 10)}`,
            type: "DESK_UPDATE",
            content: roundup.content,
            ...roundup.extra,
            desk,
            audience: { kind: "desks", desks: [desk] },
          },
        });
      }
      return campaigns.length
        ? { campaigns, note: `${campaigns.length} desk digests.` }
        : { campaigns: [], note: "No desk crossed the minimum article count." };
    }
    case "trending": {
      const articles = await recentArticles({
        windowHours: hours,
        minReads: cfg.minReads ?? 500,
        limit: max,
      });
      // Skip stories already featured in a trending notification — readers
      // shouldn't be alerted twice about the same article.
      const seen = new Set(
        (
          await collections.notifications
            .find({ type: "TRENDING", articleSlugs: { $exists: true } }, { projection: { articleSlugs: 1 } })
            .toArray()
        ).flatMap((doc) => doc.articleSlugs ?? []),
      );
      const fresh = articles.filter((a) => !seen.has(a.slug)).slice(0, max);
      if (fresh.length < min) {
        return { campaigns: [], note: "No new stories crossed the trending threshold." };
      }
      const roundup = roundupContent("Trending now", fresh, "/");
      return {
        campaigns: [{
          input: {
            ...base,
            name: `Trending ${now.toISOString().slice(0, 10)}`,
            type: "TRENDING",
            content: roundup.content,
            ...roundup.extra,
            audience,
          },
        }],
        note: `${fresh.length} trending stories.`,
      };
    }
    case "marketsClose": {
      const views = await fetchMarketViews().catch(() => null);
      const top = (views ?? []).filter((v) => Number.isFinite(v.change)).slice(0, 3);
      if (!top.length) {
        return { campaigns: [], note: "Market data unavailable — skipped rather than guessed." };
      }
      const line = top
        .map((v) => `${v.name} ${(v.change ?? 0) >= 0 ? "▲" : "▼"}${Math.abs(v.change ?? 0).toFixed(2)}%`)
        .join(" · ");
      return {
        campaigns: [{
          input: {
            ...base,
            name: `Markets close ${now.toISOString().slice(0, 10)}`,
            type: "MARKET_UPDATE",
            content: {
              title: "Markets close",
              body: line,
              url: "/markets",
            },
            audience,
          },
        }],
        note: line,
      };
    }
    case "weekendReads": {
      const articles = (await recentArticles({ windowHours: hours, limit: max }))
        .filter((a) => a.section === "longform" || a.featured)
        .slice(0, max);
      if (articles.length < min) {
        return { campaigns: [], note: `Only ${articles.length} longform picks this week.` };
      }
      const roundup = roundupContent("Weekend reads", articles, "/longform");
      return {
        campaigns: [{
          input: {
            ...base,
            name: `Weekend reads ${now.toISOString().slice(0, 10)}`,
            type: "EDITORIAL_PICK",
            content: roundup.content,
            ...roundup.extra,
            audience,
          },
        }],
        note: `${articles.length} picks.`,
      };
    }
    case "newsletterReady": {
      const since = new Date(now.getTime() - hours * HOUR);
      const editions = await collections.letterEditions
        .find({ status: "ready", createdAt: { $gte: since } })
        .sort({ createdAt: -1 })
        .limit(max)
        .toArray();
      const campaigns: { input: CampaignInput; refId: string }[] = [];
      for (const edition of editions) {
        const already = await collections.notificationCampaigns.findOne({
          source: "rule",
          ruleId: String(rule._id),
          refId: String(edition._id),
        });
        if (already) continue;
        campaigns.push({
          refId: String(edition._id),
          input: {
            ...base,
            name: `Newsletter ready: ${edition.subject}`,
            type: "NEWSLETTER",
            content: {
              title: edition.subject,
              body: `${edition.articleCount} stories in this edition.`,
              url: "/newsletters",
            },
            audience: { kind: "newsletter", letterId: edition.templateId },
          },
        });
      }
      return campaigns.length
        ? { campaigns, note: `${campaigns.length} edition alerts.` }
        : { campaigns: [], note: "No new editions to announce." };
    }
    case "bookmarkUpdate": {
      const since = new Date(now.getTime() - hours * HOUR);
      const articles = await collections.articles
        .find({ majorUpdateAt: { $gte: since } }, { projection: { slug: 1, title: 1, majorUpdateAt: 1 } })
        .limit(max)
        .toArray();
      const campaigns: { input: CampaignInput }[] = [];
      for (const article of articles) {
        const already = await collections.notificationCampaigns.findOne({
          source: "rule",
          ruleId: String(rule._id),
          refId: `${article.slug}:${new Date(article.majorUpdateAt).toISOString()}`,
        });
        if (already) continue;
        const bookmarks = await collections.bookmarks
          .find({ slug: article.slug }, { projection: { userId: 1 } })
          .toArray();
        const userIds = bookmarks.map((b) => String(b.userId)).filter((id) => ObjectId.isValid(id));
        if (!userIds.length) continue;
        campaigns.push({
          input: {
            ...base,
            name: `Bookmark update: ${article.slug}`,
            type: "BOOKMARKED_ARTICLE_UPDATE",
            content: {
              title: "A story you saved was updated",
              body: article.title,
              url: articleUrl(article.slug),
            },
            articleSlug: article.slug,
            audience: { kind: "users", userIds },
          },
        });
      }
      return campaigns.length
        ? { campaigns, note: `${campaigns.length} bookmark alerts.` }
        : { campaigns: [], note: "No significant updates to bookmarked stories." };
    }
    case "subscriptionExpiry": {
      // Premium accounts whose mandate is already cancelled/expired — the
      // honest proxy for "access ends soon" in this billing model.
      const users = await collections.users
        .find(
          {
            plan: { $in: ["premium", "premium-plus"] },
            "subscription.status": { $in: ["CANCELLED", "EXPIRED", "BANK_APPROVAL_PENDING"] },
          },
          { projection: { _id: 1 } },
        )
        .limit(500)
        .toArray();
      const period = now.toISOString().slice(0, 7); // one reminder per user per month
      const reminded = rule.config.reminded ?? {};
      const fresh = users.filter((u) => reminded[String(u._id)] !== period);
      if (!fresh.length) return { campaigns: [], note: "No new expiring subscriptions." };
      const userIds = fresh.map((u) => String(u._id));
      for (const u of fresh) reminded[String(u._id)] = period;
      await collections.notificationRules.updateOne(
        { _id: rule._id },
        { $set: { "config.reminded": reminded, updatedAt: now } },
      );
      return {
        campaigns: [{
          input: {
            ...base,
            name: `Subscription expiry ${period}`,
            type: "SUBSCRIPTION",
            content: {
              title: "Your Premium access is ending",
              body: "Your paid plan is set to end soon — renew to keep premium stories and newsletters.",
              url: "/subscribe",
            },
            audience: { kind: "users", userIds },
          },
        }],
        note: `${fresh.length} reminders.`,
      };
    }
    default:
      return { campaigns: [], note: "Unknown rule." };
  }
}

// Runs one rule job: build campaigns, create them as COMPLETED-through the
// normal queue path, and record the outcome on the rule.
export async function executeRule(ruleId: string): Promise<{ ok: true; note: string } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(ruleId)) return { error: "Unknown rule." };
  const rule = await collections.notificationRules.findOne({ _id: new ObjectId(ruleId) });
  if (!rule) return { error: "Unknown rule." };
  const now = new Date();
  try {
    const { campaigns, note } = await buildRuleCampaigns(rule, now);
    for (const { input, refId } of campaigns) {
      const created = await createCampaign(
        input,
        { id: "", email: "", name: rule.name },
        { source: "rule", ruleId: String(rule._id) },
      );
      if ("error" in created) continue;
      if (refId) {
        await collections.notificationCampaigns.updateOne(
          { _id: new ObjectId(created.id) },
          { $set: { refId } },
        );
      }
      await queueCampaign(created.id, undefined);
    }
    await collections.notificationRules.updateOne(
      { _id: rule._id },
      { $set: { lastRunAt: now, lastResult: note, updatedAt: now } },
    );
    return { ok: true, note };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Rule failed.";
    await collections.notificationRules.updateOne(
      { _id: rule._id },
      { $set: { lastRunAt: now, lastResult: `Error: ${message}`, updatedAt: now } },
    );
    return { error: message };
  }
}
