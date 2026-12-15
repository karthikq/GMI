import assert from "node:assert/strict";
import test from "node:test";
import {
  articleSimilarity,
  classifyPriority,
  extractNamedEntities,
  isSyndicatedCopy,
  priorityScore,
  trendingScore,
} from "../../server/src/newsroom.js";

const publishedAt = new Date("2026-12-15T08:00:00.000Z");

test("clustering recognizes paraphrased coverage but rejects shared-keyword events", () => {
  const first = {
    title: "RBI cuts repo rate after inflation falls",
    summary: "Reserve Bank of India monetary policy committee lowers benchmark rate.",
    publishedAt,
    url: "https://rbi.org.in/press/rate",
    sourceId: "rbi",
  };
  const sameEvent = {
    title: "Reserve Bank of India lowers key lending rate",
    summary: "The monetary policy committee cut the benchmark repo rate as inflation eased.",
    publishedAt: new Date(publishedAt.getTime() + 20 * 60_000),
    url: "https://news.example.in/economy/rate",
    sourceId: "wire",
  };
  const unrelatedEvent = {
    title: "RBI launches a new digital payment portal",
    summary: "Reserve Bank introduces an online service for payment users.",
    publishedAt: new Date(publishedAt.getTime() + 20 * 60_000),
    url: "https://news.example.in/technology/portal",
    sourceId: "wire",
  };

  assert.ok(articleSimilarity(first, sameEvent) >= 0.62);
  assert.equal(articleSimilarity(first, unrelatedEvent), 0);
  assert.ok(extractNamedEntities(sameEvent.title).includes("rbi"));
});

test("syndicated copies do not count as separate source confirmations", () => {
  const original = {
    title: "Cyclone warning issued for coastal districts",
    summary: "The weather office issued a warning for coastal districts on Tuesday.",
    url: "https://publisher-a.example/news/cyclone",
    sourceId: "source-a",
    publishedAt,
  };
  const syndicated = {
    ...original,
    url: "https://publisher-b.example/india/cyclone",
    sourceId: "source-b",
  };
  assert.ok(isSyndicatedCopy(syndicated, [original]));

  const scoring = priorityScore({
    now: new Date(publishedAt.getTime() + 5 * 60_000),
    articles: [
      { ...original, discoveredAt: publishedAt },
      { ...syndicated, syndicatedCopy: true, discoveredAt: publishedAt },
    ],
    sourceRecords: [
      { _id: "source-a", credibilityScore: 80 },
      { _id: "source-b", credibilityScore: 80 },
    ],
  });
  assert.equal(scoring.independentSourceCount, 1);
  assert.ok(scoring.score >= 0 && scoring.score <= 100);
});

test("priority thresholds and trend growth scoring are deterministic", () => {
  assert.equal(classifyPriority(85), "critical");
  assert.equal(classifyPriority(70), "high");
  assert.equal(classifyPriority(40), "medium");
  assert.equal(classifyPriority(39), "low");

  const now = new Date(publishedAt.getTime() + 60 * 60_000);
  const slower = trendingScore({
    recentStories: 2,
    previousStories: 2,
    sourceCount: 2,
    newestAt: now,
    now,
  });
  const faster = trendingScore({
    recentStories: 5,
    previousStories: 1,
    sourceCount: 4,
    newestAt: now,
    now,
  });
  assert.ok(faster > slower);
});
