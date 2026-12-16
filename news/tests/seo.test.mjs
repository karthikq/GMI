import assert from "node:assert/strict";
import test from "node:test";
import {
  canonical,
  escapeXml,
  jsonLdScript,
  pageMeta,
  renderSitemapIndex,
  renderSitemapUrlSet,
  topicSlug,
} from "../src/lib/seo.ts";

test("topic slugs normalize accents and punctuation consistently", () => {
  assert.equal(topicSlug("  Café & Culture! "), "cafe-culture");
});

test("XML helpers escape URLs and content", () => {
  assert.equal(escapeXml(`A & B < "C"`), "A &amp; B &lt; &quot;C&quot;");
  assert.match(renderSitemapIndex([canonical("/news?a=1&b=2")]), /a=1&amp;b=2/);
  assert.match(
    renderSitemapUrlSet([{ url: canonical("/article/a&b"), lastModified: "2026-01-02" }]),
    /a&amp;b/,
  );
  assert.match(
    renderSitemapUrlSet([{ url: canonical("/article/story"), lastModified: "2026-01-02" }]),
    /<lastmod>2026-01-02T00:00:00\.000Z<\/lastmod>/,
  );
});

test("JSON-LD serialization prevents closing-script injection", () => {
  assert.equal(
    jsonLdScript({ title: "</script><script>" }),
    '{"title":"\\u003c/script>\\u003cscript>"}',
  );
});

test("page metadata shares canonical, social, and crawl directives", () => {
  const metadata = pageMeta({
    title: "Story",
    description: "A reported story.",
    path: "/article/story",
    type: "article",
    image: null,
  });

  assert.equal(metadata.alternates.canonical, canonical("/article/story"));
  assert.equal(metadata.openGraph.url, canonical("/article/story"));
  assert.equal(metadata.openGraph.type, "article");
  assert.equal(metadata.twitter.card, "summary");
  assert.equal(metadata.robots.index, true);
  assert.equal(metadata.robots.googleBot["max-image-preview"], "large");
  assert.equal("images" in metadata.openGraph, false);

  const privateMetadata = pageMeta({
    title: "Private",
    description: "Private page.",
    path: "/profile",
    noindex: true,
  });
  assert.equal(privateMetadata.robots.index, false);
  assert.equal(privateMetadata.robots.follow, true);
});
