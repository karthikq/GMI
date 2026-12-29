import test from "node:test";
import assert from "node:assert/strict";
import {
  formatMatchTimeIST,
  normalizeHighlightlyMatches,
  normalizeHighlightlyPlayers,
  todayInIST,
} from "../src/lib/highlightlyMatches.ts";

test("normalizes Highlightly football matches and live status from nested team data", () => {
  const matches = normalizeHighlightlyMatches({
    data: [{
      id: 123,
      date: "2026-12-27T14:00:00Z",
      league: { id: 39, name: "Premier League", logo: "https://example.com/league.png" },
      homeTeam: { id: 10, name: "Home FC", shortName: "Home", code: "HOM", logo: "https://example.com/home.png" },
      awayTeam: { id: 11, name: "Away FC", shortName: "AWY" },
      homeScore: 2,
      awayScore: 1,
      status: { code: "LIVE" },
    }],
  }, "football");

  assert.equal(matches.length, 1);
  assert.equal(matches[0].competition, "Premier League");
  assert.equal(matches[0].competitionId, "39");
  assert.equal(matches[0].competitionLogo, "https://example.com/league.png");
  assert.equal(matches[0].homeCode, "Home");
  assert.equal(matches[0].homeTeamId, "10");
  assert.equal(matches[0].awayTeamId, "11");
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
      series: { id: 1234, shortName: "Border-Gavaskar Trophy", logo_url: "https://example.com/series.png" },
      teams: ["India", "Australia"],
      score: [{ r: 145, w: 4, o: 28.2 }, { r: 87, w: 2, o: 19 }],
      status: "Lunch break",
    }],
  }, "cricket");

  assert.equal(matches.length, 1);
  assert.equal(matches[0].competition, "Border-Gavaskar Trophy");
  assert.equal(matches[0].competitionId, "1234");
  assert.equal(matches[0].competitionLogo, "https://example.com/series.png");
  assert.equal(matches[0].homeName, "India");
  assert.equal(matches[0].homeScore, "145/4 (28.2 ov)");
  assert.equal(matches[0].awayScore, "87/2 (19 ov)");
  assert.equal(matches[0].status, "LUNCH");
  assert.equal(matches[0].state, "live");
});

test("maps league IDs, score extras and live minute and period details", () => {
  const [match] = normalizeHighlightlyMatches({
    data: [{
      id: "live-football",
      league: { id: 39, name: "Premier League" },
      homeTeam: { name: "Home FC", code: "HOM" },
      awayTeam: { name: "Away FC" },
      homeScore: { goals: 2, penalties: 4, aggregate: 3 },
      status: { code: "LIVE", elapsed: 74, periodName: "Second Half" },
    }],
  }, "football");

  assert.equal(match.competitionId, "39");
  assert.equal(match.competition, "Premier League");
  assert.equal(match.homeScore, "2 · Pens 4 · Agg 3");
  assert.equal(match.homeCode, "HOM");
  assert.equal(match.awayCode, "AWA");
  assert.equal(match.statusDetail, "74' · Second Half");
});

test("maps scores nested in result and team-keyed score payloads", () => {
  const [match] = normalizeHighlightlyMatches({
    data: [{
      id: "nested-football-score",
      teams: [
        { id: 10, name: "Home FC" },
        { id: 11, name: "Away FC" },
      ],
      result: {
        home: { currentScore: { goals: 2 } },
        away: { score: 1 },
      },
    }],
  }, "football");

  assert.equal(match.homeScore, "2");
  assert.equal(match.awayScore, "1");

  const [cricketMatch] = normalizeHighlightlyMatches({
    data: [{
      id: "team-keyed-cricket-score",
      teams: [{ id: 10, name: "Home XI" }, { id: 11, name: "Away XI" }],
      scores: [
        { teamId: 11, score: { runs: 87, wickets: 2, overs: 19 } },
        { teamId: 10, score: { runs: 145, wickets: 4, overs: 28.2 } },
      ],
    }],
  }, "cricket");

  assert.equal(cricketMatch.homeScore, "145/4 (28.2 ov)");
  assert.equal(cricketMatch.awayScore, "87/2 (19 ov)");

  const [nestedScoreMatch] = normalizeHighlightlyMatches({
    data: [{
      id: "nested-score-object",
      teams: ["Australia", "New Zealand"],
      score: {
        homeScore: { runs: 208, wickets: 10, overs: 63.4 },
        awayScore: { runs: 35, wickets: 2, overs: 12.1 },
      },
    }],
  }, "cricket");

  assert.equal(nestedScoreMatch.homeScore, "208/10 (63.4 ov)");
  assert.equal(nestedScoreMatch.awayScore, "35/2 (12.1 ov)");

  const [stateScoreMatch] = normalizeHighlightlyMatches({
    data: [{
      id: "state-team-scores",
      homeTeam: { name: "Australia" },
      awayTeam: { name: "New Zealand" },
      state: {
        description: "Stumps",
        teams: {
          home: { info: "78 ov", score: "228 & 233/4" },
          away: { info: null, score: "374" },
        },
      },
    }],
  }, "cricket");

  assert.equal(stateScoreMatch.homeScore, "228 & 233/4");
  assert.equal(stateScoreMatch.awayScore, "374");
});

test("normalizes team roster data with optional position, number and image", () => {
  const players = normalizeHighlightlyPlayers({
    data: {
      squad: [
        { id: 8, fullName: "Player One", position: { name: "Goalkeeper" }, shirtNumber: 1, photo: "https://example.com/player.png" },
        { playerId: "p2", name: "Player Two" },
        { name: "Invalid image", image: "javascript:alert(1)" },
      ],
    },
  });

  assert.equal(players.length, 3);
  assert.deepEqual(players[0], {
    id: "8",
    name: "Player One",
    position: "Goalkeeper",
    number: "1",
    image: "https://example.com/player.png",
  });
  assert.equal(players[1].id, "p2");
  assert.equal(players[2].image, undefined);
});

test("omits dash-only score placeholders from sports cards", () => {
  const [match] = normalizeHighlightlyMatches({
    data: [{
      id: "no-score",
      teams: ["Home", "Away"],
      homeScore: "—",
      awayScore: "-/-",
      status: "Stumps",
    }],
  }, "cricket");

  assert.equal(match.homeScore, "");
  assert.equal(match.awayScore, "");
});

test("does not label an unconfirmed past fixture finished", () => {
  const [match] = normalizeHighlightlyMatches({
    data: [{
      id: "past-scheduled",
      date: "2020-01-01T12:00:00Z",
      league: { id: 39, name: "League" },
      teams: ["Home", "Away"],
      status: "Not started",
    }],
  }, "football");

  assert.equal(match.status, "TBC");
  assert.equal(match.state, "upcoming");
});

test("filters malformed records and formats today's date as an IST calendar date", () => {
  assert.deepEqual(normalizeHighlightlyMatches({ data: [null, {}] }, "hockey"), []);
  assert.match(todayInIST(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(formatMatchTimeIST(null), "Time TBC");
});
