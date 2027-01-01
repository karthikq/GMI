import test from "node:test";
import assert from "node:assert/strict";
import {
  isAuthFlowPath,
  resolveAuthReturnTo,
  signInLinkReturnTarget,
} from "../src/lib/authReturnTo.ts";

test("explicit next target takes precedence over the stored page", () => {
  assert.equal(
    resolveAuthReturnTo("/article/story?view=comments", "/profile"),
    "/article/story?view=comments",
  );
});

test("a stored page is used when no explicit target is supplied", () => {
  assert.equal(resolveAuthReturnTo(undefined, "/profile?tab=saved"), "/profile?tab=saved");
});

test("unsafe explicit targets are rejected rather than falling back", () => {
  assert.equal(resolveAuthReturnTo("//example.com", "/profile"), "/");
});

test("missing explicit and stored targets default to the home page", () => {
  assert.equal(resolveAuthReturnTo(undefined, null), "/");
});

test("auth pages are never used as post-auth return destinations", () => {
  assert.equal(resolveAuthReturnTo(undefined, "/forgot-password"), "/");
  assert.equal(resolveAuthReturnTo("/check-email", "/article/story"), "/");
});

test("sign-in links from auth-flow pages do not replace the original return target", () => {
  assert.equal(signInLinkReturnTarget("/forgot-password", "/forgot-password"), null);
  assert.equal(isAuthFlowPath("/verify-email/success"), true);
});

test("sign-in links from content pages capture the full internal path", () => {
  assert.equal(
    signInLinkReturnTarget("/article/story", "/article/story?tab=comments#thread"),
    "/article/story?tab=comments#thread",
  );
});
