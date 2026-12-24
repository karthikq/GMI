import assert from "node:assert/strict";
import test from "node:test";
import { dedupeTopicArticles } from "../src/lib/topicArticles.ts";

test("deduplicates topic stories by canonical ID or normalized headline", () => {
  const articles = [
    { canonicalId: "story-1", slug: "first-version", title: "Cyber-Security: SEBI Watch" },
    { canonicalId: "story-1", slug: "second-version", title: "A different headline" },
    { canonicalId: "story-3", slug: "third-version", title: "cyber security sebi watch!" },
    { canonicalId: "story-4", slug: "fourth-version", title: "A unique report" },
  ];

  assert.deepEqual(
    dedupeTopicArticles(articles).map((article) => article.slug),
    ["first-version", "fourth-version"],
  );
});
