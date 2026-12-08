// Editorial data visualization tests — the shared config model in
// src/lib/dataviz.ts: sanitization, editorial validation rules, CSV import,
// base64 storage encoding and the body-block rewrite used by prepareArticle.
// Runs on Node's built-in test runner: npm test

import test from "node:test";
import assert from "node:assert/strict";
import {
  VIZ_TYPES,
  VIZ_TYPE_META,
  VIZ_LIMITS,
  defaultVizConfig,
  sanitizeVizConfig,
  validateVizConfig,
  encodeVizConfig,
  decodeVizConfig,
  extractVizConfig,
  isDatavizBlock,
  vizFallbackText,
  rewriteDatavizBlocks,
  parseVizCsv,
  formatVizValue,
  niceTicks,
  isSafeColor,
  isSafeUrl,
} from "../src/lib/dataviz.ts";

const sourced = (over = {}) =>
  defaultVizConfig("comparison") && {
    ...defaultVizConfig("comparison"),
    title: "Test chart",
    originalResearch: true,
    ...over,
  };

const chart = (over = {}) =>
  sourced({
    labels: ["A", "B"],
    series: [{ name: "", color: null, values: [3, 5] }],
    ...over,
  });

// ── Sanitizer ────────────────────────────────────────────────────────────

test("sanitize rejects non-visualization payloads", () => {
  assert.equal(sanitizeVizConfig(null), null);
  assert.equal(sanitizeVizConfig("comparison"), null);
  assert.equal(sanitizeVizConfig({ type: "explode" }), null);
  assert.equal(sanitizeVizConfig({ type: 42 }), null);
});

test("sanitize fills defaults and trims strings", () => {
  const config = sanitizeVizConfig({ type: "bar", title: "  Hello  ", decimals: 9 });
  assert.equal(config.title, "Hello");
  assert.equal(config.decimals, 4);
  assert.equal(config.showValues, true);
  assert.equal(config.showLegend, true);
  assert.equal(config.numberFormat, "plain");
});

test("sanitize drops non-finite numbers and enforces series limits", () => {
  const config = sanitizeVizConfig({
    type: "line",
    series: Array.from({ length: 9 }, (_, i) => ({
      name: `s${i}`,
      values: [NaN, Infinity, -Infinity, "4.5", "junk"],
    })),
    labels: ["a", "b", "c", "d", "e"],
  });
  assert.equal(config.series.length, VIZ_LIMITS.maxSeries);
  assert.deepEqual(config.series[0].values, [null, null, null, 4.5, null]);
});

test("single-series types keep only the first series", () => {
  const config = sanitizeVizConfig({
    type: "pie",
    labels: ["a"],
    series: [
      { name: "one", values: [1] },
      { name: "two", values: [2] },
    ],
  });
  assert.equal(config.series.length, 1);
  assert.equal(config.series[0].name, "one");
});

test("colors are hex-only; injected values are dropped", () => {
  assert.ok(isSafeColor("#c8102e"));
  assert.ok(isSafeColor("#abc"));
  assert.ok(isSafeColor("#aabbccdd"));
  assert.ok(!isSafeColor("red"));
  assert.ok(!isSafeColor("url(javascript:alert(1))"));
  assert.ok(!isSafeColor("#c8102e;position:fixed"));
  const config = sanitizeVizConfig({
    type: "bar",
    series: [{ name: "", color: "expression(alert(1))", values: [1] }],
    rowColors: ["#fff", "rgb(0,0,0)"],
    labels: ["x", "y"],
  });
  assert.equal(config.series[0].color, null);
  assert.deepEqual(config.rowColors, ["#fff", null]);
});

test("source URLs are restricted to http(s)", () => {
  assert.ok(isSafeUrl("https://example.com/x"));
  assert.ok(isSafeUrl("http://example.com"));
  assert.ok(!isSafeUrl("javascript:alert(1)"));
  assert.ok(!isSafeUrl("data:text/html,<script>"));
  const config = sanitizeVizConfig({
    type: "stats",
    sources: [{ label: "Evil", url: "javascript:alert(1)" }, { label: "OK", url: "https://a.b" }],
  });
  assert.equal(config.sources[0].url, "");
  assert.equal(config.sources[1].url, "https://a.b");
});

// ── Validation ───────────────────────────────────────────────────────────

test("a chart needs a title, data rows and attribution", () => {
  const empty = defaultVizConfig("bar");
  const errors = validateVizConfig(empty);
  assert.ok(errors.some((e) => e.includes("title")));
  assert.ok(errors.some((e) => e.includes("data row")));
  assert.ok(errors.some((e) => e.includes("source") || e.includes("research")));
});

test("pie and donut reject negative values and non-positive totals", () => {
  const neg = chart({ type: "pie", series: [{ name: "", color: null, values: [3, -1] }] });
  assert.ok(validateVizConfig(neg).some((e) => e.includes("negative")));
  const zeros = chart({ type: "donut", series: [{ name: "", color: null, values: [0, 0] }] });
  assert.ok(validateVizConfig(zeros).some((e) => e.includes("positive")));
  const one = chart({ type: "pie", series: [{ name: "", color: null, values: [5, 0] }] });
  assert.ok(validateVizConfig(one).some((e) => e.includes("two slices")));
});

test("progress values can't exceed the target", () => {
  const over = chart({ type: "progress", series: [{ name: "", color: null, values: [40, 120] }] });
  assert.ok(validateVizConfig(over).some((e) => e.includes("target")));
  const fine = chart({ type: "progress", maxValue: 200, series: [{ name: "", color: null, values: [40, 120] }] });
  assert.equal(validateVizConfig(fine).length, 0);
});

test("bar and line charts allow negative values", () => {
  const neg = chart({ type: "bar", series: [{ name: "", color: null, values: [3, -1] }] });
  assert.equal(validateVizConfig(neg).length, 0);
});

test("non-chart types enforce their own minimums", () => {
  assert.ok(validateVizConfig(sourced({ type: "stats" })).some((e) => e.includes("statistic")));
  assert.ok(validateVizConfig(sourced({ type: "timeline", items: [{ date: "2024", title: "x", description: "" }] })).some((e) => e.includes("two events")));
  assert.ok(validateVizConfig(sourced({ type: "beforeAfter" })).some((e) => e.includes("before and after")));
  assert.ok(validateVizConfig(sourced({ type: "table" })).some((e) => e.includes("column")));
  const ok = sourced({
    type: "beforeAfter",
    before: { label: "2020", value: 10, note: "" },
    after: { label: "2024", value: 14, note: "" },
  });
  assert.equal(validateVizConfig(ok).length, 0);
});

// ── Encoding round-trip ──────────────────────────────────────────────────

test("config survives the base64 storage round-trip", () => {
  const config = chart({ title: "X & Y — “quoted”" });
  const decoded = decodeVizConfig(encodeVizConfig(config));
  assert.deepEqual(decoded, sanitizeVizConfig(config));
  // Encoded payload never carries quotes or angle brackets into stored HTML.
  assert.ok(!/[<>"']/.test(encodeVizConfig(config)));
});

test("extractVizConfig reads the stored block attribute", () => {
  const config = chart();
  const block = `<figure class="dataviz" data-dataviz data-viz-config="${encodeVizConfig(config)}"><figcaption>Chart: Test</figcaption></figure>`;
  assert.ok(isDatavizBlock(block));
  const extracted = extractVizConfig(block);
  assert.equal(extracted.type, "comparison");
  assert.equal(extracted.title, "Test chart");
  assert.equal(extractVizConfig("<p>no chart here</p>"), null);
  assert.equal(extractVizConfig(`<figure data-dataviz data-viz-config="%%%"></figure>`), null);
});

test("fallback text names the chart and its source", () => {
  const config = chart({ sources: [{ label: "MOSPI", url: "https://x.y" }], originalResearch: false });
  const text = vizFallbackText(config);
  assert.ok(text.includes("Test chart"));
  assert.ok(text.includes("MOSPI"));
});

// ── Backend rewrite ──────────────────────────────────────────────────────

test("rewriteDatavizBlocks normalizes configs and leaves plain blocks alone", () => {
  const config = chart({ decimals: "junk", sources: [{ label: "S", url: "javascript:x" }] });
  const dirty = `<figure class="dataviz" data-dataviz data-viz-config="${btoa(JSON.stringify(config))}"><figcaption>x</figcaption></figure>`;
  const result = rewriteDatavizBlocks(["<p>text</p>", dirty]);
  assert.ok("blocks" in result);
  assert.equal(result.blocks[0], "<p>text</p>");
  const re = extractVizConfig(result.blocks[1]);
  assert.equal(re.decimals, 0);
  assert.equal(re.sources[0].url, "");
});

test("rewriteDatavizBlocks reports invalid and unreadable blocks", () => {
  const bad = `<figure data-dataviz data-viz-config="${btoa(JSON.stringify({ type: "pie", title: "", series: [], labels: [] }))}"></figure>`;
  const result = rewriteDatavizBlocks([bad]);
  assert.ok("error" in result);
  const unreadable = `<figure data-dataviz data-viz-config="!!!notbase64!!!"></figure>`;
  assert.ok("error" in rewriteDatavizBlocks([unreadable]));
  const missingAttr = `<figure data-dataviz></figure>`;
  assert.ok("error" in rewriteDatavizBlocks([missingAttr]));
});

test("rewriteDatavizBlocks rejects unattributed charts", () => {
  const config = chart({ originalResearch: false, sources: [] });
  const block = `<figure data-dataviz data-viz-config="${encodeVizConfig(config)}"></figure>`;
  const result = rewriteDatavizBlocks([block]);
  assert.ok("error" in result);
  assert.match(result.error, /source|research/i);
});

// ── CSV import ───────────────────────────────────────────────────────────

test("parseVizCsv imports labelled rows", () => {
  const parsed = parseVizCsv("Schools, 42\nHospitals, 17\n");
  assert.deepEqual(parsed.labels, ["Schools", "Hospitals"]);
  assert.deepEqual(parsed.series[0].values, [42, 17]);
});

test("parseVizCsv reads a header row, multiple series and tolerates units", () => {
  const parsed = parseVizCsv("Region, 2020, 2024\nNorth, 10, 15\nSouth, 4, 9");
  assert.deepEqual(parsed.series.map((s) => s.name), ["2020", "2024"]);
  assert.deepEqual(parsed.series[1].values, [15, 9]);
  // Quoted cells keep commas; currency and % units are stripped for parsing.
  const units = parseVizCsv('A,"₹1,200"\nB, 45%');
  assert.deepEqual(units.series[0].values, [1200, 45]);
  const tabs = parseVizCsv("A\t1,200\nB\t45%");
  assert.deepEqual(tabs.series[0].values, [1200, 45]);
});

test("parseVizCsv rejects junk and oversized imports", () => {
  assert.ok("error" in parseVizCsv(""));
  assert.ok("error" in parseVizCsv("onlylabels"));
  assert.ok("error" in parseVizCsv("a,1,2,3,4,5,6"));
  const tooMany = Array.from({ length: VIZ_LIMITS.maxLabels + 2 }, (_, i) => `r${i},1`).join("\n");
  assert.ok("error" in parseVizCsv(tooMany));
});

// ── Formatting + ticks ───────────────────────────────────────────────────

test("formatVizValue applies format, decimals and affixes", () => {
  const cfg = { decimals: 1, numberFormat: "plain", valuePrefix: "₹", valueSuffix: "", unit: "cr" };
  assert.equal(formatVizValue(12345.67, cfg), "₹12,345.7 cr");
  assert.equal(formatVizValue(1200000, { ...cfg, numberFormat: "compact", decimals: 0 }), "₹12L cr");
  assert.equal(formatVizValue(null, cfg), "—");
  assert.equal(formatVizValue(Infinity, cfg), "—");
});

test("niceTicks returns round steps and copes with flat ranges", () => {
  const ticks = niceTicks(0, 40);
  assert.ok(ticks.length >= 3 && ticks.length <= 6);
  assert.equal(ticks[0], 0);
  assert.deepEqual(niceTicks(5, 5), [5]);
});

test("every viz type has metadata describing it", () => {
  for (const type of VIZ_TYPES) {
    assert.ok(VIZ_TYPE_META[type].label, type);
    assert.ok(VIZ_TYPE_META[type].description, type);
  }
  assert.equal(VIZ_TYPES.length, 12);
});
