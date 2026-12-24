type TopicArticleIdentity = {
  canonicalId?: string;
  id?: string;
  slug: string;
  title: string;
};

function normalizeHeadline(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function dedupeTopicArticles<T extends TopicArticleIdentity>(
  articles: readonly T[],
): T[] {
  const seenIds = new Set<string>();
  const seenHeadlines = new Set<string>();

  return articles.filter((article) => {
    const identifiers = [article.canonicalId, article.id, article.slug]
      .map((value) => value?.trim().toLowerCase())
      .filter((value): value is string => Boolean(value));
    const headline = normalizeHeadline(article.title);
    if (
      identifiers.some((identifier) => seenIds.has(identifier)) ||
      (headline && seenHeadlines.has(headline))
    ) {
      return false;
    }

    identifiers.forEach((identifier) => seenIds.add(identifier));
    if (headline) seenHeadlines.add(headline);
    return true;
  });
}
