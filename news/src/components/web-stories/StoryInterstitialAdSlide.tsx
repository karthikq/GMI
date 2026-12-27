"use client";

import type { AdsConfig } from "@/lib/adConfig";
import type { StoryInterstitialAdItem } from "@/lib/webStoryAds";
import AdSlotView from "@/components/AdSlotView";
import Link from "next/link";

export default function StoryInterstitialAdSlide({
  item,
  config,
  mode,
  onNext,
}: {
  item: StoryInterstitialAdItem;
  config: AdsConfig | null;
  mode: "mock" | "live";
  onNext: () => void;
}) {
  const fallback = (
    <div className="story-interstitial-house-card">
      <span className="story-interstitial-house-kicker">Good Morning Indian</span>
      <h2>Support independent journalism</h2>
      <p>Upgrade to Good Morning Indian Ad-Free.</p>
      <Link href="/subscribe">Explore membership <span aria-hidden="true">→</span></Link>
    </div>
  );
  const adConfig =
    config && config.clientId !== item.clientId
      ? { ...config, clientId: item.clientId }
      : config;

  return (
    <section className="story-interstitial" aria-label="Advertisement">
      <div className="story-interstitial-topbar">
        <span className="story-interstitial-badge">ADVERTISEMENT</span>
        <button type="button" className="story-interstitial-next" onClick={onNext}>
          Next <span aria-hidden="true">›</span>
        </button>
      </div>
      <div className="story-interstitial-safe-container">
        {adConfig ? (
          <AdSlotView
            placement="web-story-interstitial"
            config={adConfig}
            mode={mode}
            slotConfig={{
              enabled: true,
              slotId: item.slotId,
              desktopVisible: true,
              mobileVisible: true,
            }}
            fallbackContent={fallback}
          />
        ) : fallback}
      </div>
    </section>
  );
}
