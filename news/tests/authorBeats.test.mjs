import assert from "node:assert/strict";
import test from "node:test";
import {
  AUTHOR_BEATS,
  DEFAULT_BEAT_CONFIG,
  DEFAULT_BEAT_DATA,
  cleanStringList,
  isAuthorBeat,
  normalizeBeatConfig,
  normalizeBeatData,
} from "../src/lib/authorBeats.ts";
import { boundedInteger } from "../src/lib/apiParams.ts";

test("author beat schema has the supported values and a safe default", () => {
  assert.deepEqual(AUTHOR_BEATS, [
    "markets",
    "health",
    "sports",
    "daily-news",
    "politics",
    "technology",
    "entertainment",
    "general",
  ]);
  assert.equal(isAuthorBeat("markets"), true);
  assert.equal(isAuthorBeat("root"), false);
  assert.deepEqual(DEFAULT_BEAT_CONFIG, {
    showEquitiesWatch: false,
    showPolicyTracker: false,
    showSeriesHub: false,
    showCityDesks: false,
  });
  assert.deepEqual(DEFAULT_BEAT_DATA, { trackedTickers: [], cityDesks: [], seriesTag: "" });
});

test("beat configuration ignores malformed stored values and applies defaults", () => {
  assert.deepEqual(
    normalizeBeatConfig({ showEquitiesWatch: true, showCityDesks: "yes", unsafe: true }),
    {
      showEquitiesWatch: true,
      showPolicyTracker: false,
      showSeriesHub: false,
      showCityDesks: false,
    },
  );
});

test("beat data trims, de-duplicates and bounds stored lists", () => {
  assert.deepEqual(cleanStringList([" Bengaluru ", "Bengaluru", "", "Mumbai"], 2, 20), [
    "Bengaluru",
    "Mumbai",
  ]);
  assert.deepEqual(
    normalizeBeatData({ trackedTickers: [" nifty ", "NIFTY"], cityDesks: [" Delhi "], seriesTag: "  elections " }),
    { trackedTickers: ["NIFTY"], cityDesks: ["Delhi"], seriesTag: "elections" },
  );
});

test("API pagination clamps bounds and rejects non-finite input", () => {
  assert.equal(boundedInteger("Infinity", 1, 1, 100), 1);
  assert.equal(boundedInteger("0", 1, 1, 100), 1);
  assert.equal(boundedInteger("500", 20, 1, 100), 100);
  assert.equal(boundedInteger("7.9", 1, 1, 100), 7);
});
