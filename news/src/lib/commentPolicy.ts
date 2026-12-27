import { canUseFeature, type UserLike } from "./entitlements.ts";

const EDITORIAL_ROLES = new Set(["admin", "editor", "journalist", "editorial"]);

export function canUserComment(user: UserLike): boolean {
  if (!user) return false;
  return (
    EDITORIAL_ROLES.has(user.role?.toLowerCase() ?? "") ||
    canUseFeature(user, "premium-articles")
  );
}

export function shouldRequireCommentApproval(user: { plan?: string; role?: string }, moderation: string) {
  const editorial = EDITORIAL_ROLES.has(user.role?.toLowerCase() ?? "");
  const free = !user.plan || user.plan === "free";
  return free && !editorial && moderation === "pre";
}
