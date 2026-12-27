export function resolveArticleCommentPreference(
  value: unknown,
  explicitlySet: unknown,
): boolean {
  return explicitlySet === true && typeof value === "boolean" ? value : true;
}
