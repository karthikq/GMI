import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStorySlideDeck,
  shouldShowStoryAds,
} from "../src/lib/webStoryAds.ts";

const adConfig = {
  enabled: true,
  clientId: "ca-pub-1234567890123456",
  testMode: false,
  requireCertifiedCmp: true,
  subscriptions: { anonymous: true, free: true },
  placements: {},
  webStoryInterstitial: {
    enabled: true,
    adClient: "ca-pub-1234567890123456",
    adSlot: "1234567890",
    frequency: 3,
    minContentSlides: 4,
  },
  updatedAt: null,
};

test("story ads are limited to non-preview anonymous and free audiences", () => {
  const eligible = { user: null, isPreview: false, adConfig, totalSlides: 4 };
  assert.equal(shouldShowStoryAds(eligible), true);
  assert.equal(shouldShowStoryAds({ ...eligible, isPreview: true }), false);
  assert.equal(shouldShowStoryAds({ ...eligible, totalSlides: 3 }), false);
  assert.equal(shouldShowStoryAds({
    ...eligible,
    user: { plan: "premium" },
  }), false);
  assert.equal(shouldShowStoryAds({
    ...eligible,
    user: { plan: "premium-plus" },
  }), false);
  assert.equal(shouldShowStoryAds({
    ...eligible,
    user: { plan: "free" },
  }), true);
  assert.equal(shouldShowStoryAds({
    ...eligible,
    adConfig: { ...adConfig, enabled: false },
  }), false);
});

test("ad slides are inserted after each Nth content slide, never first or last", () => {
  const slides = Array.from({ length: 7 }, (_, index) => ({ id: `slide-${index + 1}` }));
  const deck = buildStorySlideDeck(slides, {
    showAds: true,
    adConfig: adConfig.webStoryInterstitial,
  });

  assert.deepEqual(
    deck.map((item) => item.id),
    ["slide-1", "slide-2", "slide-3", "ad-after-3", "slide-4", "slide-5", "slide-6", "ad-after-6", "slide-7"],
  );
  assert.equal(deck.at(-1)?.kind, undefined);
  assert.deepEqual(deck[3], {
    id: "ad-after-3",
    kind: "ad",
    slotId: "1234567890",
    clientId: "ca-pub-1234567890123456",
  });
});

test("stories without ad eligibility keep their original slides", () => {
  const slides = [{ id: "one" }, { id: "two" }];
  const deck = buildStorySlideDeck(slides, {
    showAds: false,
    adConfig: adConfig.webStoryInterstitial,
  });
  assert.deepEqual(deck, slides);
});
