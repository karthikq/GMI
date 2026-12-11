import { cache, Suspense } from "react";
import { getSessionUser } from "@/lib/auth";
import { canShowAdsForAudience } from "@/lib/adEligibility";
import { effectivePlan } from "@/lib/entitlements";
import {
  canServeRealAds,
  getAdsConfig,
  type AdPlacement,
} from "@/lib/ads";
import AdSlotView from "./AdSlotView";

const requestUser = cache(getSessionUser);

export default async function AdSlot({ placement }: { placement: AdPlacement }) {
  const user = await requestUser();
  const plan = effectivePlan(user);
  if (
    !canShowAdsForAudience(
      plan,
      Boolean(user),
      user?.role === "admin",
      { anonymous: true, free: true },
    )
  ) {
    return null;
  }
  return (
    <Suspense fallback={<AdSlotFallback placement={placement} />}>
      <ConfiguredAdSlot placement={placement} />
    </Suspense>
  );
}

function AdSlotFallback({ placement }: { placement: AdPlacement }) {
  return (
    <aside
      className={`ad-slot ad-slot-${placement}`}
      aria-label="Advertisements"
      data-ad-placement={placement}
    >
      <span className="ad-slot-label">Advertisements</span>
    </aside>
  );
}

async function ConfiguredAdSlot({ placement }: { placement: AdPlacement }) {
  let config;
  try {
    config = await getAdsConfig();
  } catch (error) {
    console.error(
      "[ads] Could not load advertisement settings:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
  const user = await requestUser();
  const plan = effectivePlan(user);
  const placementConfig = config.placements[placement];
  if (
    !placementConfig.enabled ||
    (!placementConfig.desktopVisible && !placementConfig.mobileVisible) ||
    !canShowAdsForAudience(
      plan,
      Boolean(user),
      user?.role === "admin",
      config.subscriptions,
    )
  ) {
    return null;
  }

  const mock = process.env.NODE_ENV !== "production";
  const live =
    canServeRealAds(config) &&
    Boolean(placementConfig.slotId);
  if (!mock && !live) return null;

  return (
    <AdSlotView
      placement={placement}
      config={config}
      mode={mock ? "mock" : "live"}
    />
  );
}
