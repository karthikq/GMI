// Narration-text extraction tests — the TTS input must be readable prose:
// no markup, no embeds, no code, no table guts, entities decoded.
import test from "node:test";
import assert from "node:assert/strict";
import {
  narrationText,
  narrationHash,
  estimateNarrationSeconds,
  MAX_NARRATION_CHARS,
} from "../src/lib/audio/text.ts";

test("plain paragraphs become spoken sentences", () => {
  const text = narrationText({
    title: "Markets rally on rate cut",
    dek: "Stocks jumped.",
    body: ["<p>The <strong>Sensex</strong> rose 400 points.</p>", "<p>Traders cheered.</p>"],
  });
  assert.equal(text, "Markets rally on rate cut.\n\nStocks jumped.\n\nThe Sensex rose 400 points.\n\nTraders cheered.");
});

test("tags decode entities and collapse whitespace", () => {
  const text = narrationText({
    title: "AT&amp;T",
    body: ["<p>Fish  &amp;  chips&nbsp; tonight</p>"],
  });
  assert.ok(text.includes("Fish & chips tonight"));
});

test("embeds, figures, code and tables are excluded entirely", () => {
  const text = narrationText({
    title: "Story",
    body: [
      "<p>Keep this.</p>",
      '<figure><img src="https://x.test/a.jpg" alt="secret"><figcaption>Cap</figcaption></figure>',
      '<iframe src="https://player.test/e"></iframe>',
      "<pre><code>const api_key = 'leak';</code></pre>",
      "<table><tr><td>cell</td></tr></table>",
    ],
  });
  assert.ok(text.includes("Keep this"));
  assert.ok(!text.includes("secret"));
  assert.ok(!text.includes("api_key"));
  assert.ok(!text.includes("cell"));
  assert.ok(!text.includes("player.test"));
});

test("the narration hash changes with the text", () => {
  const a = narrationHash("one");
  const b = narrationHash("two");
  assert.notEqual(a, b);
  assert.equal(a, narrationHash("one"));
  assert.match(a, /^[0-9a-f]{64}$/);
});

test("pathological bodies are capped at the narration ceiling", () => {
  const huge = narrationText({
    title: "T",
    body: [`<p>${"x".repeat(MAX_NARRATION_CHARS * 2)}</p>`],
  });
  assert.ok(huge.length <= MAX_NARRATION_CHARS);
});

test("duration estimates scale with the narration length", () => {
  assert.equal(estimateNarrationSeconds(1500), 100);
  assert.equal(estimateNarrationSeconds(0), 1);
  assert.ok(estimateNarrationSeconds(45) >= 1);
});
