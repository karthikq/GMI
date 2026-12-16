export function shouldRequireCommentApproval(user: { plan?: string; role?: string }, moderation: string) {
  const editorial = ["admin", "editor", "journalist"].includes(user.role ?? "");
  const free = !user.plan || user.plan === "free";
  return free && !editorial && moderation === "pre";
}
