import type { PlanId } from "./plans";

export function canShowAdsForAudience(
  plan: PlanId,
  signedIn: boolean,
  isAdmin: boolean,
  settings: { anonymous: boolean; free: boolean },
): boolean {
  if (isAdmin) return false;
  return signedIn ? plan === "free" && settings.free : settings.anonymous;
}
