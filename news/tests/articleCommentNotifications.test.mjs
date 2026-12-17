import test from "node:test";
import assert from "node:assert/strict";
import { articleCommentNotificationTitle } from "../src/lib/notifications/articleCommentText.ts";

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
