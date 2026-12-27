import test from "node:test";
import assert from "node:assert/strict";
import {
  formatMatchTimeIST,
  normalizeHighlightlyMatches,
  todayInIST,
} from "../src/lib/highlightlyMatches.ts";

test("normalizes Highlightly football matches and live status from nested team data", () => {
  const matches = normalizeHighlightlyMatches({
    data: [{
      id: 123,
      date: "2026-12-27T14:00:00Z",
      league: { name: "Premier League" },
      homeTeam: { name: "Home FC", code: "HOM", logo: "https://example.com/home.png" },
      awayTeam: { name: "Away FC", shortName: "AWY" },
      homeScore: 2,
      awayScore: 1,
      status: { code: "LIVE" },
    }],
  }, "football");

  assert.equal(matches.length, 1);
  assert.equal(matches[0].competition, "Premier League");
  assert.equal(matches[0].homeCode, "HOM");
  assert.equal(matches[0].homeLogo, "https://example.com/home.png");
  assert.equal(matches[0].homeScore, "2");
  assert.equal(matches[0].awayScore, "1");
  assert.equal(matches[0].status, "LIVE");
  assert.equal(matches[0].state, "live");
  assert.match(formatMatchTimeIST(matches[0].scheduledAt), /2026/);
});

test("normalizes cricket innings and break statuses from a wrapped response", () => {
  const matches = normalizeHighlightlyMatches({
    response: [{
      matchId: "test-1",
      dateTime: "2026-12-27T08:00:00Z",
      series: { shortName: "Border-Gavaskar Trophy" },
      teams: ["India", "Australia"],
      score: [{ r: 145, w: 4, o: 28.2 }, { r: 87, w: 2, o: 19 }],
      status: "Lunch break",
    }],
  }, "cricket");

  assert.equal(matches.length, 1);
  assert.equal(matches[0].competition, "Border-Gavaskar Trophy");
  assert.equal(matches[0].homeName, "India");
  assert.equal(matches[0].homeScore, "145/4 (28.2 ov)");
  assert.equal(matches[0].awayScore, "87/2 (19 ov)");
  assert.equal(matches[0].status, "LUNCH");
  assert.equal(matches[0].state, "live");
});

test("filters malformed records and formats today's date as an IST calendar date", () => {
  assert.deepEqual(normalizeHighlightlyMatches({ data: [null, {}] }, "hockey"), []);
  assert.match(todayInIST(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(formatMatchTimeIST(null), "Time TBC");
});
