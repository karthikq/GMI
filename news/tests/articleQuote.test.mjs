import test from "node:test";
import assert from "node:assert/strict";
import { resolvePullQuote } from "../src/lib/articleQuote.ts";

test("custom pull quote takes precedence over the automatic quote", () => {
  assert.equal(
    resolvePullQuote("  A custom quote.  ", ["one", "two", "three", "<p>Automatic quote.</p>"]),
    "A custom quote.",
  );
});

test("disabled pull quotes stay hidden", () => {
  assert.equal(resolvePullQuote(false, ["one", "two", "three", "Automatic quote."]), undefined);
});

test("automatic pull quote uses the closing paragraph only for longer stories", () => {
  assert.equal(resolvePullQuote(undefined, ["one", "two", "three"]), undefined);
  assert.equal(
    resolvePullQuote(undefined, ["one", "two", "three", "<p>The closing sentence. Then more.</p>"]),
    "The closing sentence.",
  );
});
