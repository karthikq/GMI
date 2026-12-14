// Centralised subscription entitlements — the pure core. Plan hierarchy,
// feature mapping, effective-plan resolution and article access levels live
// here with no database or framework access so the module is unit-testable
// (tests/entitlements.test.mjs) and importable from server components,
// server actions, route handlers and client components alike.
//
// Plan inheritance: Premium includes every Free feature, Premium Plus
// includes every Premium and Free feature — expressed as a numeric rank so a
// feature only declares the minimum plan it needs.
// Explicit .ts-friendly code only — keep this file dependency-free.

// The .ts extension keeps the module loadable by type-stripping Node test
// runs (tests/entitlements.test.mjs); tsconfig allows it.
import { PLANS, type PlanId } from "./plans.ts";

export type { PlanId } from "./plans";

export const PLAN_RANK: Record<PlanId, number> = {
  free: 0,
  premium: 1,
  "premium-plus": 2,
};

export const isPlanId = (value: unknown): value is PlanId =>
  PLANS.some((plan) => plan.id === value);

// Anything unrecognised degrades to free — never trust a stored or
// client-supplied plan string without normalising it first.
export function normalizePlanId(value: unknown): PlanId {
  return isPlanId(value) ? value : "free";
}

export function planAtLeast(plan: unknown, min: PlanId): boolean {
  return PLAN_RANK[normalizePlanId(plan)] >= PLAN_RANK[min];
}

// ── Features ───────────────────────────────────────────────────────────────
// One id per gated capability. The minimum plan each needs — higher plans
// inherit it automatically through the rank comparison.
export const FEATURES = [
  "premium-articles",
  "ad-free",
  "premium-newsletters",
  "deep-dives",
  "article-audio",
  "premium-archives",
  "early-access",
] as const;

export type Feature = (typeof FEATURES)[number];

export const FEATURE_MIN_PLAN: Record<Feature, PlanId> = {
  "premium-articles": "premium",
  "ad-free": "premium",
  "premium-newsletters": "premium",
  "deep-dives": "premium-plus",
  "article-audio": "premium-plus",
  "premium-archives": "premium-plus",
  "early-access": "premium-plus",
};

// The subset of features an admin may switch off site-wide (the premium-plus
// module). Premium-tier features stay on — they predate the switchboard.
export const TOGGLEABLE_FEATURES = [
  "deep-dives",
  "article-audio",
  "premium-archives",
  "early-access",
] as const;
export type ToggleableFeature = (typeof TOGGLEABLE_FEATURES)[number];

export const isToggleableFeature = (value: unknown): value is ToggleableFeature =>
  (TOGGLEABLE_FEATURES as readonly string[]).includes(String(value));

export const FEATURE_LABELS: Record<Feature, string> = {
  "premium-articles": "Premium articles",
  "ad-free": "Ad-free reading",
  "premium-newsletters": "Premium newsletters",
  "deep-dives": "Deep-dive reports",
  "article-audio": "News audio",
  "premium-archives": "Premium archives",
  "early-access": "Early access",
};

export function planAllowsFeature(plan: unknown, feature: Feature): boolean {
  return planAtLeast(plan, FEATURE_MIN_PLAN[feature]);
}

// ── Effective plan resolution ──────────────────────────────────────────────
// Terminal statuses retained for legacy subscription records.
export const TERMINAL_MANDATE_STATUSES = new Set([
  "CANCELLED",
  "COMPLETED",
  "EXPIRED",
]);

export type SubscriptionLike = {
  status?: string;
  // Optional end-of-paid-time: a cancelled mandate's effective date or a
  // provider-reported expiry. Access lasts until this instant.
  currentPeriodEnd?: Date | string | null;
  expiresAt?: Date | string | null;
  graceUntil?: Date | string | null;
} | null | undefined;

export type UserLike = {
  plan?: string;
  subscription?: SubscriptionLike;
  role?: string;
} | null | undefined;

const asTime = (value: Date | string | null | undefined): number | null => {
  if (!value) return null;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
};

// The single decision point for "which plan is this account really on".
// Server-side subscription records win: a stored paid plan is honoured only
// while the mandate hasn't reached a terminal state, OR while a recorded
// grace/period end is still in the future. Anything else resolves to free.
export function effectivePlan(user: UserLike, now: Date = new Date()): PlanId {
  const stored = normalizePlanId(user?.plan);
  if (stored === "free") return "free";

  const sub = user?.subscription;
  // No subscription record at all: accept the stored plan — older accounts
  // and admin-granted plans legitimately have no mandate.
  if (!sub) return stored;

  const status = String(sub.status ?? "").toUpperCase();
  const graceEnd = Math.max(
    asTime(sub.currentPeriodEnd) ?? -Infinity,
    asTime(sub.expiresAt) ?? -Infinity,
    asTime(sub.graceUntil) ?? -Infinity,
  );
  if (Number.isFinite(graceEnd) && graceEnd > now.getTime()) {
    // Paid time already bought is honoured until it runs out, whatever the
    // mandate's current status (e.g. cancelled-but-active-until-period-end).
    return stored;
  }
  if (
    Number.isFinite(graceEnd) &&
    (sub.currentPeriodEnd != null || sub.expiresAt != null || sub.graceUntil != null)
  ) {
    return "free";
  }
  if (TERMINAL_MANDATE_STATUSES.has(status)) return "free";
  return stored;
}

export function canUseFeature(user: UserLike, feature: Feature, now?: Date): boolean {
  return planAtLeast(effectivePlan(user, now), FEATURE_MIN_PLAN[feature]);
}

// ── Article access levels ──────────────────────────────────────────────────
// "public" costs nothing, "premium" and "premium-plus" map onto plan ranks.
export const ACCESS_LEVELS = ["public", "premium", "premium-plus"] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];
export const isAccessLevel = (value: unknown): value is AccessLevel =>
  (ACCESS_LEVELS as readonly string[]).includes(String(value));

export function accessLevelPlan(level: AccessLevel): PlanId {
  return level === "public" ? "free" : level;
}

export type EarlyAccess = {
  enabled: boolean;
  // UTC instants. startAt mirrors publishedAt on the live doc; releaseAt is
  // when the story opens to its final access level.
  startAt?: Date | null;
  releaseAt: Date;
  finalAccess: AccessLevel;
};

export type ArticleAccessLike = {
  premium?: boolean;
  exclusive?: boolean;
  accessLevel?: string;
  earlyAccess?: {
    enabled?: boolean;
    startAt?: Date | string | null;
    releaseAt?: Date | string | null;
    finalAccess?: string;
  } | null;
};

// The access level a stored article resolves to *outside* an early-access
// window: explicit paid levels win; legacy premium/exclusive flags also
// protect stories whose access level was saved as public.
export function storedAccessLevel(article: ArticleAccessLike): AccessLevel {
  if (isAccessLevel(article.accessLevel) && article.accessLevel !== "public") {
    return article.accessLevel;
  }
  return article.premium || article.exclusive ? "premium" : "public";
}

// Access level at an instant: inside the early-access window the story is
// Premium Plus only; afterwards the configured final level applies.
export function accessLevelAt(article: ArticleAccessLike, now: Date = new Date()): AccessLevel {
  const ea = article.earlyAccess;
  if (ea?.enabled) {
    const start = asTime(ea.startAt);
    const release = asTime(ea.releaseAt);
    if (release !== null && now.getTime() < release) {
      if (start === null || now.getTime() >= start) return "premium-plus";
      // Before the early-access start the story isn't live at all — callers
      // gate visibility separately; report the strictest level defensively.
      return "premium-plus";
    }
    if (isAccessLevel(ea.finalAccess)) return ea.finalAccess;
  }
  return storedAccessLevel(article);
}

// Whether an early-access story is still inside its members-only window.
export function inEarlyAccessWindow(article: ArticleAccessLike, now: Date = new Date()): boolean {
  const release = asTime(article.earlyAccess?.releaseAt);
  return Boolean(article.earlyAccess?.enabled) && release !== null && now.getTime() < release;
}

// Can this user read the full body right now? Owner/editorial bypasses stay
// with the caller — this only answers the plan question.
export function canReadAccessLevel(
  user: UserLike,
  level: AccessLevel,
  now?: Date,
): boolean {
  return planAtLeast(effectivePlan(user, now), accessLevelPlan(level));
}

// ── Early access publishing ────────────────────────────────────────────────
export const EARLY_ACCESS_PRESETS = [6, 12, 24, 48] as const;
export const MAX_EARLY_ACCESS_HOURS = 168; // a week — beyond that it's just scheduling
export const EARLY_ACCESS_FINAL_LEVELS: AccessLevel[] = ["public", "premium"];

export type EarlyAccessInput = {
  enabled?: boolean;
  startAt?: string | null;
  // Either a preset duration or an explicit release instant.
  hours?: number | null;
  releaseAt?: string | null;
  finalAccess?: string;
};

// Validates a requested early-access spec. `publishAt` is the story's
// requested publish date — early access may start then or at a separate
// start instant. Returns UTC Dates; all comparisons are instant-based.
export function sanitizeEarlyAccess(
  input: EarlyAccessInput | undefined,
  opts: { publishAt?: Date | null; breaking?: boolean; now?: Date } = {},
): { earlyAccess?: EarlyAccess; error?: string } {
  if (!input?.enabled) return {};
  if (opts.breaking) {
    return { error: "Early access can't be enabled on a breaking-news story." };
  }
  // Every comparison is against absolute instants — opts.now is accepted for
  // interface symmetry but the window itself is timestamp-driven.
  const start = input.startAt ? new Date(input.startAt) : (opts.publishAt ?? null);
  if (!start || Number.isNaN(start.getTime())) {
    return { error: "Pick when the early-access window starts." };
  }
  let releaseAt: Date | null = null;
  if (input.releaseAt) {
    const parsed = new Date(input.releaseAt);
    if (!Number.isNaN(parsed.getTime())) releaseAt = parsed;
  }
  if (!releaseAt) {
    const hours = Number(input.hours);
    if (!Number.isFinite(hours) || hours <= 0 || hours > MAX_EARLY_ACCESS_HOURS) {
      return { error: `Pick an early-access duration up to ${MAX_EARLY_ACCESS_HOURS} hours.` };
    }
    releaseAt = new Date(start.getTime() + hours * 3_600_000);
  }
  if (releaseAt.getTime() <= start.getTime()) {
    return { error: "The public release must be after the early-access start." };
  }
  if (releaseAt.getTime() - start.getTime() > MAX_EARLY_ACCESS_HOURS * 3_600_000) {
    return { error: `Early access can't run longer than ${MAX_EARLY_ACCESS_HOURS} hours.` };
  }
  const finalAccess = isAccessLevel(input.finalAccess) ? input.finalAccess : "public";
  if (!EARLY_ACCESS_FINAL_LEVELS.includes(finalAccess)) {
    return { error: "The final release must be public or Premium — pick another level." };
  }
  return {
    earlyAccess: { enabled: true, startAt: start, releaseAt, finalAccess },
  };
}

// ── Deep-dive report fields ────────────────────────────────────────────────
export const DEEP_DIVE_TYPE = "deep-dive";
export const MAX_KEY_TAKEAWAYS = 7;
export const MAX_PREVIEW_BLOCKS = 8;
export const DEFAULT_PREVIEW_BLOCKS = 2;

export const cleanKeyTakeaways = (input: unknown): string[] =>
  (Array.isArray(input) ? input : [])
    .map((item) => String(item ?? "").trim())
    .filter(Boolean)
    .slice(0, MAX_KEY_TAKEAWAYS);

export const cleanPreviewBlocks = (input: unknown): number => {
  const n = Math.floor(Number(input));
  if (!Number.isFinite(n)) return DEFAULT_PREVIEW_BLOCKS;
  return Math.min(Math.max(n, 0), MAX_PREVIEW_BLOCKS);
};

// Whether the access flag combo is coherent — a deep-dive must sit behind
// Premium Plus by default (editors may still file it as premium/public for
// special cases; only the *recommendation* lives here).
export function recommendedAccessFor(articleType?: string): AccessLevel {
  return articleType === DEEP_DIVE_TYPE ? "premium-plus" : "public";
}

// Entitlements bundle returned to the frontend — serialisable and safe to
// embed in hydration data (it contains no protected content, just flags).
export type EntitlementsView = {
  plan: PlanId;
  features: Record<Feature, boolean>;
};

export function entitlementsView(
  user: UserLike,
  enabled?: Partial<Record<Feature, boolean>>,
  now?: Date,
): EntitlementsView {
  const plan = effectivePlan(user, now);
  const features = Object.fromEntries(
    FEATURES.map((feature) => [
      feature,
      planAllowsFeature(plan, feature) && (enabled?.[feature] ?? true),
    ]),
  ) as Record<Feature, boolean>;
  return { plan, features };
}
