// Server-side entitlement checks — the only gateway between a request and a
// gated feature. Client components get EntitlementsView for display; every
// real decision is re-made here against the live subscription record.
import { getSessionUser, type SessionUser } from "./auth";
import {
  accessLevelAt,
  canReadAccessLevel,
  effectivePlan,
  entitlementsView,
  FEATURE_MIN_PLAN,
  isToggleableFeature,
  planAtLeast,
  type ArticleAccessLike,
  type EntitlementsView,
  type Feature,
  type PlanId,
} from "./entitlements";
import { getPremiumPlusFlags, type PremiumPlusFlags } from "./featureFlags";
import { isEditorial } from "./roles";

export type Viewer = {
  user: SessionUser | null;
  plan: PlanId;
  flags: PremiumPlusFlags;
};

// One call per request: session user + effective plan + live feature flags.
export async function getViewer(): Promise<Viewer> {
  const [user, flags] = await Promise.all([getSessionUser(), getPremiumPlusFlags()]);
  return { user, plan: effectivePlan(user), flags };
}

// Is a feature usable by this viewer? Both the plan rank and the admin
// switch must agree — non-toggleable features only check the plan.
export function viewerCan(viewer: Viewer, feature: Feature): boolean {
  if (isToggleableFeature(feature) && !viewer.flags[feature]) return false;
  return planAtLeast(viewer.plan, FEATURE_MIN_PLAN[feature]);
}

// The serialisable bundle for client components — embed in props, never
// trust it back on the server.
export function viewerEntitlements(viewer: Viewer): EntitlementsView {
  return entitlementsView({ plan: viewer.plan }, viewer.flags);
}

// Server-action guard: resolves the viewer and answers "error" in the shape
// the existing actions return. Features that are off report as unavailable.
export async function requireFeature(
  feature: Feature,
): Promise<{ viewer: Viewer } | { error: string }> {
  const viewer = await getViewer();
  if (!viewer.user) return { error: "Sign in to use this feature." };
  if (!viewerCan(viewer, feature)) {
    return { error: "That feature needs a Premium Plus subscription." };
  }
  return { viewer };
}

// Article-body authorisation — the same rule the article page applies,
// shared by the audio endpoints and any future body-serving route. Owner and
// editorial bypass; everyone else is measured against the effective level.
export function canReadArticleBody(
  viewer: { user: SessionUser | null; plan: PlanId },
  article: ArticleAccessLike & { authorId?: string },
  now?: Date,
): boolean {
  const user = viewer.user;
  if (user && article.authorId && article.authorId === user.id) return true;
  if (isEditorial(user?.role)) return true;
  return canReadAccessLevel({ plan: viewer.plan }, accessLevelAt(article, now), now);
}

export { accessLevelAt, effectivePlan };
