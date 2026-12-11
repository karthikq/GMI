import "server-only";
import { ObjectId } from "mongodb";
import { collections, connect } from "./db";
import { articleSourceVersion } from "./articleTranslations";
import type { LanguageCode } from "./languages";

export type ArticleTranslation = {
  title?: string;
  dek?: string;
  lead?: string;
  summary?: string;
  content?: unknown;
  seoTitle?: string;
  seoDescription?: string;
  imageAlt?: string;
  caption?: string;
  imageCaptions?: unknown;
  pullQuote?: string;
  poll?: unknown;
  quiz?: unknown;
  translatedAt?: Date | string;
};

export type TranslatableDoc = {
  _id?: ObjectId | string;
  slug: string;
  title: string;
  dek?: string;
  lead?: string;
  body?: unknown;
  updatedAt?: Date;
  translations?: Record<string, ArticleTranslation>;
};

export async function localizeDocs<T extends TranslatableDoc>(
  docs: T[],
  lang: LanguageCode,
): Promise<void> {
  if (lang === "en" || !docs.length) return;
  await connect();
  const ids = docs
    .map((doc) =>
      doc._id instanceof ObjectId
        ? doc._id
        : typeof doc._id === "string" && ObjectId.isValid(doc._id)
          ? new ObjectId(doc._id)
          : null,
    )
    .filter((id): id is ObjectId => id !== null);
  if (!ids.length) return;

  const translations = await collections.articleTranslations
    .find({ articleId: { $in: ids }, language: lang, status: "published" })
    .toArray();
  const byId = new Map(translations.map((translation) => [String(translation.articleId), translation]));
  const sourceArticles = await collections.articles
    .find({ _id: { $in: ids } })
    .project({
      title: 1,
      dek: 1,
      lead: 1,
      summary: 1,
      body: 1,
      seo: 1,
      seoTitle: 1,
      seoDescription: 1,
      poll: 1,
      quiz: 1,
      image: 1,
      imageAlt: 1,
      imageCaption: 1,
      images: 1,
      imageCaptions: 1,
      pullQuote: 1,
      updatedAt: 1,
    })
    .toArray();
  const sourceVersionById = new Map(
    sourceArticles.map((article) => [
      String(article._id),
      articleSourceVersion(article),
    ]),
  );

  for (const doc of docs) {
    doc.translations = {};
    const id = doc._id instanceof ObjectId ? String(doc._id) : doc._id;
    if (!id) continue;
    const translation = byId.get(id);
    if (!translation || translation.sourceVersion !== sourceVersionById.get(id)) continue;
    doc.translations = {
      ...(doc.translations ?? {}),
      [lang]: {
        title: translation.title,
        dek: translation.standfirst,
        lead: translation.lead,
        summary: translation.summary,
        content: translation.content,
        seoTitle: translation.seoTitle,
        seoDescription: translation.seoDescription,
        imageAlt: translation.imageAlt,
        caption: translation.imageCaption ?? translation.caption,
        imageCaptions: translation.imageCaptions,
        pullQuote: translation.pullQuote,
        poll: translation.poll,
        quiz: translation.quiz,
        translatedAt: translation.updatedAt,
      },
    };
  }
}
