import test from "node:test";
import assert from "node:assert/strict";
import { articleCommentNotificationTitle } from "../src/lib/notifications/articleCommentText.ts";
import {
  articleCommentRecipientId,
  commentNotificationRecipientId,
} from "../src/lib/notifications/articleCommentRecipient.ts";

test("comment notification titles use commenters, not comment totals", () => {
  assert.equal(
    articleCommentNotificationTitle(1, 1, [{ displayName: "Rahul" }]),
    "Rahul commented on your article",
  );
  assert.equal(
    articleCommentNotificationTitle(5, 1, [{ displayName: "Rahul" }]),
    "Rahul posted 5 comments on your article",
  );
  assert.equal(
    articleCommentNotificationTitle(5, 2, [
      { displayName: "Rahul" },
      { displayName: "Priya" },
    ]),
    "Rahul and Priya commented on your article",
  );
  assert.equal(
    articleCommentNotificationTitle(3, 3, [
      { displayName: "Rahul" },
      { displayName: "Priya" },
      { displayName: "Asha" },
    ]),
    "Rahul, Priya and 1 other commented on your article",
  );
  assert.equal(
    articleCommentNotificationTitle(15, 10, [
      { displayName: "Rahul" },
      { displayName: "Priya" },
      { displayName: "Asha" },
    ]),
    "Rahul, Priya and 8 others commented on your article",
  );
});

test("comment notifications resolve the canonical story owner", () => {
  assert.equal(
    articleCommentRecipientId({
      createdBy: "66a000000000000000000001",
      authorId: "66a000000000000000000002",
    }),
    "66a000000000000000000001",
  );
  assert.equal(
    articleCommentRecipientId({
      authorId: "66a000000000000000000002",
    }),
    "66a000000000000000000002",
  );
});

test("nested comment notifications use reply wording", () => {
  assert.equal(
    articleCommentNotificationTitle(1, 1, [{ displayName: "Rahul" }], true),
    "Rahul replied to your comment",
  );
  assert.equal(
    articleCommentNotificationTitle(3, 1, [{ displayName: "Rahul" }], true),
    "Rahul posted 3 replies to your comment",
  );
});

test("nested comment notifications go to the parent comment author", () => {
  const article = {
    createdBy: "66a000000000000000000001",
    authorId: "66a000000000000000000002",
  };
  assert.equal(
    commentNotificationRecipientId(article, "66a000000000000000000003"),
    "66a000000000000000000003",
  );
  assert.equal(commentNotificationRecipientId(article), articleCommentRecipientId(article));
});
