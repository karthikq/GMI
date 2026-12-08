// Article-type whitelist for server-side validation — mirrors ARTICLE_TYPES
// in ../news/src/lib/taxonomy.ts. Keep the id list in sync with the app.
export const ARTICLE_TYPE_IDS = new Set([
  "news",
  "breaking-news",
  "explainer",
  "analysis",
  "opinion",
  "editorial",
  "interview",
  "investigation",
  "feature-story",
  "longform",
  "photo-story",
  "live-blog",
  "fact-check",
  "review",
  "data-story",
  "special-report",
  "deep-dive",
]);

export const isArticleType = (value) => typeof value === "string" && ARTICLE_TYPE_IDS.has(value);
