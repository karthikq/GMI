"use client";

// Frontend entitlement hook — presentation-only. The server re-checks every
// gated read against the subscription record; this hook exists so client
// components can show or hide UI affordances consistently.
import { useMemo } from "react";
import {
  accessLevelAt,
  effectivePlan,
  FEATURE_MIN_PLAN,
  planAtLeast,
  type AccessLevel,
  type ArticleAccessLike,
  type EntitlementsView,
  type Feature,
  type PlanId,
} from "../entitlements";

export type Entitlements = {
  plan: PlanId;
  can: (feature: Feature) => boolean;
  atLeast: (plan: PlanId) => boolean;
  canRead: (article: ArticleAccessLike, now?: Date) => boolean;
};

// Build an Entitlements object from whatever the server embedded for us.
// `view` is the EntitlementsView from viewerEntitlements(); passing just a
// plan id also works for components that only need the plan comparison.
export function useEntitlements(view?: EntitlementsView | PlanId | null): Entitlements {
  return useMemo(() => {
    const plan = typeof view === "string" ? view : (view?.plan ?? "free");
    const features = typeof view === "object" && view ? view.features : undefined;
    const can = (feature: Feature) =>
      features ? Boolean(features[feature]) : planAtLeast(plan, FEATURE_MIN_PLAN[feature]);
    const atLeast = (min: PlanId) => planAtLeast(plan, min);
    const canRead = (article: ArticleAccessLike, now?: Date) => {
      const level: AccessLevel = accessLevelAt(article, now);
      return planAtLeast(plan, level === "public" ? "free" : level);
    };
    return { plan, can, atLeast, canRead };
  }, [view]);
}

// Convenience for components that only need "is this viewer on a paid plan".
export function usePaidPlan(view?: EntitlementsView | PlanId | null): boolean {
  const { plan } = useEntitlements(view);
  return plan !== "free";
}

export { effectivePlan };
