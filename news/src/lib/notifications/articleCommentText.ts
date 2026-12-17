export function articleCommentNotificationTitle(
  commentCount: number,
  uniqueActorCount: number,
  recentActors: { displayName: string }[],
): string {
  const names = recentActors.map((actor) => actor.displayName).filter(Boolean).slice(0, 2);
  const first = names[0] ?? "A reader";
  if (uniqueActorCount <= 1) {
    return commentCount <= 1
      ? `${first} commented on your article`
      : `${first} posted ${commentCount} comments on your article`;
  }
  if (uniqueActorCount === 2 && names.length === 2) {
    return `${names[0]} and ${names[1]} commented on your article`;
  }
  const others = uniqueActorCount - names.length;
  return `${names.join(", ")} and ${others} ${others === 1 ? "other" : "others"} commented on your article`;
}
