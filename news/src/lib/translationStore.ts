import "server-only";
import type { ObjectId } from "mongodb";
import { collections } from "./db";
import { articleSourceVersion } from "./articleTranslations";

export async function markOutdatedArticleTranslations(articleId: ObjectId): Promise<void> {
  const article = await collections.articles.findOne(
    { _id: articleId },
    { projection: { title: 1, dek: 1, lead: 1, summary: 1, body: 1, seo: 1, seoTitle: 1, seoDescription: 1, poll: 1, quiz: 1, image: 1, imageAlt: 1, imageCaption: 1, images: 1, imageCaptions: 1, pullQuote: 1, updatedAt: 1 } },
  );
  if (!article) return;
  const sourceVersion = articleSourceVersion(article);
  const now = new Date();
  await Promise.all([
    collections.articleTranslations.updateMany(
      { articleId, sourceVersion: { $ne: sourceVersion }, status: { $ne: "outdated" } },
      { $set: { status: "outdated", updatedAt: now } },
    ),
    collections.translationJobs.updateMany(
      { articleId, sourceVersion: { $ne: sourceVersion }, status: "pending" },
      { $set: { status: "cancelled", updatedAt: now } },
    ),
  ]);
}
