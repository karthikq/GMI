import assert from "node:assert/strict";
import test from "node:test";
import {
  assertSafeFeedUrl,
  headlineSimilarity,
  normalizeStoryUrl,
  parseFeed,
  titleKey,
} from "../../server/src/rss.js";
import { registerDiscoveryRoutes } from "../../server/src/discovery.js";

test("story URLs are canonicalized without tracking parameters", () => {
  assert.equal(
    normalizeStoryUrl("HTTPS://Example.com/news/?utm_source=rss&id=1#top"),
    "https://example.com/news?id=1",
  );
});

test("private and non-web feed hosts are rejected before fetch", async () => {
  await assert.rejects(() => assertSafeFeedUrl("http://127.0.0.1/feed.xml"), /not allowed/i);
  await assert.rejects(() => assertSafeFeedUrl("file:///etc/passwd"), /http or https/i);
});

test("RSS items keep only title, link, excerpt and metadata", () => {
  const parsed = parseFeed(`
    <rss><channel><title>Desk feed</title>
      <item>
        <title>RBI circular issued</title>
        <link>https://rbi.org.in/item?utm_medium=feed</link>
        <description><![CDATA[<p>A short official summary.</p><script>bad()</script>]]></description>
        <guid>release-1</guid>
        <pubDate>Tue, 09 Dec 2025 08:00:00 GMT</pubDate>
        <category>Banking</category>
      </item>
    </channel></rss>
  `);
  assert.equal(parsed.title, "Desk feed");
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].url, "https://rbi.org.in/item");
  assert.equal(parsed.items[0].externalId, "release-1");
  assert.equal(parsed.items[0].summary, "A short official summary.");
  assert.deepEqual(parsed.items[0].categories, ["Banking"]);
});

test("Atom entries are supported", () => {
  const parsed = parseFeed(`
    <feed xmlns="http://www.w3.org/2005/Atom"><title>Atom feed</title>
      <entry>
        <title>Weather warning</title>
        <link rel="alternate" href="https://mausam.imd.gov.in/warning" />
        <summary>District alert issued.</summary>
        <id>imd-1</id>
        <updated>2025-12-09T08:00:00Z</updated>
      </entry>
    </feed>
  `);
  assert.equal(parsed.items[0].title, "Weather warning");
  assert.equal(parsed.items[0].url, "https://mausam.imd.gov.in/warning");
});

test("headline signatures support exact and near-duplicate checks", () => {
  assert.equal(
    titleKey("RBI issues new bank rules"),
    titleKey("New bank rules — RBI issues"),
  );
  assert.ok(headlineSimilarity("RBI issues new bank rules", "New bank rules issued by RBI") >= 0.8);
});

test("journalists can search and select images but cannot manage newsroom discovery", () => {
  const routes = new Map();
  const app = {
    use() {},
    get(path, ...handlers) {
      routes.set(`GET ${path}`, handlers);
    },
    post(path, ...handlers) {
      routes.set(`POST ${path}`, handlers);
    },
    patch(path, ...handlers) {
      routes.set(`PATCH ${path}`, handlers);
    },
    put(path, ...handlers) {
      routes.set(`PUT ${path}`, handlers);
    },
  };
  registerDiscoveryRoutes(app);

  const checkAccess = (method, path, role) => {
    let result;
    routes.get(`${method} ${path}`)[0](
      { headers: { "x-actor-role": role } },
      {},
      (error) => {
        result = error ?? null;
      },
    );
    return result;
  };

  assert.equal(checkAccess("GET", "/api/internal/news-discovery/images/search", "journalist"), null);
  assert.equal(checkAccess("POST", "/api/internal/news-discovery/images/select", "journalist"), null);
  assert.equal(checkAccess("GET", "/api/internal/news-discovery/dashboard", "journalist").status, 403);
  assert.equal(checkAccess("GET", "/api/internal/news-discovery/images/search", "reader").status, 403);
});
