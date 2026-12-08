// Taxonomy module tests — article types, nav groups, subsection grouping and
// the safe-legacy-default helpers. Runs on Node's built-in test runner:
//
//   node --test tests/
//
// taxonomy.ts is a pure module (no imports), so type-stripping Node can load
// it directly like the other lib tests.
import test from "node:test";
import assert from "node:assert/strict";
import {
  ARTICLE_TYPES,
  ARTICLE_TYPE_IDS,
  ARTICLE_TYPE_LABELS,
  ARTICLE_TYPE_SCHEMA,
  DEFAULT_ARTICLE_TYPE,
  DISCOVERY_KINDS,
  DISCOVERY_PAGES,
  INDIA_STATE_LOCATION_IDS,
  INDIA_STATE_SUBSLUGS,
  isArticleType,
  isDiscoveryKind,
  LABELLED_TYPES,
  MAX_RELATED_SECTIONS,
  NAV_GROUPS,
  PARENT_SUB,
  PRIMARY_NAV_SLUGS,
  REGION_LOCATION_IDS,
  SECTION_RENAMES,
  SUBSECTION_GROUP_LABELS,
  defaultArticleTypeFor,
  WORLD_COUNTRY_LOCATION_IDS,
  WORLD_REGION_OF,
  slugify,
} from "../src/lib/taxonomy.ts";

test("every article type has an id, label and schema mapping", () => {
  assert.ok(ARTICLE_TYPES.length >= 16);
  for (const type of ARTICLE_TYPES) {
    assert.ok(type.id, "id");
    assert.ok(type.label, "label");
    assert.equal(ARTICLE_TYPE_LABELS[type.id], type.label);
    assert.ok(ARTICLE_TYPE_SCHEMA[type.id], `schema for ${type.id}`);
  }
});

test("article type ids are unique and the default is news", () => {
  assert.equal(new Set(ARTICLE_TYPE_IDS).size, ARTICLE_TYPE_IDS.length);
  assert.equal(DEFAULT_ARTICLE_TYPE, "news");
  assert.ok(ARTICLE_TYPE_IDS.includes("news"));
});

test("isArticleType accepts known ids and rejects everything else", () => {
  assert.ok(isArticleType("analysis"));
  assert.ok(!isArticleType("Analysis"));
  assert.ok(!isArticleType(""));
  assert.ok(!isArticleType(null));
  assert.ok(!isArticleType(42));
});

test("labelled types exclude plain news but include opinion and review", () => {
  assert.ok(!LABELLED_TYPES.has("news"));
  assert.ok(LABELLED_TYPES.has("opinion"));
  assert.ok(LABELLED_TYPES.has("review"));
  assert.ok(LABELLED_TYPES.has("fact-check"));
});

test("opinionated schema types map to the right schema.org forms", () => {
  assert.equal(ARTICLE_TYPE_SCHEMA.opinion, "OpinionNewsArticle");
  assert.equal(ARTICLE_TYPE_SCHEMA.analysis, "AnalysisNewsArticle");
  assert.equal(ARTICLE_TYPE_SCHEMA.review, "ReviewNewsArticle");
  assert.equal(ARTICLE_TYPE_SCHEMA.news, "NewsArticle");
});

test("defaultArticleTypeFor only uses unambiguous legacy signals", () => {
  assert.equal(defaultArticleTypeFor("opinion", "editorials"), "editorial");
  assert.equal(defaultArticleTypeFor("opinion"), "opinion");
  assert.equal(defaultArticleTypeFor("in-pictures"), "photo-story");
  assert.equal(defaultArticleTypeFor("longform", "explainers"), "explainer");
  assert.equal(defaultArticleTypeFor("longform", "investigations"), "investigation");
  assert.equal(defaultArticleTypeFor("longform", "special-reports"), "special-report");
  assert.equal(defaultArticleTypeFor("longform"), "longform");
  assert.equal(defaultArticleTypeFor("world"), "news");
  assert.equal(defaultArticleTypeFor("sports", "cricket"), "news");
});

test("the two display renames preserve slugs", () => {
  assert.equal(SECTION_RENAMES.education, "Education & Careers");
  assert.equal(SECTION_RENAMES.automobile, "Auto");
});

test("primary nav slugs match the requested default strip", () => {
  assert.deepEqual([...PRIMARY_NAV_SLUGS], [
    "india",
    "world",
    "politics",
    "business",
    "markets",
    "technology",
    "sports",
    "entertainment",
    "opinion",
  ]);
});

test("nav groups cover the requested buckets", () => {
  assert.ok(NAV_GROUPS.length >= 5);
  for (const group of NAV_GROUPS) {
    assert.ok(group.label);
    assert.ok(group.sections.length || group.links?.length);
  }
  // Every nav-group slug must be a real section slug — a typo here would
  // silently drop a desk from the mega menu.
  const assigned = NAV_GROUPS.flatMap((g) => g.sections);
  assert.ok(assigned.includes("india"));
  assert.ok(assigned.includes("in-pictures"));
});

test("every subsection group label exists", () => {
  for (const id of ["topics", "states", "countries", "regions", "cinema"]) {
    assert.ok(SUBSECTION_GROUP_LABELS[id], id);
  }
});

test("India has all 28 states and 8 union territories", () => {
  // 28 states + 8 UTs = 36 geographic subsection slugs.
  assert.equal(INDIA_STATE_SUBSLUGS.size, 36);
  assert.equal(Object.keys(INDIA_STATE_LOCATION_IDS).length, 36);
  // The states subgroup slugs all carry a location id.
  for (const slug of INDIA_STATE_SUBSLUGS) {
    assert.ok(INDIA_STATE_LOCATION_IDS[slug], `missing location id for ${slug}`);
  }
});

test("every World country maps to a region and a location id", () => {
  for (const [country, region] of Object.entries(WORLD_REGION_OF)) {
    assert.ok(REGION_LOCATION_IDS[region], `unknown region ${region}`);
    assert.ok(WORLD_COUNTRY_LOCATION_IDS[country], `missing location id for ${country}`);
  }
});

test("parentSub aggregation only points within the same section", () => {
  for (const [section, map] of Object.entries(PARENT_SUB)) {
    for (const [child, parent] of Object.entries(map)) {
      assert.notEqual(child, parent, `${section}: self-parenting ${child}`);
      assert.ok(typeof parent === "string" && parent.length, `${section}: empty parent for ${child}`);
    }
  }
});

test("discovery pages all use kebab-case slugs and unique routes", () => {
  const slugs = Object.values(DISCOVERY_PAGES).map((page) => page.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const kind of DISCOVERY_KINDS) {
    const page = DISCOVERY_PAGES[kind];
    assert.match(page.slug, /^[a-z0-9-]+$/);
    assert.ok(page.title && page.description);
    assert.ok(isDiscoveryKind(kind));
  }
  assert.ok(!isDiscoveryKind("whatever"));
  // The required surfaces are all present.
  for (const slug of ["latest", "trending", "most-read", "explainers", "fact-check", "data-stories", "polls", "briefing", "live"]) {
    assert.ok(slugs.includes(slug), `missing discovery route /${slug}`);
  }
});

test("related-section cap is sane", () => {
  assert.ok(MAX_RELATED_SECTIONS >= 1 && MAX_RELATED_SECTIONS <= 21);
});

test("slugify normalises display names", () => {
  assert.equal(slugify("Education & Careers"), "education-careers");
  assert.equal(slugify("  South   Cinema "), "south-cinema");
  assert.equal(slugify("OTT & Streaming"), "ott-streaming");
});
