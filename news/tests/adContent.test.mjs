import test from "node:test";
import assert from "node:assert/strict";
import { articleAdInsertionIndex, isSafeArticleAdParagraph } from "../src/lib/adContent.ts";
import { canShowAdsForAudience } from "../src/lib/adEligibility.ts";

test("article ad boundaries only use standalone paragraphs", () => {
  assert.equal(isSafeArticleAdParagraph("<p>A story paragraph.</p>"), true);
  assert.equal(isSafeArticleAdParagraph("<p>Text <strong>with emphasis</strong>.</p>"), true);
  assert.equal(isSafeArticleAdParagraph("<p>Text</p><table><tr><td>Data</td></tr></table>"), false);
  assert.equal(isSafeArticleAdParagraph("<blockquote><p>A quote.</p></blockquote>"), false);
  assert.equal(isSafeArticleAdParagraph('<div data-dataviz="chart">Chart</div>'), false);
  assert.equal(isSafeArticleAdParagraph('<p><button>Vote</button></p>'), false);
});

test("article ads require two safe paragraphs after the opening section", () => {
  const paragraphs = Array.from({ length: 5 }, (_, index) => `<p>Paragraph ${index + 1}</p>`);
  assert.equal(articleAdInsertionIndex(paragraphs), 3);
  assert.equal(articleAdInsertionIndex(paragraphs.slice(0, 4)), -1);
  paragraphs[4] = "<table><tr><td>Data</td></tr></table>";
  assert.equal(articleAdInsertionIndex(paragraphs), -1);
});

test("ad eligibility includes anonymous and Free readers only", () => {
  const settings = { anonymous: true, free: true };
  assert.equal(canShowAdsForAudience("free", false, false, settings), true);
  assert.equal(canShowAdsForAudience("free", true, false, settings), true);
  assert.equal(canShowAdsForAudience("premium", true, false, settings), false);
  assert.equal(canShowAdsForAudience("premium-plus", true, false, settings), false);
  assert.equal(canShowAdsForAudience("free", true, true, settings), false);
  assert.equal(canShowAdsForAudience("free", false, false, { anonymous: false, free: true }), false);
});
