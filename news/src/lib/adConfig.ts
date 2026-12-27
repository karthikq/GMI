export const AD_PLACEMENTS = [
  "home-leaderboard",
  "home-in-feed",
  "desk-category",
  "article-body",
  "article-sidebar",
  "related-stories",
] as const;

export type AdPlacement = (typeof AD_PLACEMENTS)[number];

export const AD_PLACEMENT_LABELS: Record<AdPlacement, string> = {
  "home-leaderboard": "Homepage leaderboard",
  "home-in-feed": "Homepage in-feed",
  "desk-category": "Desk and category pages",
  "article-body": "Article body",
  "article-sidebar": "Desktop article sidebar",
  "related-stories": "Related stories",
};

export type AdPlacementConfig = {
  enabled: boolean;
  slotId: string;
  desktopVisible: boolean;
  mobileVisible: boolean;
};

export type WebStoryInterstitialConfig = {
  enabled: boolean;
  adClient: string;
  adSlot: string;
  frequency: number;
  minContentSlides: number;
};

export type AdsConfig = {
  enabled: boolean;
  clientId: string;
  testMode: boolean;
  requireCertifiedCmp: boolean;
  subscriptions: {
    anonymous: boolean;
    free: boolean;
  };
  placements: Record<AdPlacement, AdPlacementConfig>;
  webStoryInterstitial: WebStoryInterstitialConfig;
  updatedAt: string | null;
};
