import { storyOwnerId } from "../attribution.ts";

export function articleCommentRecipientId(article: Record<string, unknown>): string | undefined {
  return storyOwnerId(article);
}

export function commentNotificationRecipientId(
  article: Record<string, unknown>,
  parentCommentAuthorId?: string,
): string | undefined {
  return parentCommentAuthorId || articleCommentRecipientId(article);
}
