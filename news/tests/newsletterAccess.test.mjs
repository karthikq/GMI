import test from "node:test";
import assert from "node:assert/strict";
const {
  briefingIssueDisposition,
  hasNewsletterTierAccess,
} = await import("../src/lib/newsletterPolicy.ts");
const { NEWSLETTERS } = await import("../src/lib/newsletters.ts");

test("newsletter catalogue has 22 tiered editions and six Premium Plus exclusives", () => {
  assert.equal(NEWSLETTERS.length, 22);
  assert.ok(NEWSLETTERS.every((letter) => ["free", "premium", "premium_plus"].includes(letter.tier)));
  assert.equal(
    NEWSLETTERS.filter((letter) => letter.tier === "premium_plus").length,
    6,
  );
  for (const name of [
    "Markets Close",
    "Weekend Longform",
    "The Opinion Desk",
    "Economy Weekly",
  ]) {
    assert.equal(
      NEWSLETTERS.find((letter) => letter.name === name)?.tier,
      "premium_plus",
    );
  }
});

test("free Morning Briefing allowance marks the fifth issue and pauses after it", () => {
  assert.equal(briefingIssueDisposition("free", 0), "allow");
  assert.equal(briefingIssueDisposition("free", 4), "final");
  assert.equal(briefingIssueDisposition("free", 5), "limit");
  assert.equal(briefingIssueDisposition("premium", 5), "unlimited");
  assert.equal(briefingIssueDisposition("premium-plus", 5), "unlimited");
});

test("Premium Plus editions reject Premium and Free plans", () => {
  assert.equal(hasNewsletterTierAccess("free", "free"), true);
  assert.equal(hasNewsletterTierAccess("premium", "premium"), true);
  assert.equal(hasNewsletterTierAccess("premium-plus", "premium"), true);
  assert.equal(hasNewsletterTierAccess("free", "premium_plus"), false);
  assert.equal(hasNewsletterTierAccess("premium", "premium_plus"), false);
  assert.equal(hasNewsletterTierAccess("premium-plus", "premium_plus"), true);
});
