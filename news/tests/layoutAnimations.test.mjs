import test from "node:test";
import assert from "node:assert/strict";
import {
  blockAnimation,
  defaultPageConfig,
  defaultSectionConfig,
  defaultAnimationType,
  sanitizeBlock,
} from "../src/lib/layouts.ts";

const block = (overrides = {}) => ({
  id: "latest",
  title: "Latest",
  layout: "adaptive",
  source: "latest",
  articleCount: 4,
  displayOrder: 1,
  enabled: true,
  homepageBlockType: "latest-news",
  ...overrides,
});

test("legacy homepage blocks resolve animation defaults without requiring saved fields", () => {
  assert.equal(defaultAnimationType("main-hero"), "none");
  assert.equal(defaultAnimationType("across-desks"), "staggered");
  assert.equal(defaultAnimationType("news-this-week"), "staggered");
  assert.deepEqual(blockAnimation(block()), {
    enabled: true,
    type: "fade-up",
    duration: 600,
    staggerDelay: 80,
  });
  assert.equal(blockAnimation(block({ homepageBlockType: "main-hero" })).enabled, false);
  assert.deepEqual(blockAnimation(block({
    homepageBlockType: "main-hero",
    animationEnabled: true,
    animationType: "fade-up",
  })), {
    enabled: false,
    type: "none",
    duration: 600,
    staggerDelay: 80,
  });
});

test("animation settings are sanitized and preserved on saved layout blocks", () => {
  const saved = sanitizeBlock(block({
    animationEnabled: false,
    animationType: "staggered",
    animationDuration: 900,
    staggerDelay: 120,
  }), []);

  assert.equal(saved?.animationEnabled, false);
  assert.equal(saved?.animationType, "staggered");
  assert.equal(saved?.animationDuration, 900);
  assert.equal(saved?.staggerDelay, 120);
});

test("invalid animation settings do not invalidate or hide a legacy block", () => {
  const saved = sanitizeBlock(block({
    animationType: "bounce",
    animationDuration: 9000,
    staggerDelay: -10,
  }), []);

  assert.equal(saved?.id, "latest");
  assert.equal(saved?.animationType, undefined);
  assert.equal(saved?.animationDuration, undefined);
  assert.equal(saved?.staggerDelay, undefined);
  assert.ok(saved);
  assert.equal(blockAnimation(saved).type, "fade-up");
});

test("desk collection selections are validated and limited to one", () => {
  const saved = sanitizeBlock(block({
    homepageBlockType: "desk-collections",
    deskCollectionSlugs: ["science", "business", "economy", "science", "not-a-desk"],
  }), []);

  assert.deepEqual(saved?.deskCollectionSlugs, ["science"]);
  assert.equal(sanitizeBlock(block({ homepageBlockType: "desk-collections" }), [])?.deskCollectionSlugs, undefined);
  assert.equal(sanitizeBlock(block({
    homepageBlockType: "desk-collections",
    deskCollectionSlugs: [],
  }), [])?.deskCollectionSlugs, undefined);
});

test("the homepage following block defaults to the editorial layout and five stories", () => {
  const following = defaultPageConfig("home").blocks.find(
    (item) => item.homepageBlockType === "following",
  );
  assert.equal(following?.articleCount, 5);
  assert.equal(following?.followingPresentation, "featured-compact-list");
});

test("following layout options survive sanitization while invalid options are ignored", () => {
  const saved = sanitizeBlock(block({
    homepageBlockType: "following",
    followingPresentation: "featured-compact-list",
    followingFeatured: false,
    followingFilters: true,
    followingReasons: false,
  }), []);

  assert.equal(saved?.followingPresentation, "featured-compact-list");
  assert.equal(saved?.followingFeatured, false);
  assert.equal(saved?.followingFilters, true);
  assert.equal(saved?.followingReasons, false);

  const legacy = sanitizeBlock(block({
    homepageBlockType: "following",
    followingPresentation: "unknown",
    followingFeatured: "false",
  }), []);
  assert.ok(legacy);
  assert.equal(legacy.followingPresentation, undefined);
  assert.equal(legacy.followingFeatured, undefined);
});

test("the default Markets layout has a zero-article dashboard and a separate archive feed", () => {
  const config = defaultSectionConfig("markets");

  assert.equal(config.blocks[0].layout, "market-pulse");
  assert.equal(config.blocks[0].articleCount, 0);
  assert.equal(config.blocks[0].marketConfig?.defaultTab, "overview");
  assert.equal(config.blocks.at(-1)?.source, "all");
  assert.equal(config.blocks.at(-1)?.paginationEnabled, true);
  assert.equal(config.collections.enabled, false);
});

test("nested block structure and valid market settings survive sanitization", () => {
  const saved = sanitizeBlock(block({
    layout: "market-pulse",
    articleCount: 0,
    structureType: "tabbed",
    marketConfig: {
      groups: ["indian_indices", "not-a-group"],
      defaultTab: "indian_indices",
      showVolume: false,
    },
    subsections: [
      block({
        id: "latest-market",
        title: "Latest market coverage",
        source: "subsection",
        subsectionSlug: "business",
      }),
    ],
  }), ["business"]);

  assert.equal(saved?.structureType, "tabbed");
  assert.equal(saved?.subsections?.[0].subsectionSlug, "business");
  assert.deepEqual(saved?.marketConfig?.groups, ["indian_indices"]);
  assert.equal(saved?.marketConfig?.defaultTab, "indian_indices");
  assert.equal(saved?.marketConfig?.showVolume, false);
});
