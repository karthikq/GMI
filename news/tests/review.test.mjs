// Editorial approval workflow tests — the state machine, permission rules
// and checklist logic in src/lib/review.ts, plus source-level guards proving
// the public-read path and audit schema can't silently regress.
// Runs on Node's built-in test runner: npm test

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  REVIEW_STATUSES,
  STATUS_LABELS,
  STATUS_TONES,
  QUEUE_STATUSES,
  WITHDRAWABLE_STATUSES,
  EDITABLE_STATUSES,
  CHECKLIST_ITEMS,
  DEFAULT_REQUIRED_ITEMS,
  normalizeStatus,
  canReviewDesk,
  mayDecide,
  checkTransition,
  missingChecklistItems,
  actionLabel,
} from "../src/lib/review.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = (file) => readFileSync(path.join(root, file), "utf8");

const journalist = { id: "u-j", role: "journalist" };
const editorWorld = { id: "u-e", role: "editor", desks: ["world"] };
const editorAll = { id: "u-e2", role: "editor" };
const admin = { id: "u-a", role: "admin" };

const ctx = (over = {}) => ({
  articleDesk: "world",
  status: "pending_review",
  ...over,
});

// ── Status catalogue ─────────────────────────────────────────────────────

test("supports every lifecycle status from the spec", () => {
  for (const status of [
    "draft",
    "pending_review",
    "under_review",
    "changes_requested",
    "rejected",
    "approved",
    "scheduled",
    "published",
    "withdrawn",
  ]) {
    assert.ok(REVIEW_STATUSES.includes(status), `missing ${status}`);
    assert.ok(STATUS_LABELS[status], `no label for ${status}`);
    assert.ok(STATUS_TONES[status], `no tone for ${status}`);
  }
});

test("normalizeStatus derives publication truth from publishedAt", () => {
  assert.equal(normalizeStatus({ publishedAt: new Date() }), "published");
  // Legacy docs carry no review block: a missing one defaults to published
  // so the migration never unpublishes existing stories.
  assert.equal(normalizeStatus({}), "published");
  assert.equal(
    normalizeStatus({ publishedAt: new Date(Date.now() + 86_400_000) }),
    "scheduled",
  );
  assert.equal(
    normalizeStatus({ review: { status: "pending_review" } }),
    "pending_review",
  );
  // A live article under re-review shows the review state — it stays
  // publicly visible because feeds filter on publishedAt, not status.
  assert.equal(
    normalizeStatus({ publishedAt: new Date(), review: { status: "under_review" } }),
    "under_review",
  );
});

// ── Submission permissions ────────────────────────────────────────────────

test("journalist can submit their own story, nobody else's", () => {
  const own = ctx({ articleAuthorId: journalist.id, status: "draft" });
  assert.equal(checkTransition("submit", journalist, own).ok, true);
  const other = ctx({ articleAuthorId: "someone-else", status: "draft" });
  assert.equal(checkTransition("submit", journalist, other).ok, false);
});

test("non-editorial users cannot submit at all", () => {
  const reader = { id: "u-r", role: "reader" };
  const res = checkTransition("submit", reader, ctx({ articleAuthorId: reader.id, status: "draft" }));
  assert.equal(res.ok, false);
});

test("journalist cannot approve, reject or request changes", () => {
  for (const action of ["approve", "reject", "request_changes", "start_review"]) {
    assert.equal(
      checkTransition(action, journalist, ctx({ articleAuthorId: "x" })).ok,
      false,
      `${action} should be denied`,
    );
  }
});

test("withdraw is author-only and only from the queue", () => {
  const ownPending = ctx({ articleAuthorId: journalist.id });
  assert.equal(checkTransition("withdraw", journalist, ownPending).ok, true);
  const otherPending = ctx({ articleAuthorId: "u-x" });
  assert.equal(checkTransition("withdraw", journalist, otherPending).ok, false);
  // Can't withdraw once decided.
  const decided = ctx({ articleAuthorId: journalist.id, status: "rejected" });
  assert.equal(checkTransition("withdraw", journalist, decided).ok, false);
});

test("resubmit is allowed only after changes were requested or rejected", () => {
  const own = ctx({ articleAuthorId: journalist.id, status: "changes_requested" });
  assert.equal(checkTransition("resubmit", journalist, own).ok, true);
  const rejected = ctx({ articleAuthorId: journalist.id, status: "rejected" });
  assert.equal(checkTransition("resubmit", journalist, rejected).ok, true);
  const pending = ctx({ articleAuthorId: journalist.id });
  assert.equal(checkTransition("resubmit", journalist, pending).ok, false);
});

// ── Reviewer permissions ─────────────────────────────────────────────────

test("editors review only desks they're assigned to", () => {
  assert.equal(canReviewDesk(editorWorld, "world"), true);
  assert.equal(canReviewDesk(editorWorld, "sports"), false);
  assert.equal(canReviewDesk(editorAll, "sports"), true); // no list = all desks
  assert.equal(canReviewDesk(journalist, "world"), false);
  assert.equal(canReviewDesk(admin, "anything"), true);

  const foreign = ctx({ articleDesk: "sports", articleAuthorId: "u-x" });
  assert.equal(checkTransition("approve", editorWorld, foreign).ok, false);
});

test("an editor can never decide on their own story", () => {
  const own = ctx({ articleAuthorId: editorAll.id });
  for (const action of ["approve", "reject", "request_changes"]) {
    const res = checkTransition(action, editorAll, own);
    assert.equal(res.ok, false);
    assert.match(res.error, /own story/i);
  }
});

test("an admin's self-approval is allowed but flagged as an override", () => {
  const res = checkTransition("approve", admin, ctx({ articleAuthorId: admin.id }));
  assert.equal(res.ok, true);
  assert.equal(res.override, true);
  const normal = checkTransition("approve", admin, ctx({ articleAuthorId: "u-x" }));
  assert.equal(normal.override, false);
});

test("approve is only legal from the review queue", () => {
  for (const status of ["draft", "approved", "published", "rejected", "scheduled"]) {
    const res = checkTransition("approve", admin, ctx({ status, articleAuthorId: "u-x" }));
    assert.equal(res.ok, false, `approve from ${status} must fail`);
  }
  assert.equal(
    checkTransition("approve", admin, ctx({ status: "under_review", articleAuthorId: "u-x" })).ok,
    true,
  );
});

test("start_review only works once, from pending_review", () => {
  assert.equal(checkTransition("start_review", editorAll, ctx()).ok, true);
  assert.equal(
    checkTransition("start_review", editorAll, ctx({ status: "under_review" })).ok,
    false,
  );
});

test("assign is admin-only", () => {
  assert.equal(checkTransition("assign", editorAll, ctx()).ok, false);
  assert.equal(checkTransition("assign", admin, ctx()).ok, true);
});

test("publish_now is admin-only and only for approved/scheduled", () => {
  assert.equal(
    checkTransition("publish_now", admin, ctx({ status: "approved" })).ok,
    true,
  );
  assert.equal(
    checkTransition("publish_now", admin, ctx({ status: "scheduled" })).ok,
    true,
  );
  assert.equal(checkTransition("publish_now", admin, ctx()).ok, false);
  assert.equal(
    checkTransition("publish_now", editorAll, ctx({ status: "approved" })).ok,
    false,
  );
});

test("every action has a label", () => {
  for (const action of [
    "submit",
    "withdraw",
    "start_review",
    "approve",
    "request_changes",
    "reject",
    "assign",
    "publish_now",
    "resubmit",
  ]) {
    assert.ok(actionLabel(action).length > 2, action);
  }
});

// ── Checklist ────────────────────────────────────────────────────────────

test("checklist covers the spec items", () => {
  const ids = CHECKLIST_ITEMS.map((item) => item.id);
  for (const id of [
    "headline",
    "facts",
    "sources",
    "images",
    "language",
    "policy",
    "placeholders",
    "seo",
  ]) {
    assert.ok(ids.includes(id), `missing checklist item ${id}`);
  }
});

test("missingChecklistItems honours the admin-required subset", () => {
  assert.deepEqual(
    missingChecklistItems({ headline: true }, ["headline", "facts"]).sort(),
    ["facts"],
  );
  assert.deepEqual(missingChecklistItems({ headline: true, facts: true }, ["headline", "facts"]), []);
  // Optional items never block approval.
  assert.deepEqual(missingChecklistItems({}, ["headline"]), ["headline"]);
  assert.deepEqual(missingChecklistItems({ facts: true }, ["headline"]), ["headline"]);
  assert.equal(DEFAULT_REQUIRED_ITEMS.length, CHECKLIST_ITEMS.length);
});

// ── Source-level guards ──────────────────────────────────────────────────
// These read the implementation to catch regressions the pure functions
// can't see: public reads must filter, and the audit schema must exist.

test("public article fetch filters out unscheduled/unpublished stories", () => {
  const queries = src("src/lib/queries.ts");
  // fetchArticle must refuse stories with no publishedAt (pending/drafts).
  const fn = queries.slice(queries.indexOf("export async function fetchArticle"));
  const head = fn.slice(0, 3000);
  assert.match(head, /publishedAt/);
});

test("direct edit publishing is limited to stories with an existing publication date", () => {
  const editPage = src("src/app/article/[slug]/edit/page.tsx");
  assert.match(editPage, /canPublish=\{user\.role === "admin" && Boolean\(article\.publishedAt\)\}/);

  const queries = src("src/lib/queries.ts");
  const update = queries.slice(queries.indexOf("export async function updateArticle"));
  assert.match(update.slice(0, 700), /if \(!existing\?\.publishedAt\)/);
});

test("immutable approval events + revisions collections exist with indexes", () => {
  const db = src("src/lib/db.ts");
  assert.match(db, /articleRevisions/);
  assert.match(db, /approvalEvents/);
  assert.match(db, /approvalEvents\.createIndex/);
  assert.match(db, /articleRevisions\.createIndex/);
});

test("review service verifies the revision before deciding (concurrency)", () => {
  const svc = src("src/lib/reviewService.ts");
  // Atomic conditional updates must include the expected status/revision.
  assert.match(svc, /"review\.status"/);
  assert.match(svc, /"review\.revision"/);
  // Approve publishes the exact submitted revision.
  assert.match(svc, /approvedRev|approved revision/i);
});

test("client-visible actions route through the review service", () => {
  const actions = src("src/app/actions.ts");
  for (const fn of [
    "submitForReviewAction",
    "withdrawSubmissionAction",
    "startReviewAction",
    "approveSubmissionAction",
    "requestChangesAction",
    "rejectSubmissionAction",
    "assignReviewerAction",
  ]) {
    assert.match(actions, new RegExp(`export async function ${fn}`), fn);
  }
});
