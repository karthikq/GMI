import type { Newsletter } from "./newsletters.ts";
import type { PlanId } from "./plans.ts";

export const FREE_BRIEFING_EMAIL_LIMIT = 5;

export function briefingIssueDisposition(plan: PlanId, sentCount: number) {
  if (plan !== "free") return "unlimited";
  if (sentCount >= FREE_BRIEFING_EMAIL_LIMIT) return "limit";
  return sentCount === FREE_BRIEFING_EMAIL_LIMIT - 1 ? "final" : "allow";
}

export function hasNewsletterTierAccess(plan: PlanId, tier: Newsletter["tier"]): boolean {
  if (tier === "free") return true;
  if (tier === "premium_plus") return plan === "premium-plus";
  return plan !== "free";
}
