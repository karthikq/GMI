import assert from "node:assert/strict";
import test from "node:test";
import { canUserComment } from "../src/lib/commentPolicy.ts";
import {
  articleCommentPushEnabled,
  resolveArticleCommentPreference,
} from "../src/lib/notifications/articleCommentPreferences.ts";

test("all signed-in users can submit article comments regardless of subscription", () => {
  assert.equal(canUserComment(null), false);
  assert.equal(canUserComment({ plan: "free", role: "reader" }), true);
  assert.equal(canUserComment({ plan: "free", role: "subscriber" }), true);
  assert.equal(canUserComment({ plan: "premium", role: "reader" }), true);
  assert.equal(canUserComment({ plan: "premium-plus", role: "reader" }), true);
  assert.equal(canUserComment({
    plan: "premium",
    role: "reader",
    subscription: { status: "EXPIRED", expiresAt: "2020-01-01T00:00:00.000Z" },
  }), true);
  assert.equal(canUserComment({ plan: "free", role: "journalist" }), true);
});

test("article-comment inbox notifications default on but preserve explicit opt-outs", () => {
  assert.equal(resolveArticleCommentPreference(undefined, undefined), true);
  assert.equal(resolveArticleCommentPreference(false, false), true);
  assert.equal(resolveArticleCommentPreference(true, true), true);
  assert.equal(resolveArticleCommentPreference(false, true), false);
});

test("article-comment push follows both the comment preference and push-channel toggle", () => {
  assert.equal(articleCommentPushEnabled({ articleComments: true, channels: { push: true } }), true);
  assert.equal(articleCommentPushEnabled({ articleComments: false, channels: { push: true } }), false);
  assert.equal(articleCommentPushEnabled({ articleComments: true, channels: { push: false } }), false);
});
