export function resolveArticleCommentPreference(
  value: unknown,
  explicitlySet: unknown,
): boolean {
  return explicitlySet === true && typeof value === "boolean" ? value : true;
}

export function articleCommentPushEnabled(preference: {
  articleComments: boolean;
  channels: { push: boolean };
}): boolean {
  return preference.articleComments && preference.channels.push;
}
