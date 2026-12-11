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
  return {
    enabled: false,
    clientId: environmentClientId(),
    testMode: process.env.NEXT_PUBLIC_ADSENSE_TEST_MODE !== "false",
    requireCertifiedCmp: true,
    subscriptions: { anonymous: true, free: true },
    placements: Object.fromEntries(
      AD_PLACEMENTS.map((placement) => [placement, { ...DEFAULT_PLACEMENT }]),
    ) as Record<AdPlacement, AdPlacementConfig>,
    updatedAt: null,
  };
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

  return {
    enabled: typeof value.enabled === "boolean" ? value.enabled : defaults.enabled,
    clientId:
      typeof value.clientId === "string"
        ? value.clientId === ""
          ? ""
          : isAdsenseClientId(value.clientId)
            ? value.clientId
            : ""
        : defaults.clientId,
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
