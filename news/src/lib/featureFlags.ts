// Premium Plus feature switches — a single settings document the admin
// dashboard toggles. Features default ON so a fresh deploy keeps the paid
// tier whole; an explicit false is the only way one goes dark.
import { io } from "next/cache";
import { collections, connect } from "./db";
import {
  isToggleableFeature,
  type Feature,
  type ToggleableFeature,
} from "./entitlements";

export type PremiumPlusFlags = Record<ToggleableFeature, boolean>;

const DEFAULT_FLAGS: PremiumPlusFlags = {
  "deep-dives": true,
  "article-audio": true,
  "premium-archives": true,
  "early-access": true,
};

export async function getPremiumPlusFlags(): Promise<PremiumPlusFlags> {
  await connect();
  await io();
  const doc = await collections.settings.findOne({ _id: "premiumPlus" });
  let parsed: Partial<Record<string, boolean>> = {};
  try {
    parsed = JSON.parse(doc?.value ?? "{}") as Partial<Record<string, boolean>>;
  } catch {
    parsed = {};
  }
  return {
    ...DEFAULT_FLAGS,
    ...(parsed.features as Partial<PremiumPlusFlags> | undefined),
  };
}

// Map for entitlementsView() — every feature stays enabled unless it's a
// toggleable one explicitly switched off.
export function flagsAsFeatureMap(flags: PremiumPlusFlags): Partial<Record<Feature, boolean>> {
  return { ...flags };
}

export async function setPremiumPlusFeature(
  feature: ToggleableFeature,
  enabled: boolean,
): Promise<PremiumPlusFlags | { error: string }> {
  if (!isToggleableFeature(feature)) return { error: "Unknown feature." };
  const current = await getPremiumPlusFlags();
  const next = { ...current, [feature]: Boolean(enabled) };
  await collections.settings.updateOne(
    { _id: "premiumPlus" },
    { $set: { value: JSON.stringify({ features: next, updatedAt: new Date().toISOString() }) } },
    { upsert: true },
  );
  return next;
}
