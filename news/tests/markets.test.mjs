import assert from "node:assert/strict";
import test from "node:test";
import { formatINR, formatMarketQuoteValue, marketQuoteForDisplay } from "../src/lib/markets.ts";

test("USD commodities and global indices display in INR when conversion rates are available", () => {
  const rates = { USD: 92.93 };
  const commodity = marketQuoteForDisplay(87.94, "commodity", "USD", rates);
  const index = marketQuoteForDisplay(7_430.93, "index", "USD", rates);

  assert.equal(commodity.currency, "INR");
  assert.equal(commodity.price, 87.94 * 92.93);
  assert.match(commodity.value, /₹/);
  assert.equal(index.currency, "INR");
  assert.equal(index.price, 7_430.93 * 92.93);
  assert.match(index.value, /₹/);
});

test("GBP pence quotes use the GBP/INR equivalent rather than USD/INR directly", () => {
  const quote = marketQuoteForDisplay(7_430.93, "index", "GBX", { USD: 92.93, GBP: 118.5 });
  assert.equal(quote.currency, "INR");
  assert.equal(quote.price, 7_430.93 * 1.185);
  assert.equal(quote.conversionRate, 1.185);
  assert.match(quote.value, /₹/);
});

test("Indian index quotes remain points", () => {
  const quote = marketQuoteForDisplay(7_430.93, "index", "INR", { USD: 92.93 });
  assert.equal(quote.currency, "INR");
  assert.equal(quote.price, 7_430.93);
  assert.equal(quote.value, "7,430.93");
  assert.doesNotMatch(quote.value, /₹/);
});

test("INR forex quotes are not converted a second time", () => {
  const quote = marketQuoteForDisplay(92.93, "currency", "INR", { USD: 92.93 });
  assert.equal(quote.currency, "INR");
  assert.equal(quote.price, 92.93);
  assert.match(quote.value, /₹/);
});

test("monetary quotes preserve their source currency when conversion is unavailable", () => {
  const quote = marketQuoteForDisplay(87.94, "commodity", "USD", {});
  assert.equal(quote.currency, "USD");
  assert.equal(quote.price, 87.94);
  assert.match(quote.value, /\$/);
  assert.equal(formatMarketQuoteValue(null, "commodity", "INR"), "—");
  assert.equal(formatINR(618_327.68), "₹6,18,327.68");
});
