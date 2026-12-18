import { storyOwnerId } from "../attribution.ts";

export function articleCommentRecipientId(article: Record<string, unknown>): string | undefined {
  return storyOwnerId(article);
}
