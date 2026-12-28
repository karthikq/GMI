import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import test from "node:test";
import footballVideosRouter, {
  clearFootballVideosCache,
  normalizeFootballVideos,
} from "../src/routes/footballVideos.js";

test("football video feed sanitizes embeds, normalizes clips, and caches for repeat requests", async () => {
  const originalFetch = globalThis.fetch;
  const previousKey = process.env.RAPIDAPI_KEY;
  const previousHost = process.env.RAPIDAPI_FOOTBALL_VIDEOS_HOST;
  let upstreamCalls = 0;
  process.env.RAPIDAPI_KEY = "server-only-test-key";
  process.env.RAPIDAPI_FOOTBALL_VIDEOS_HOST = "videos.example.test";
  clearFootballVideosCache();

  globalThis.fetch = async (url, options) => {
    upstreamCalls += 1;
    assert.equal(String(url), "https://videos.example.test/");
    assert.equal(options.headers["X-RapidAPI-Key"], "server-only-test-key");
    assert.equal(options.headers["X-RapidAPI-Host"], "videos.example.test");
    return new Response(JSON.stringify([{
      id: "fixture-1",
      title: "North FC vs South FC",
      competition: "Premier League",
      date: "2026-12-28T12:00:00Z",
      thumbnail: "https://images.example.test/thumb.jpg",
      matchviewUrl: "https://www.scorebat.com/match/",
      videos: [
        {
          title: "Match highlights",
          embed: `<div><iframe src="https://www.scorebat.com/embed/video/?a=1&amp;b=2"></iframe><script>alert(1)</script></div>`,
        },
        { title: "Unsafe embed", embed: '<iframe src="http://bad.example/video"></iframe>' },
      ],
    }]), { status: 200, headers: { "content-type": "application/json" } });
  };

  const app = express();
  app.use("/api/sports/football-videos", footballVideosRouter);
  app.use("/api/sports/football", footballVideosRouter);
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const requestUrl = `http://127.0.0.1:${address.port}/api/sports/football-videos/highlights`;

  try {
    const liveResponse = await originalFetch(requestUrl);
    assert.equal(liveResponse.status, 200);
    const live = await liveResponse.json();
    assert.equal(live.source, "live");
    assert.equal(live.items.length, 2);
    assert.deepEqual(live.items[0], {
      id: "fixture-1:0:0",
      title: "North FC vs South FC",
      competition: "Premier League",
      date: "2026-12-28T12:00:00Z",
      thumbnail: "https://images.example.test/thumb.jpg",
      matchviewUrl: "https://www.scorebat.com/match/",
      videoTitle: "Match highlights",
      embedSrc: "https://www.scorebat.com/embed/video/?a=1&b=2",
    });
    assert.equal(live.items[1].embedSrc, "");
    assert.equal(JSON.stringify(live).includes("<iframe"), false);

    const cachedResponse = await originalFetch(requestUrl);
    const cached = await cachedResponse.json();
    assert.equal(cached.source, "cache");
    assert.equal(upstreamCalls, 1);

    const sharedApiRoute = await originalFetch(`http://127.0.0.1:${address.port}/api/sports/football/videos`);
    assert.equal(sharedApiRoute.status, 200);
    assert.equal((await sharedApiRoute.json()).source, "cache");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    globalThis.fetch = originalFetch;
    clearFootballVideosCache();
    if (previousKey === undefined) delete process.env.RAPIDAPI_KEY;
    else process.env.RAPIDAPI_KEY = previousKey;
    if (previousHost === undefined) delete process.env.RAPIDAPI_FOOTBALL_VIDEOS_HOST;
    else process.env.RAPIDAPI_FOOTBALL_VIDEOS_HOST = previousHost;
  }
});

test("football video embed normalization rejects non-HTTPS and non-iframe markup", () => {
  const [httpEmbed, scriptOnly] = normalizeFootballVideos([
    { title: "Unsafe HTTP", embed: '<iframe src="http://example.test/clip"></iframe>' },
    { title: "Script", embed: "<script>unsafe()</script>" },
  ]);
  assert.equal(httpEmbed.embedSrc, "");
  assert.equal(scriptOnly.embedSrc, "");
});
