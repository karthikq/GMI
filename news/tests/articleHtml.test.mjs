import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeArticleHtml } from "../src/lib/sanitizeArticleHtml.ts";

test("article body external links open safely in a new tab", () => {
  const html = sanitizeArticleHtml(
    '<p><a href="https://example.com/story">Source</a> <a href="/about">About</a></p>',
  );
  const externalLink = html.match(/<a\b[^>]*href="https:\/\/example\.com\/story"[^>]*>/)?.[0];
  const internalLink = html.match(/<a\b[^>]*href="\/about"[^>]*>/)?.[0];

  assert.ok(externalLink);
  assert.match(externalLink, /target="_blank"/);
  assert.match(externalLink, /rel="noopener noreferrer"/);
  assert.ok(internalLink);
  assert.doesNotMatch(internalLink, /target="_blank"/);
});

test("article body images always have useful alt text and layout dimensions", () => {
  const html = sanitizeArticleHtml(
    '<img src="/photo.jpg" alt="" width="640" height="480"><img src="/other.jpg">',
    "Article headline",
  );
  const images = [...html.matchAll(/<img\b[^>]*>/g)].map(([image]) => image);

  assert.equal(images.length, 2);
  assert.match(images[0], /alt="Article headline"/);
  assert.match(images[0], /width="640"/);
  assert.match(images[0], /height="480"/);
  assert.match(images[1], /alt="Article headline"/);
  assert.match(images[1], /width="1200"/);
  assert.match(images[1], /height="675"/);
});
