import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCricketMatches } from "../src/lib/sports/providers/cricket.ts";
import { normalizeFootballMatches } from "../src/lib/sports/providers/football.ts";
import { formatTeamScore } from "../src/lib/sports/format.ts";
import { normalizeOpenFootballDataset } from "../src/lib/sports/providers/openfootball.ts";
import { extractCricsheetJson, normalizeCricsheetMatch } from "../src/lib/sports/providers/cricsheet.ts";
import { createManualMatch, updateManualMatch } from "../src/lib/sports/manual.ts";
import { parseCricketOvers } from "../src/app/sports/match-centre/MatchStatistics.helpers.ts";
import { defaultSectionConfig, sanitizeBlock } from "../src/lib/layouts.ts";
import {
  SPORTS_SUBSECTIONS,
  sportsSubsections,
} from "../src/lib/sports/sections.ts";
import { subsections } from "../../server/src/categories.js";

test("parses cricket over notation as legal balls", () => {
  assert.deepEqual(parseCricketOvers("19.4"), { label: "19.4", legalBalls: 118 });
  assert.deepEqual(parseCricketOvers("19 overs"), { label: "19", legalBalls: 114 });
  assert.equal(parseCricketOvers("19.6"), null);
});

test("keeps the canonical 32 sports subsections in order across the generated category tree", () => {
  const expected = [
    "Cricket", "Football", "Tennis", "Badminton", "Hockey", "Kabaddi", "Chess",
    "Motorsport", "Basketball", "Athletics", "Wrestling", "Boxing", "Shooting",
    "Archery", "Swimming", "Table Tennis", "Golf", "Volleyball", "Weightlifting",
    "Squash", "Kho Kho", "Cycling", "Rugby", "Gymnastics", "Combat Sports",
    "Esports", "Olympics", "Paralympics", "Asian Games", "Commonwealth Games",
    "Para Sports", "Other Sports",
  ];

  assert.deepEqual(sportsSubsections, expected);
  assert.deepEqual(SPORTS_SUBSECTIONS.map(({ name }) => name), expected);
  assert.deepEqual(subsections.sports.map(({ name }) => name), expected);
  assert.equal(SPORTS_SUBSECTIONS.find(({ name }) => name === "Motorsport")?.slug, "motorsports");
  assert.ok(SPORTS_SUBSECTIONS.every(({ blurb }) => blurb.length > 0));
  const layout = defaultSectionConfig("sports");
  assert.deepEqual(layout.sportsExplore?.order, SPORTS_SUBSECTIONS.map(({ slug }) => slug));
  assert.equal(layout.sportsExplore?.initiallyVisible, 9);
  assert.equal(layout.blocks.find(({ source }) => source === "all")?.pageSize, 10);
  assert.ok(layout.blocks.some(({ source }) => source === "most-read"));
});

test("normalizes CricketData fixtures and innings without inventing score fields", () => {
  const matches = normalizeCricketMatches({
    status: "success",
    data: [{
      id: "fixture-1",
      name: "India v Australia",
      matchType: "odi",
      series_id: "series-1",
      series: "Test Series",
      status: "India 145/4",
      dateTimeGMT: "2026-12-13T10:00:00Z",
      matchStarted: true,
      matchEnded: false,
      teams: ["India", "Australia"],
      teamInfo: [{ name: "India", shortname: "IND", img: "https://example.com/india.png" }],
      score: [{ r: 145, w: 4, o: 28.2, inning: "India inning 1" }],
    }],
  });

  assert.equal(matches.length, 1);
  assert.equal(matches[0].state, "live");
  assert.deepEqual(matches[0].scores[0], {
    label: "India inning 1",
    runs: 145,
    wickets: 4,
    overs: 28.2,
  });
  assert.equal(matches[0].teams[0].shortName, "IND");
  assert.equal(matches[0].teams[0].logo, "https://example.com/india.png");
  assert.equal(matches[0].teams[1].name, "Australia");
});

test("rejects malformed CricketData payloads and filters invalid fixtures", () => {
  assert.throws(() => normalizeCricketMatches({ status: "failure", data: [] }), /unexpected response/i);
  const matches = normalizeCricketMatches({
    status: "success",
    data: [{ id: "missing-teams" }, null],
  });
  assert.deepEqual(matches, []);
});

test("formats cricket innings against their labeled team without misattribution", () => {
  const match = {
    sport: "cricket",
    teams: [{ name: "India" }, { name: "Australia" }],
    scores: [
      { label: "India Inning 1", runs: 145, wickets: 4, overs: 28.2 },
      { label: "Australia Inning 1", runs: 87, wickets: 2, overs: 19 },
      { label: "India Inning 2", runs: 12, wickets: 0, overs: 3 },
    ],
  };

  assert.equal(formatTeamScore(match, 0), "145/4 (28.2), 12/0 (3)");
  assert.equal(formatTeamScore(match, 1), "87/2 (19)");
  assert.equal(formatTeamScore({ ...match, scores: [{ label: "Innings 1", runs: 25 }] }, 0), "—");
});

test("normalizes API-Football live and completed fixture states", () => {
  const matches = normalizeFootballMatches({
    response: [
      {
        fixture: { id: 21, date: "2026-12-13T16:00:00+00:00", status: { short: "2H", long: "Second Half", elapsed: 67 }, venue: { name: "Stadium" } },
        league: { id: 39, name: "Premier League" },
        teams: {
          home: { id: 10, name: "Home FC", code: "HOM", logo: "https://example.com/home.png" },
          away: { id: 11, name: "Away FC", code: "AWY" },
        },
        goals: { home: 2, away: 1 },
      },
      {
        fixture: { id: 22, date: "2026-12-12T16:00:00Z", status: { short: "FT", long: "Full Time" } },
        league: { id: 39, name: "Premier League" },
        teams: { home: { id: 10, name: "Home FC" }, away: { id: 11, name: "Away FC" } },
        goals: { home: 0, away: 0 },
      },
    ],
  });

  assert.equal(matches.length, 2);
  assert.equal(matches[0].state, "live");
  assert.equal(matches[0].minute, 67);
  assert.deepEqual(matches[0].scores.map((item) => item.value), ["2", "1"]);
  assert.equal(matches[0].competition.name, "Premier League");
  assert.equal(matches[1].state, "completed");
  assert.equal(matches[1].winnerTeamId, undefined);
});

test("rejects an unexpected API-Football response shape", () => {
  assert.throws(() => normalizeFootballMatches({ response: {} }), /unexpected response/i);
  assert.deepEqual(normalizeFootballMatches({ response: [null, { fixture: { id: 1 } }] }), []);
});

test("normalizes OpenFootball fixtures and completed results without marking fixtures live", () => {
  const dataset = normalizeOpenFootballDataset("2024-25/en.1.json", {
    name: "Premier League",
    matches: [
      { date: "2025-02-01", time: "15:00", team1: "Home", team2: "Away" },
      { date: "2024-08-17", team1: "Home", team2: "Away", score: { ft: [2, 1], ht: [1, 0] } },
    ],
  });
  assert.equal(dataset.matches.length, 2);
  assert.ok(dataset.matches.every((match) => match.state !== "live"));
  const completed = dataset.matches.find((match) => match.state === "completed");
  assert.deepEqual(completed?.scores.map((score) => score.value), ["2", "1"]);
  assert.equal(completed?.winnerTeamId, completed?.teams[0].id);
  assert.equal(dataset.competitionName, "Premier League");
});

test("normalizes Cricsheet scorecards, partnerships, player records and delivery commentary", () => {
  const match = normalizeCricsheetMatch({
    meta: { data_version: "1.1.0", created: "2024-01-01", revision: 1 },
    info: {
      balls_per_over: 6,
      dates: ["2024-01-01"],
      event: { name: "Test Series" },
      match_type: "Test",
      teams: ["India", "Australia"],
      registry: { people: { Batter: "player-registry-id", Bowler: "bowler-registry-id", Partner: "partner-id" } },
    },
    innings: [{
      team: "India",
      overs: [{
        over: 0,
        deliveries: [
          { batter: "Batter", bowler: "Bowler", non_striker: "Partner", runs: { batter: 1, extras: 0, total: 1 } },
          { batter: "Batter", bowler: "Bowler", non_striker: "Partner", runs: { batter: 0, extras: 0, total: 0 }, wickets: [{ player_out: "Partner", kind: "bowled" }] },
          { batter: "Batter", bowler: "Bowler", non_striker: "New Batter", runs: { batter: 4, extras: 0, total: 4 } },
        ],
      }],
    }],
  }, "test-match.json");
  const scorecard = match.match.details.scorecard[0];
  assert.equal(match.match.state, "completed");
  assert.equal(scorecard.runs, 5);
  assert.equal(scorecard.wickets, 1);
  assert.equal(scorecard.batting.find((entry) => entry.player === "Batter").playerId, "cricsheet-player:player-registry-id");
  assert.equal(match.match.details.partnerships.length, 2);
  assert.deepEqual(match.match.details.partnerships.map((entry) => entry.runs), [1, 4]);
  assert.equal(match.match.details.commentary.length, 3);
  assert.equal(match.performances[0].scheduledAt, match.match.scheduledAt);
});

test("extracts validated Cricsheet ZIP entries and rejects checksum corruption", () => {
  const name = Buffer.from("match.json");
  const content = Buffer.from('{"ok":true}');
  let crc = 0xffffffff;
  for (const byte of content) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  const local = Buffer.alloc(30 + name.length + content.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(content.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);
  name.copy(local, 30);
  content.copy(local, 30 + name.length);
  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(content.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt32LE(0, 42);
  name.copy(central, 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  const archive = Buffer.concat([local, central, end]);
  assert.deepEqual(extractCricsheetJson(archive), [{ name: "match.json", json: { ok: true } }]);
  archive[30 + name.length] ^= 1;
  assert.throws(() => extractCricsheetJson(archive), /checksum/i);
});

test("manual sports matches become live only after an editor starts them", () => {
  const created = createManualMatch({
    sport: "football",
    competition: "Friendly",
    scheduledAt: "2026-07-01T10:00:00Z",
    teams: [{ name: "Home" }, { name: "Away" }],
  }, "editor-1");
  assert.ok(!("error" in created));
  assert.equal(created.match.state, "upcoming");
  const started = updateManualMatch(created.match, created.manualData, { action: "start" }, "editor-1");
  assert.ok(!("error" in started));
  assert.equal(started.match.state, "live");
  assert.equal(started.manualData.isVerifiedLive, true);
});

test("sanitizes configurable sports layout widgets and limits head-to-head teams", () => {
  const block = sanitizeBlock({
    id: "h2h",
    title: "Rivalry",
    layout: "three-column",
    source: "latest",
    articleCount: 1,
    displayOrder: 1,
    enabled: true,
    sportsWidgetType: "head-to-head",
    sport: "football",
    teamIds: ["team-a", "team-b", "ignored"],
    maximumMatches: 12,
    refreshIntervalSeconds: 30,
    sportsLayout: "compact",
    deviceVisibility: "mobile",
    hideEmptyBlocks: true,
  }, []);
  assert.equal(block.sportsWidgetType, "head-to-head");
  assert.deepEqual(block.teamIds, ["team-a", "team-b"]);
  assert.equal(block.hideEmptyBlocks, true);
  assert.equal(block.deviceVisibility, "mobile");
});
