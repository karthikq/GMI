import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import test from "node:test";
import { SPORTS, SportsConfig } from "../src/models/SportsConfig.js";
import sportsRouter from "../src/routes/sports.js";
import {
  buildQuery,
  cacheTTLForPath,
  configResponse,
  normalizeSports,
  publicConfig,
} from "../src/routes/sports.js";

test("sports config model supplies the singleton and all provider defaults", () => {
  const config = new SportsConfig();

  assert.equal(config.key, "default");
  assert.equal(config.enabled, true);
  assert.equal(config.provider, "rapidapi");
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

test("admin config reports selected provider key presence and active host without credentials", () => {
  const previous = {
    rapidKey: process.env.RAPIDAPI_SPORTS_KEY,
    rapidHost: process.env.RAPIDAPI_SPORTS_HOST,
    directKey: process.env.HIGHLIGHTLY_API_KEY,
  };
  try {
    process.env.RAPIDAPI_SPORTS_KEY = "rapid-secret";
    process.env.RAPIDAPI_SPORTS_HOST = "api.example.test";
    process.env.HIGHLIGHTLY_API_KEY = "direct-secret";
    const rapid = configResponse({ provider: "rapidapi", toObject: () => ({ provider: "rapidapi" }) });
    assert.deepEqual(rapid, {
      config: { provider: "rapidapi" },
      hasKey: true,
      activeHost: "api.example.test",
      cacheSize: 0,
    });
    delete process.env.HIGHLIGHTLY_API_KEY;
    const direct = configResponse({ provider: "direct", toObject: () => ({ provider: "direct" }) });
    assert.equal(direct.hasKey, false);
    assert.equal(direct.activeHost, "sports.highlightly.net");
    delete process.env.RAPIDAPI_SPORTS_KEY;
    process.env.HIGHLIGHTLY_API_KEY = "direct-secret";
    assert.equal(configResponse({ provider: "direct" }).hasKey, true);
    assert.equal(configResponse({ provider: "rapidapi" }).hasKey, false);
    assert.equal(JSON.stringify({ rapid, direct }).includes("secret"), false);
  } finally {
    if (previous.rapidKey === undefined) delete process.env.RAPIDAPI_SPORTS_KEY;
    else process.env.RAPIDAPI_SPORTS_KEY = previous.rapidKey;
    if (previous.rapidHost === undefined) delete process.env.RAPIDAPI_SPORTS_HOST;
    else process.env.RAPIDAPI_SPORTS_HOST = previous.rapidHost;
    if (previous.directKey === undefined) delete process.env.HIGHLIGHTLY_API_KEY;
    else process.env.HIGHLIGHTLY_API_KEY = previous.directKey;
  }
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
