// Entitlement engine tests — plan inheritance, effective-plan resolution
// (expiry, cancellation, grace), access levels and early-access validation.
// entitlements.ts is a pure module; type-stripping Node loads it directly.
import test from "node:test";
import assert from "node:assert/strict";
import {
  accessLevelAt,
  canReadAccessLevel,
  cleanKeyTakeaways,
  cleanPreviewBlocks,
  DEFAULT_PREVIEW_BLOCKS,
  effectivePlan,
  entitlementsView,
  EARLY_ACCESS_PRESETS,
  inEarlyAccessWindow,
  MAX_EARLY_ACCESS_HOURS,
  normalizePlanId,
  planAllowsFeature,
  planAtLeast,
  sanitizeEarlyAccess,
  storedAccessLevel,
} from "../src/lib/entitlements.ts";

// ── Plan hierarchy ─────────────────────────────────────────────────────────

test("plan ranks are ordered free < premium < premium-plus", () => {
  assert.equal(planAtLeast("free", "free"), true);
  assert.equal(planAtLeast("free", "premium"), false);
  assert.equal(planAtLeast("premium", "premium"), true);
  assert.equal(planAtLeast("premium", "premium-plus"), false);
  assert.equal(planAtLeast("premium-plus", "premium"), true);
  assert.equal(planAtLeast("premium-plus", "free"), true);
});

test("unknown plan strings normalise to free — never trusted", () => {
  assert.equal(normalizePlanId("premium-plus-plus"), "free");
  assert.equal(normalizePlanId(undefined), "free");
  assert.equal(normalizePlanId(null), "free");
  assert.equal(normalizePlanId("premium"), "premium");
});

test("feature minimums give Premium Plus everything Premium has", () => {
  for (const feature of ["premium-articles", "ad-free", "premium-newsletters"]) {
    assert.equal(planAllowsFeature("premium", feature), true);
    assert.equal(planAllowsFeature("premium-plus", feature), true);
    assert.equal(planAllowsFeature("free", feature), false);
  }
  for (const feature of ["deep-dives", "article-audio", "premium-archives", "early-access"]) {
    assert.equal(planAllowsFeature("premium", feature), false);
    assert.equal(planAllowsFeature("premium-plus", feature), true);
    assert.equal(planAllowsFeature("free", feature), false);
  }
});

// ── Effective plan ─────────────────────────────────────────────────────────

test("a stored paid plan without a subscription record is honoured", () => {
  assert.equal(effectivePlan({ plan: "premium-plus" }), "premium-plus");
  assert.equal(effectivePlan({ plan: "premium" }), "premium");
  assert.equal(effectivePlan({ plan: "free" }), "free");
  assert.equal(effectivePlan(null), "free");
});

test("an ACTIVE mandate keeps the plan; terminal statuses drop to free", () => {
  const user = { plan: "premium-plus", subscription: { status: "ACTIVE" } };
  assert.equal(effectivePlan(user), "premium-plus");
  for (const status of ["CANCELLED", "COMPLETED", "EXPIRED"]) {
    assert.equal(
      effectivePlan({ plan: "premium-plus", subscription: { status } }),
      "free",
      status,
    );
  }
});

test("a cancelled mandate keeps access until the paid period ends", () => {
  const now = new Date("2026-01-10T00:00:00Z");
  const user = {
    plan: "premium",
    subscription: { status: "CANCELLED", currentPeriodEnd: "2026-01-31T00:00:00Z" },
  };
  assert.equal(effectivePlan(user, now), "premium");
  assert.equal(effectivePlan(user, new Date("2026-02-02T00:00:00Z")), "free");
});

test("a mandate plan expires when its recorded billing period ends", () => {
  const user = {
    plan: "premium",
    subscription: {
      provider: "cashfree",
      status: "ACTIVE",
      currentPeriodEnd: "2026-01-31T00:00:00Z",
    },
  };
  assert.equal(effectivePlan(user, new Date("2026-01-30T00:00:00Z")), "premium");
  assert.equal(effectivePlan(user, new Date("2026-02-01T00:00:00Z")), "free");
});

test("a grace window outranks a terminal mandate status", () => {
  const now = new Date("2026-01-10T00:00:00Z");
  const user = {
    plan: "premium-plus",
    subscription: { status: "EXPIRED", graceUntil: "2026-01-15T00:00:00Z" },
  };
  assert.equal(effectivePlan(user, now), "premium-plus");
});

// ── Access levels ──────────────────────────────────────────────────────────

test("storedAccessLevel: paid levels and legacy premium flags protect stories", () => {
  assert.equal(storedAccessLevel({ accessLevel: "premium-plus" }), "premium-plus");
  assert.equal(storedAccessLevel({ accessLevel: "premium", premium: false }), "premium");
  assert.equal(storedAccessLevel({ accessLevel: "public", premium: true }), "premium");
  assert.equal(storedAccessLevel({ accessLevel: "public", exclusive: true }), "premium");
  assert.equal(storedAccessLevel({ premium: true }), "premium");
  assert.equal(storedAccessLevel({ exclusive: true }), "premium");
  assert.equal(storedAccessLevel({ accessLevel: "public" }), "public");
  assert.equal(storedAccessLevel({}), "public");
  const stalePremiumStory = { accessLevel: "public", premium: true };
  const requiredLevel = accessLevelAt(stalePremiumStory);
  assert.equal(requiredLevel, "premium");
  assert.equal(canReadAccessLevel({ plan: "free" }, requiredLevel), false);
});

test("early-access window reports premium-plus; final access applies after", () => {
  const article = {
    accessLevel: "public",
    earlyAccess: {
      enabled: true,
      startAt: new Date("2026-01-10T00:00:00Z"),
      releaseAt: new Date("2026-01-12T00:00:00Z"),
      finalAccess: "public",
    },
  };
  assert.equal(accessLevelAt(article, new Date("2026-01-11T00:00:00Z")), "premium-plus");
  assert.equal(inEarlyAccessWindow(article, new Date("2026-01-11T00:00:00Z")), true);
  assert.equal(accessLevelAt(article, new Date("2026-01-13T00:00:00Z")), "public");
  assert.equal(inEarlyAccessWindow(article, new Date("2026-01-13T00:00:00Z")), false);
});

test("early-access with premium final access stays premium after release", () => {
  const article = {
    earlyAccess: {
      enabled: true,
      releaseAt: new Date("2026-01-12T00:00:00Z"),
      finalAccess: "premium",
    },
  };
  assert.equal(accessLevelAt(article, new Date("2026-01-13T00:00:00Z")), "premium");
});

test("canReadAccessLevel honours the effective plan, not the stored one", () => {
  const cancelled = {
    plan: "premium-plus",
    subscription: { status: "CANCELLED" },
  };
  assert.equal(canReadAccessLevel(cancelled, "premium-plus", new Date()), false);
  assert.equal(canReadAccessLevel(cancelled, "public", new Date()), true);
  assert.equal(canReadAccessLevel({ plan: "premium" }, "premium-plus"), false);
});

// ── Early-access validation ────────────────────────────────────────────────

test("breaking stories can't take an early-access window", () => {
  const result = sanitizeEarlyAccess({ enabled: true, hours: 24 }, { breaking: true });
  assert.match(result.error ?? "", /breaking/i);
});

test("preset durations land inside the supported window", () => {
  const now = new Date("2026-01-10T00:00:00Z");
  for (const hours of EARLY_ACCESS_PRESETS) {
    const result = sanitizeEarlyAccess({ enabled: true, hours }, { now, publishAt: now });
    assert.ok(result.earlyAccess, `preset ${hours}h`);
    const span = result.earlyAccess.releaseAt.getTime() - result.earlyAccess.startAt.getTime();
    assert.equal(span, hours * 3_600_000);
  }
});

test("early access is capped and must release after its start", () => {
  const now = new Date("2026-01-10T00:00:00Z");
  const tooLong = sanitizeEarlyAccess(
    { enabled: true, hours: MAX_EARLY_ACCESS_HOURS + 1 },
    { now, publishAt: now },
  );
  assert.match(tooLong.error ?? "", /hours/i);
  const backwards = sanitizeEarlyAccess(
    {
      enabled: true,
      startAt: "2026-01-10T00:00:00Z",
      releaseAt: "2026-01-09T00:00:00Z",
    },
    { now },
  );
  assert.match(backwards.error ?? "", /after/i);
});

test("early access needs a start: publish time or an explicit instant", () => {
  const missing = sanitizeEarlyAccess({ enabled: true, hours: 12 });
  assert.match(missing.error ?? "", /starts/i);
  const withPublish = sanitizeEarlyAccess(
    { enabled: true, hours: 12 },
    { publishAt: new Date("2026-01-10T08:00:00Z") },
  );
  assert.equal(
    withPublish.earlyAccess?.startAt?.toISOString(),
    "2026-01-10T08:00:00.000Z",
  );
});

test("premium-plus can't be a final release level", () => {
  const result = sanitizeEarlyAccess(
    { enabled: true, hours: 6, finalAccess: "premium-plus" },
    { publishAt: new Date() },
  );
  assert.match(result.error ?? "", /public or Premium/i);
});

// ── Deep-dive helpers + view ───────────────────────────────────────────────

test("key takeaways and preview blocks are clamped", () => {
  assert.equal(cleanKeyTakeaways([" a ", "", null, "b"]).length, 2);
  assert.equal(cleanPreviewBlocks(undefined), DEFAULT_PREVIEW_BLOCKS);
  assert.equal(cleanPreviewBlocks(99), 8);
  assert.equal(cleanPreviewBlocks(-4), 0);
});

test("entitlementsView reflects both the plan and the feature switches", () => {
  const full = entitlementsView({ plan: "premium-plus" });
  assert.equal(full.features["deep-dives"], true);
  const audioOff = entitlementsView({ plan: "premium-plus" }, { "article-audio": false });
  assert.equal(audioOff.features["article-audio"], false);
  assert.equal(audioOff.features["deep-dives"], true);
  const free = entitlementsView({ plan: "free" });
  assert.equal(free.features["early-access"], false);
});
