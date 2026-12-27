import "server-only";
import { cache } from "react";
import { collections, connect } from "./db";
import {
  AD_PLACEMENTS,
  AD_PLACEMENT_LABELS,
  type AdPlacementConfig,
  type AdPlacement,
  type AdsConfig,
} from "./adConfig";

export {
  AD_PLACEMENTS,
  AD_PLACEMENT_LABELS,
  type AdPlacement,
  type AdsConfig,
} from "./adConfig";

const DEFAULT_PLACEMENT: AdPlacementConfig = {
  enabled: true,
  slotId: "",
  desktopVisible: true,
  mobileVisible: true,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function isAdsenseClientId(value: unknown): value is string {
  return typeof value === "string" && /^ca-pub-\d{16}$/.test(value);
}

function environmentClientId(): string {
  const clientId =
    process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID?.trim() ??
    process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim() ??
    "";
  if (isAdsenseClientId(clientId)) return clientId;
  const publisherId = process.env.ADSENSE_PUBLISHER_ID?.trim() ?? "";
  return /^pub-\d{16}$/.test(publisherId) ? `ca-${publisherId}` : "";
}

function defaultConfig(): AdsConfig {
  const clientId = environmentClientId();
  return {
    enabled: false,
    clientId,
    testMode: process.env.NEXT_PUBLIC_ADSENSE_TEST_MODE !== "false",
    requireCertifiedCmp: true,
    subscriptions: { anonymous: true, free: true },
    placements: Object.fromEntries(
      AD_PLACEMENTS.map((placement) => [placement, { ...DEFAULT_PLACEMENT }]),
    ) as Record<AdPlacement, AdPlacementConfig>,
    webStoryInterstitial: {
      enabled: true,
      adClient: clientId,
      adSlot: "",
      frequency: 3,
      minContentSlides: 4,
    },
    updatedAt: null,
  };
}

function positiveInteger(value: unknown, fallback: number): number {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= 1000
    ? value
    : fallback;
}

function normalizeConfig(value: unknown): AdsConfig {
  const defaults = defaultConfig();
  if (!isRecord(value)) return defaults;

  const placements = isRecord(value.placements) ? value.placements : {};
  const normalizedPlacements = Object.fromEntries(
    AD_PLACEMENTS.map((placement) => {
      const current = isRecord(placements[placement]) ? placements[placement] : {};
      const slotId = typeof current.slotId === "string" ? current.slotId.trim() : "";
      return [
        placement,
        {
          enabled:
            typeof current.enabled === "boolean"
              ? current.enabled
              : defaults.placements[placement].enabled,
          slotId: /^\d{1,20}$/.test(slotId) ? slotId : "",
          desktopVisible:
            typeof current.desktopVisible === "boolean"
              ? current.desktopVisible
              : defaults.placements[placement].desktopVisible,
          mobileVisible:
            typeof current.mobileVisible === "boolean"
              ? current.mobileVisible
              : defaults.placements[placement].mobileVisible,
        },
      ];
    }),
  ) as Record<AdPlacement, AdPlacementConfig>;
  const subscriptions = isRecord(value.subscriptions) ? value.subscriptions : {};
  const rawClientId =
    typeof value.clientId === "string"
      ? value.clientId === ""
        ? ""
        : isAdsenseClientId(value.clientId)
          ? value.clientId
          : ""
      : defaults.clientId;
  const interstitial = isRecord(value.webStoryInterstitial)
    ? value.webStoryInterstitial
    : {};
  const interstitialSlot =
    typeof interstitial.adSlot === "string" && /^\d{1,20}$/.test(interstitial.adSlot.trim())
      ? interstitial.adSlot.trim()
      : "";

  return {
    enabled: typeof value.enabled === "boolean" ? value.enabled : defaults.enabled,
    clientId: rawClientId,
    testMode: typeof value.testMode === "boolean" ? value.testMode : defaults.testMode,
    requireCertifiedCmp:
      typeof value.requireCertifiedCmp === "boolean"
        ? value.requireCertifiedCmp
        : defaults.requireCertifiedCmp,
    subscriptions: {
      anonymous:
        typeof subscriptions.anonymous === "boolean" ? subscriptions.anonymous : true,
      free: typeof subscriptions.free === "boolean" ? subscriptions.free : true,
    },
    placements: normalizedPlacements,
    webStoryInterstitial: {
      enabled:
        typeof interstitial.enabled === "boolean"
          ? interstitial.enabled
          : defaults.webStoryInterstitial.enabled,
      adClient: rawClientId,
      adSlot: interstitialSlot,
      frequency: positiveInteger(
        interstitial.frequency,
        defaults.webStoryInterstitial.frequency,
      ),
      minContentSlides: positiveInteger(
        interstitial.minContentSlides,
        defaults.webStoryInterstitial.minContentSlides,
      ),
    },
    updatedAt:
      typeof value.updatedAt === "string" && !Number.isNaN(Date.parse(value.updatedAt))
        ? value.updatedAt
        : null,
  };
}

export const getAdsConfig = cache(async (): Promise<AdsConfig> => {
  await connect();
  const doc = await collections.settings.findOne({ _id: "advertisements" });
  if (!doc?.value) return defaultConfig();

  try {
    return normalizeConfig(JSON.parse(doc.value));
  } catch (error) {
    console.error(
      "[ads] Stored advertisement configuration is invalid:",
      error instanceof Error ? error.message : error,
    );
    return defaultConfig();
  }
});

export function validateAdsConfigInput(value: unknown):
  | { config: Omit<AdsConfig, "updatedAt"> }
  | { error: string } {
  if (!isRecord(value) || !isRecord(value.subscriptions) || !isRecord(value.placements)) {
    return { error: "Advertisement settings are incomplete." };
  }
  if (
    typeof value.enabled !== "boolean" ||
    typeof value.testMode !== "boolean" ||
    typeof value.requireCertifiedCmp !== "boolean"
  ) {
    return { error: "Global advertisement settings must be enabled or disabled." };
  }
  if (typeof value.clientId !== "string" || (value.clientId && !isAdsenseClientId(value.clientId))) {
    return { error: "Enter the publisher ID in ca-pub- followed by the 16-digit account ID format." };
  }
  if (
    typeof value.subscriptions.anonymous !== "boolean" ||
    typeof value.subscriptions.free !== "boolean"
  ) {
    return { error: "Anonymous and free-reader settings must be enabled or disabled." };
  }
  const interstitial = isRecord(value.webStoryInterstitial)
    ? value.webStoryInterstitial
    : {};
  if (value.webStoryInterstitial !== undefined && !isRecord(value.webStoryInterstitial)) {
    return { error: "Web Story interstitial settings are incomplete." };
  }
  if (
    interstitial.enabled !== undefined &&
    typeof interstitial.enabled !== "boolean"
  ) {
    return { error: "Web Story interstitial must be enabled or disabled." };
  }
  if (
    interstitial.adClient !== undefined &&
    (typeof interstitial.adClient !== "string" ||
      (interstitial.adClient !== "" && interstitial.adClient !== value.clientId.trim()))
  ) {
    return { error: "Web Story ads must use the configured AdSense publisher ID." };
  }
  if (
    interstitial.adSlot !== undefined &&
    (typeof interstitial.adSlot !== "string" ||
      (interstitial.adSlot.trim() !== "" && !/^\d{1,20}$/.test(interstitial.adSlot.trim())))
  ) {
    return { error: "Enter a numeric AdSense slot ID for Web Story interstitials." };
  }
  for (const field of ["frequency", "minContentSlides"] as const) {
    if (
      interstitial[field] !== undefined &&
      (typeof interstitial[field] !== "number" ||
        !Number.isSafeInteger(interstitial[field]) ||
        interstitial[field] < 1 ||
        interstitial[field] > 1000)
    ) {
      return {
        error: `Web Story ${field === "frequency" ? "frequency" : "minimum content slides"} must be a whole number from 1 to 1000.`,
      };
    }
  }

  const normalizedPlacements = {} as Record<AdPlacement, AdPlacementConfig>;
  for (const placement of AD_PLACEMENTS) {
    const config = value.placements[placement];
    if (
      !isRecord(config) ||
      typeof config.enabled !== "boolean" ||
      typeof config.desktopVisible !== "boolean" ||
      typeof config.mobileVisible !== "boolean" ||
      typeof config.slotId !== "string"
    ) {
      return { error: `Settings for ${AD_PLACEMENT_LABELS[placement]} are incomplete.` };
    }
    const slotId = config.slotId.trim();
    if (slotId && !/^\d{1,20}$/.test(slotId)) {
      return { error: `Enter a numeric AdSense slot ID for ${AD_PLACEMENT_LABELS[placement]}.` };
    }
    normalizedPlacements[placement] = {
      enabled: config.enabled,
      slotId,
      desktopVisible: config.desktopVisible,
      mobileVisible: config.mobileVisible,
    };
  }

  return {
    config: {
      enabled: value.enabled,
      clientId: value.clientId.trim(),
      testMode: value.testMode,
      requireCertifiedCmp: value.requireCertifiedCmp,
      subscriptions: {
        anonymous: value.subscriptions.anonymous,
        free: value.subscriptions.free,
      },
      placements: normalizedPlacements,
      webStoryInterstitial: {
        enabled:
          typeof interstitial.enabled === "boolean"
            ? interstitial.enabled
            : true,
        adClient: value.clientId.trim(),
        adSlot:
          typeof interstitial.adSlot === "string"
            ? interstitial.adSlot.trim()
            : "",
        frequency:
          typeof interstitial.frequency === "number"
            ? interstitial.frequency
            : 3,
        minContentSlides:
          typeof interstitial.minContentSlides === "number"
            ? interstitial.minContentSlides
            : 4,
      },
    },
  };
}

export async function saveAdsConfig(config: Omit<AdsConfig, "updatedAt">): Promise<AdsConfig> {
  const updatedAt = new Date().toISOString();
  const saved = { ...config, updatedAt };
  await connect();
  await collections.settings.updateOne(
    { _id: "advertisements" },
    { $set: { value: JSON.stringify(saved) } },
    { upsert: true },
  );
  return saved;
}

export function publicAdsConfig(config: AdsConfig) {
  return {
    enabled: config.enabled,
    clientId: config.clientId,
    testMode: config.testMode,
    requireCertifiedCmp: config.requireCertifiedCmp,
    subscriptions: config.subscriptions,
    placements: config.placements,
    webStoryInterstitial: config.webStoryInterstitial,
    updatedAt: config.updatedAt,
  };
}

export function canServeRealAds(config: AdsConfig): boolean {
  return (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PUBLIC_ADSENSE_ENABLED === "true" &&
    config.enabled &&
    !config.testMode &&
    isAdsenseClientId(config.clientId)
  );
}
