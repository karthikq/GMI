export function articleCommentNotificationTitle(
  commentCount: number,
  uniqueActorCount: number,
  recentActors: { displayName: string }[],
  isReply = false,
): string {
  const names = recentActors.map((actor) => actor.displayName).filter(Boolean).slice(0, 2);
  const first = names[0] ?? "A reader";
  const action = isReply ? "replied to your comment" : "commented on your article";
  if (uniqueActorCount <= 1) {
    if (commentCount <= 1) return `${first} ${action}`;
    return isReply
      ? `${first} posted ${commentCount} replies to your comment`
      : `${first} posted ${commentCount} comments on your article`;
  }
  if (uniqueActorCount === 2 && names.length === 2) {
    return `${names[0]} and ${names[1]} ${action}`;
  }
  const others = uniqueActorCount - names.length;
  return `${names.join(", ")} and ${others} ${others === 1 ? "other" : "others"} ${isReply ? "replied to your comment" : "commented on your article"}`;
}
