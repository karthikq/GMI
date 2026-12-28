import assert from "node:assert/strict";
import test from "node:test";
import {
  clearLiveScoreCache,
  getLiveScoresWithFallback,
} from "../src/services/livescoreAdapter.js";

test("live-score adapter caches Highlightly results independently per sport", async () => {
  clearLiveScoreCache();
  let calls = 0;
  const highlightly = { matches: [{ id: "h-1" }] };
  const first = await getLiveScoresWithFallback("football", async () => {
    calls += 1;
    return highlightly;
  });
  const cached = await getLiveScoresWithFallback("football", async () => {
    calls += 1;
    throw new Error("should not be called on a fresh cache hit");
  });

  assert.deepEqual(first, { source: "highlightly", cached: false, matches: highlightly.matches });
  assert.deepEqual(cached, { source: "highlightly", cached: true, matches: highlightly.matches });
  assert.equal(calls, 1);
  clearLiveScoreCache();
});

test("live-score adapter uses RapidAPI fallback after Highlightly rate limiting", async () => {
  const previous = {
    key: process.env.RAPIDAPI_KEY,
    host: process.env.RAPIDAPI_LIVESCORE_HOST,
    fetch: globalThis.fetch,
  };
  clearLiveScoreCache();
  process.env.RAPIDAPI_KEY = "server-live-score-test-key";
  process.env.RAPIDAPI_LIVESCORE_HOST = "livescore.example.test";
  let fallbackCalls = 0;

  globalThis.fetch = async (url, options) => {
    fallbackCalls += 1;
    assert.equal(String(url), "https://livescore.example.test/livescore?sportname=football");
    assert.equal(options.headers["X-RapidAPI-Key"], "server-live-score-test-key");
    assert.equal(options.headers["X-RapidAPI-Host"], "livescore.example.test");
    return new Response(JSON.stringify([{
      match_id: 23,
      competition: { id: 8, name: "Premier League" },
      status: "LIVE",
      home_team: { id: 11, name: "North FC", short_name: "North" },
      away_team: { id: 12, name: "South FC", short_name: "South" },
      home_score: "2",
      away_score: "1",
      start_time: "2026-12-28T10:00:00Z",
    }]), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const result = await getLiveScoresWithFallback("football", async () =>
      new Response("rate limited", { status: 429 }),
    );
    assert.deepEqual(result, {
      source: "free-livescore-api",
      cached: false,
      matches: [{
        id: "23",
        sport: "football",
        league: { id: "8", name: "Premier League" },
        status: "LIVE",
        homeTeam: { id: "11", name: "North FC", shortName: "North" },
        awayTeam: { id: "12", name: "South FC", shortName: "South" },
        homeScore: "2",
        awayScore: "1",
        startTime: "2026-12-28T10:00:00.000Z",
        provider: "free-livescore-api",
      }],
    });
    assert.equal(fallbackCalls, 1);
    assert.equal(JSON.stringify(result).includes("server-live-score-test-key"), false);
  } finally {
    globalThis.fetch = previous.fetch;
    clearLiveScoreCache();
    if (previous.key === undefined) delete process.env.RAPIDAPI_KEY;
    else process.env.RAPIDAPI_KEY = previous.key;
    if (previous.host === undefined) delete process.env.RAPIDAPI_LIVESCORE_HOST;
    else process.env.RAPIDAPI_LIVESCORE_HOST = previous.host;
  }
});

test("live-score adapter serves stale data after both providers fail and returns none without stale data", async () => {
  const originalNow = Date.now;
  const previousFetch = globalThis.fetch;
  let now = originalNow();
  Date.now = () => now;
  globalThis.fetch = async () => new Response("unavailable", { status: 503 });
  clearLiveScoreCache();

  try {
    await getLiveScoresWithFallback("cricket", async () => [{ id: "old-live-score" }]);
    now += 61_000;
    const stale = await getLiveScoresWithFallback("cricket", async () => {
      throw new Error("Highlightly unavailable");
    });
    assert.deepEqual(stale, {
      source: "highlightly-stale",
      cached: true,
      matches: [{ id: "old-live-score" }],
    });

    clearLiveScoreCache();
    const none = await getLiveScoresWithFallback("basketball", async () => {
      throw new Error("Highlightly unavailable");
    });
    assert.deepEqual(none, { source: "none", cached: false, matches: [] });
  } finally {
    Date.now = originalNow;
    globalThis.fetch = previousFetch;
    clearLiveScoreCache();
  }
});

test("live-score adapter does not invoke fallback for non-retriable Highlightly client errors", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("fallback must not run");
  };
  clearLiveScoreCache();

  try {
    await assert.rejects(
      getLiveScoresWithFallback("football", async () => new Response("bad request", { status: 400 })),
      { status: 400 },
    );
  } finally {
    globalThis.fetch = previousFetch;
    clearLiveScoreCache();
  }
});
