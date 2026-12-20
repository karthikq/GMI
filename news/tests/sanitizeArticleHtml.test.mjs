import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeArticleHtml } from "../src/lib/sanitizeArticleHtml.ts";
import { safeEmbedUrl } from "../src/lib/embed.ts";
import { createPushClaimToken, hashPushClaimToken, verifyPushClaim } from "../src/lib/notifications/pushClaim.ts";

test("sanitizes stored article markup and retains supported content", () => {
  const clean = sanitizeArticleHtml(
    '<p class="lead">Safe <strong>text</strong><a href="javascript:alert(1)">bad link</a></p><script>alert(1)</script><img src=x onerror=alert(1)>',
  );
  assert.match(clean, /<strong>text<\/strong>/);
  assert.doesNotMatch(clean, /script|onerror=|javascript:/i);
});

test("keeps only trusted HTTPS embed providers and sandboxes iframes", () => {
  assert.equal(safeEmbedUrl("https://www.youtube.com/embed/abc"), "https://www.youtube.com/embed/abc");
  assert.equal(safeEmbedUrl("https://attacker.example/embed"), null);
  const clean = sanitizeArticleHtml(
    '<iframe src="https://www.youtube.com/embed/abc" onload="alert(1)"></iframe><iframe src="https://attacker.example/x"></iframe>',
  );
  assert.match(clean, /sandbox="allow-scripts allow-presentation"/);
  assert.doesNotMatch(clean, /attacker\.example|onload=/i);
});

test("push claim credentials bind the token to the exact subscription keys", () => {
  const token = createPushClaimToken();
  const storedKeys = { p256dh: "public-key", auth: "auth-key" };
  const hash = hashPushClaimToken(token);
  assert.equal(verifyPushClaim(token, hash, storedKeys, storedKeys), true);
  assert.equal(verifyPushClaim("wrong-token", hash, storedKeys, storedKeys), false);
  assert.equal(verifyPushClaim(token, hash, { ...storedKeys, auth: "other" }, storedKeys), false);
});
