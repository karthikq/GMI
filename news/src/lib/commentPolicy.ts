import type { UserLike } from "./entitlements.ts";

export function canUserComment(user: UserLike): boolean {
  return Boolean(user);
}

export function shouldRequireCommentApproval(): false {
  return false;
}
