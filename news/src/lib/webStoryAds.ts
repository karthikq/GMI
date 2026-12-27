import { canShowAdsForAudience } from "./adEligibility.ts";
import { effectivePlan, type UserLike } from "./entitlements.ts";
import type { AdsConfig, WebStoryInterstitialConfig } from "./adConfig.ts";

export type StoryInterstitialAdItem = {
  id: string;
  kind: "ad";
  slotId: string;
  clientId: string;
};

export type StorySlideDeckItem<T> = T | StoryInterstitialAdItem;

export function shouldShowStoryAds({
  user,
  isPreview,
  adConfig,
  totalSlides,
}: {
  user: UserLike;
  isPreview: boolean;
  adConfig: AdsConfig | null | undefined;
  totalSlides: number;
}): boolean {
  if (
    isPreview ||
    !adConfig?.enabled ||
    !adConfig.webStoryInterstitial.enabled ||
    !Number.isFinite(totalSlides) ||
    totalSlides < adConfig.webStoryInterstitial.minContentSlides
  ) {
    return false;
  }

  return canShowAdsForAudience(
    effectivePlan(user),
    Boolean(user),
    user?.role === "admin",
    adConfig.subscriptions,
  );
}

export function buildStorySlideDeck<T extends { id: string }>(
  slides: readonly T[],
  options: {
    showAds: boolean;
    adConfig: Pick<WebStoryInterstitialConfig, "adClient" | "adSlot" | "frequency">;
  },
): StorySlideDeckItem<T>[] {
  const { showAds, adConfig } = options;
  if (
    !showAds ||
    !Number.isSafeInteger(adConfig.frequency) ||
    adConfig.frequency < 1
  ) {
    return [...slides];
  }

  const deck: StorySlideDeckItem<T>[] = [];
  slides.forEach((slide, index) => {
    deck.push(slide);
    const contentSlideNumber = index + 1;
    if (
      contentSlideNumber < slides.length &&
      contentSlideNumber % adConfig.frequency === 0
    ) {
      deck.push({
        id: `ad-after-${contentSlideNumber}`,
        kind: "ad",
        slotId: adConfig.adSlot,
        clientId: adConfig.adClient,
      });
    }
  });
  return deck;
}
