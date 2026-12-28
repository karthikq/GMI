import assert from "node:assert/strict";
import test from "node:test";
import { getFootballVideos } from "../src/lib/footballVideos.ts";

test("getFootballVideos revalidates the shared API feed and deduplicates fixtures", async () => {
  const originalFetch = globalThis.fetch;
  const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test/";
  let requestUrl;
  let requestOptions;
  globalThis.fetch = async (url, options) => {
    requestUrl = String(url);
    requestOptions = options;
    return Response.json({
      items: [
        { id: "v1", matchKey: "fixture-1", title: "North vs South", competition: "League", date: "", thumbnail: "", matchviewUrl: "", videoTitle: "", embedSrc: "" },
        { id: "v2", matchKey: "fixture-1", title: "North vs South (extended)", competition: "League", date: "", thumbnail: "", matchviewUrl: "", videoTitle: "", embedSrc: "" },
        { id: "v3", title: "  East VS West ", competition: "Cup", date: "", thumbnail: "", matchviewUrl: "", videoTitle: "", embedSrc: "" },
        { id: "v4", title: "east vs west", competition: "Cup", date: "", thumbnail: "", matchviewUrl: "", videoTitle: "", embedSrc: "" },
      ],
    });
  };

  try {
    const videos = await getFootballVideos();
    assert.equal(requestUrl, "https://api.example.test/api/sports/football/videos");
    assert.deepEqual(requestOptions.next, { revalidate: 900 });
    assert.deepEqual(videos.map((video) => video.id), ["v1", "v3"]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
  }
});
