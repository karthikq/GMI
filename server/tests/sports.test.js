import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import test from "node:test";
import { SPORTS, SportsConfig } from "../src/models/SportsConfig.js";
import sportsRouter from "../src/routes/sports.js";
import {
  buildQuery,
  cacheTTLForPath,
  normalizeSports,
  publicConfig,
} from "../src/routes/sports.js";

test("sports config model supplies the singleton and all provider defaults", () => {
  const config = new SportsConfig();

  assert.equal(config.key, "default");
  assert.equal(config.enabled, true);
  assert.equal(config.provider, "direct");
  assert.deepEqual({ ...config.cacheTTL }, {
    matchesSeconds: 300,
    highlightsSeconds: 900,
    standingsSeconds: 1800,
    staticSeconds: 86400,
  });
  assert.equal(config.sports.length, 11);
  assert.deepEqual(
    config.sports.filter((sport) => sport.enabled).map((sport) => sport.id),
    ["cricket", "football", "basketball"],
  );
  assert.deepEqual(
    config.sports.filter((sport) => sport.showInNav).map((sport) => sport.id),
    ["cricket", "football"],
  );
  assert.equal(config.quota.limit, 0);
  assert.equal(config.stats.apiCalls, 0);
});

test("public sports config exposes only enabled sports in configured order", () => {
  const result = publicConfig({
    enabled: false,
    sports: [
      { id: "football", label: "Football", enabled: true, showInNav: true, defaultLeagueId: "", order: 3 },
      { id: "cricket", label: "Cricket", enabled: true, showInNav: true, defaultLeagueId: "1", order: 1 },
      { id: "nba", label: "NBA", enabled: false, showInNav: false, defaultLeagueId: "", order: 0 },
    ],
  });

  assert.equal(result.enabled, false);
  assert.deepEqual(result.sports.map((sport) => sport.id), ["cricket", "football"]);
  assert.equal(result.sports[0].defaultLeagueId, "1");
});

test("sports updates preserve all sport entries and reject invalid IDs or types", () => {
  const defaults = new SportsConfig().sports;
  const result = normalizeSports([
    { id: "nba", enabled: true, defaultLeagueId: "league-1" },
  ], defaults);

  assert.equal(result.length, SPORTS.length);
  assert.equal(result.find((sport) => sport.id === "nba").enabled, true);
  assert.equal(result.find((sport) => sport.id === "nba").defaultLeagueId, "league-1");
  assert.equal(result.find((sport) => sport.id === "cricket").enabled, true);
  assert.throws(() => normalizeSports([{ id: "golf" }], defaults), /Unknown or duplicate sport id/);
  assert.throws(() => normalizeSports([{ id: "nba", enabled: "true" }], defaults), /must be a boolean/);
});

test("sports proxy selects resource TTLs and preserves repeated query values", () => {
  const config = {
    cacheTTL: {
      matchesSeconds: 45,
      highlightsSeconds: 90,
      standingsSeconds: 180,
      staticSeconds: 300,
    },
  };

  assert.equal(cacheTTLForPath(config, ["matches", "id", "highlights"]), 90);
  assert.equal(cacheTTLForPath(config, ["standings"]), 180);
  assert.equal(cacheTTLForPath(config, ["teams"]), 300);
  assert.equal(buildQuery({ page: "2", tag: ["a", "b"] }).toString(), "page=2&tag=a&tag=b");
});

test("sports wildcard route matches Express 5 endpoint paths", async () => {
  const app = express();
  app.use("/api/sports", sportsRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}/api/sports/not-a-sport/matches`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "Unknown sport." });
  } finally {
    const closed = once(server, "close");
    server.close();
    await closed;
  }
});
