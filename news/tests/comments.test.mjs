import test from "node:test";
import assert from "node:assert/strict";
import { shouldRequireCommentApproval } from "../src/lib/commentPolicy.ts";

test("comment plain text removes markup and control characters", () => {
  const plainText = (value) =>
    typeof value === "string"
      ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
          .replace(/<[^>]*>/g, "")
          .replace(/\r\n?/g, "\n")
          .trim()
          .slice(0, 2000)
      : "";
  assert.equal(plainText("<script>alert(1)</script>Hello"), "alert(1)Hello");
  assert.equal(plainText("  A\r\nB  "), "A\nB");
});

test("comment defaults preserve existing articles", () => {
  const normalize = (article) => ({
    commentsEnabled: article.commentsEnabled !== false,
    commentModeration: ["pre", "post"].includes(article.commentModeration)
      ? article.commentModeration
      : "inherit",
    commentCount: Number(article.commentCount ?? 0),
  });

  test("only free non-editorial users require pre-moderation", () => {
    assert.equal(shouldRequireCommentApproval({ plan: "free", role: "reader" }, "pre"), true);
    assert.equal(shouldRequireCommentApproval({ plan: "free", role: "reader" }, "post"), false);
    assert.equal(shouldRequireCommentApproval({ plan: "premium", role: "reader" }, "pre"), false);
    assert.equal(shouldRequireCommentApproval({ plan: "free", role: "journalist" }, "pre"), false);
  });
  assert.deepEqual(normalize({}), {
    commentsEnabled: true,
    commentModeration: "inherit",
    commentCount: 0,
  });
});
