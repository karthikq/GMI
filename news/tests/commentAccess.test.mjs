import assert from "node:assert/strict";
import test from "node:test";
import { canUserComment } from "../src/lib/commentPolicy.ts";
import { resolveArticleCommentPreference } from "../src/lib/notifications/articleCommentPreferences.ts";

test("only paid readers and editorial staff can submit article comments", () => {
  assert.equal(canUserComment(null), false);
  assert.equal(canUserComment({ plan: "free", role: "reader" }), false);
  assert.equal(canUserComment({ plan: "premium", role: "reader" }), true);
  assert.equal(canUserComment({ plan: "premium-plus", role: "reader" }), true);
  assert.equal(canUserComment({
    plan: "premium",
    role: "reader",
    subscription: { status: "EXPIRED", expiresAt: "2020-01-01T00:00:00.000Z" },
  }), false);
  assert.equal(canUserComment({ plan: "free", role: "journalist" }), true);
});

test("article-comment inbox notifications default on but preserve explicit opt-outs", () => {
  assert.equal(resolveArticleCommentPreference(undefined, undefined), true);
  assert.equal(resolveArticleCommentPreference(false, false), true);
  assert.equal(resolveArticleCommentPreference(true, true), true);
  assert.equal(resolveArticleCommentPreference(false, true), false);
});
