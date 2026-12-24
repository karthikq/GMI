import { ObjectId } from "mongodb";
import { collections, connect } from "./db";
import { PUBLISHED, RELEASED } from "./queries";

export type QualifyingArticle = {
  slug: string;
  body?: string[];
  section?: string;
  subsection?: string;
  subsectionId?: ObjectId;
  tags?: string[];
  topics?: string[];
  authorId?: string;
  authorIds?: string[];
  updatedAt?: Date;
  publishedAt?: Date;
};

export function plainTextWordCount(body: unknown): number {
  const blocks = Array.isArray(body) ? body : [body];
  const text = blocks
    .map((block) => String(block ?? "").replace(/<[^>]*>/g, " "))
    .join(" ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.split(/\s+/).filter(Boolean).length : 0;
}

export function isQualifyingArticle(article: {
  body?: unknown;
  noindex?: boolean;
}): boolean {
  return article.noindex !== true && plainTextWordCount(article.body) >= 400;
}

export function publishedQualityFilter(): Record<string, unknown> {
  return {
    ...PUBLISHED(),
    noindex: { $ne: true },
    $and: [
      RELEASED(),
      {
        $or: [
          { "review.status": { $exists: false } },
          { "review.status": "published" },
        ],
      },
    ],
  };
}

export async function qualifyingPublishedArticles(
  extra: Record<string, unknown> = {},
): Promise<QualifyingArticle[]> {
  await connect();
  const docs = await collections.articles
    .find(
      { ...publishedQualityFilter(), ...extra },
      {
        projection: {
          slug: 1,
          body: 1,
          section: 1,
          subsection: 1,
          subsectionId: 1,
          tags: 1,
          topics: 1,
          authorId: 1,
          authorIds: 1,
          updatedAt: 1,
          publishedAt: 1,
        },
      },
    )
    .toArray();
  return (docs as unknown as QualifyingArticle[]).filter(isQualifyingArticle);
}

export async function qualifyingArticleCount(
  extra: Record<string, unknown> = {},
): Promise<number> {
  return (await qualifyingPublishedArticles(extra)).length;
}

function authorSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export async function qualifyingAuthorArticleCount(slug: string): Promise<number> {
  await connect();
  const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const user = await collections.users.findOne(
    {
      username: { $regex: `^${escaped}$`, $options: "i" },
      role: { $in: ["admin", "editor", "journalist", "editorial"] },
    },
    { projection: { _id: 1, name: 1 } },
  );
  const resolved =
    user ??
    (
      await collections.users
        .find(
          { role: { $in: ["admin", "editor", "journalist", "editorial"] } },
          { projection: { _id: 1, name: 1 } },
        )
        .toArray()
    ).find((candidate) => authorSlug(String(candidate.name ?? "")) === slug);
  if (!resolved) return 0;
  const id = String(resolved._id);
  return qualifyingArticleCount({
    $or: [{ authorId: id }, { authorIds: id }],
    attributionFlagged: { $ne: true },
    authorType: { $nin: ["external", "desk"] },
  });
}

export async function qualifyingTopicArticleCount(slug: string): Promise<number> {
  const pattern = new RegExp(
    `^${slug.split("-").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s_-]+")}$`,
    "i",
  );
  return qualifyingArticleCount({
    $or: [{ tags: { $regex: pattern } }, { topics: { $regex: pattern } }],
  });
}
