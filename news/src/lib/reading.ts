import type { ObjectId } from "mongodb";
import { io } from "next/cache";
import type { Article } from "./api";
import { collections, connect } from "./db";
import { fetchArticlesBySlugs } from "./queries";

/* Per-reader activity: saved stories (bookmarks) and the reading log (reads).
   One document per user+slug in each collection, so re-saving or re-reading
   just updates the row rather than piling up duplicates. */

export async function toggleBookmark(
  userId: ObjectId,
  slug: string,
  section: string,
): Promise<boolean> {
  await connect();
  const filter = { userId, slug };
  const existing = await collections.bookmarks.findOne(filter, {
    projection: { _id: 1 },
  });
  if (existing) {
    await collections.bookmarks.deleteOne(filter);
    return false;
  }
  await collections.bookmarks.insertOne({ ...filter, section, savedAt: new Date() });
  return true;
}

export async function isBookmarked(userId: ObjectId, slug: string): Promise<boolean> {
  await connect();
  const hit = await collections.bookmarks.findOne(
    { userId, slug },
    { projection: { _id: 1 } },
  );
  return Boolean(hit);
}

export async function recordRead(
  userId: ObjectId,
  slug: string,
  section: string,
): Promise<void> {
  await connect();
  await collections.reads.updateOne(
    { userId, slug },
    {
      $set: { section, readAt: new Date() },
      $setOnInsert: { firstReadAt: new Date() },
    },
    { upsert: true },
  );
}

// Every article open counts a view, including anonymous visitors. The counter
// lives on the article so list views and the author dashboard can read it.
export async function recordView(slug: string): Promise<void> {
  await connect();
  await collections.articles.updateOne({ slug }, { $inc: { views: 1 } });
}

export async function getSavedSlugs(userId: ObjectId, limit = 12): Promise<string[]> {
  await connect();
  const docs = await collections.bookmarks
    .find({ userId }, { projection: { slug: 1 } })
    .sort({ savedAt: -1 })
    .limit(limit)
    .toArray();
  return docs.map((d) => d.slug);
}

export async function getRecentReadSlugs(userId: ObjectId, limit = 8): Promise<string[]> {
  await connect();
  const docs = await collections.reads
    .find({ userId }, { projection: { slug: 1 } })
    .sort({ readAt: -1 })
    .limit(limit)
    .toArray();
  return docs.map((d) => d.slug);
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type SavedItem = { article: Article; savedAt: string };
export type ReadItem = { article: Article; readAt: string };
export type Paged<T> = { items: T[]; total: number; page: number; pages: number };

type ActivityDoc = { slug: string; section?: string; savedAt?: Date; readAt?: Date };

// Narrows an ordered activity list (bookmarks or reads) by desk and a free-text
// match against the story's title/dek/author, then hydrates just the current
// page — article documents are only fetched for the rows being rendered.
async function pageActivity(
  docs: ActivityDoc[],
  stamp: "savedAt" | "readAt",
  params: { q?: string; desk?: string; page?: number; per?: number },
): Promise<{ items: { article: Article; at: string }[]; total: number; page: number; pages: number }> {
  const per = Math.min(Math.max(Math.floor(params.per ?? 12), 1), 48);
  let filtered = docs;
  if (params.desk) filtered = filtered.filter((doc) => doc.section === params.desk);
  const q = String(params.q ?? "").trim().slice(0, 80);
  if (q && filtered.length) {
    const rx = escapeRegex(q);
    const hits = await collections.articles
      .find(
        {
          slug: { $in: filtered.map((doc) => doc.slug) },
          $or: ["title", "dek", "author"].map((field) => ({
            [field]: { $regex: rx, $options: "i" },
          })),
        },
        { projection: { slug: 1 } },
      )
      .toArray();
    const keep = new Set(hits.map((hit) => hit.slug));
    filtered = filtered.filter((doc) => keep.has(doc.slug));
  }

  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / per));
  const page = Math.min(Math.max(1, Math.floor(params.page ?? 1)), pages);
  const slice = filtered.slice((page - 1) * per, page * per);
  const bySlug = new Map(
    (await fetchArticlesBySlugs(slice.map((doc) => doc.slug))).map((a) => [a.slug, a]),
  );
  const items = slice.flatMap((doc) => {
    const article = bySlug.get(doc.slug);
    const at = doc[stamp];
    return article && at ? [{ article, at: at.toISOString() }] : [];
  });
  return { items, total, page, pages };
}

// The reader's full saved list for the Saved stories tab — searchable, desk
// filtered and sorted by when each story was bookmarked.
export async function listSavedArticles(
  userId: ObjectId,
  params: { q?: string; desk?: string; sort?: string; page?: number; per?: number },
): Promise<Paged<SavedItem>> {
  await connect();
  await io();
  const docs = (await collections.bookmarks
    .find({ userId })
    .sort({ savedAt: params.sort === "oldest" ? 1 : -1 })
    .toArray()) as unknown as ActivityDoc[];
  const result = await pageActivity(docs, "savedAt", params);
  return {
    ...result,
    items: result.items.map(({ article, at }) => ({ article, savedAt: at })),
  };
}

// The reader's reading log for the Reading history tab, newest first.
export async function listReadArticles(
  userId: ObjectId,
  params: { q?: string; desk?: string; page?: number; per?: number },
): Promise<Paged<ReadItem>> {
  await connect();
  await io();
  const docs = (await collections.reads
    .find({ userId })
    .sort({ readAt: -1 })
    .toArray()) as unknown as ActivityDoc[];
  const result = await pageActivity(docs, "readAt", params);
  return {
    ...result,
    items: result.items.map(({ article, at }) => ({ article, readAt: at })),
  };
}

// Wipes the reader's history — their own rows only, cleared from the
// profile's Reading history tab.
export async function clearReadHistory(userId: ObjectId): Promise<void> {
  await connect();
  await collections.reads.deleteMany({ userId });
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export type ReaderStats = {
  storiesRead: number;
  saved: number;
  streak: number;
  desks: Set<string>;
};

// Counts the reading log plus a day streak: consecutive calendar days with at
// least one read, ending today (or yesterday — today might just not have started).
export async function getReaderStats(userId: ObjectId): Promise<ReaderStats> {
  await connect();
  await io();
  const [savedDocs, readDocs] = await Promise.all([
    collections.bookmarks
      .find({ userId }, { projection: { section: 1 } })
      .toArray(),
    collections.reads
      .find({ userId }, { projection: { section: 1, readAt: 1 } })
      .toArray(),
  ]);

  const days = new Set(
    readDocs.flatMap((read) => {
      const readAt = read.readAt;
      return readAt instanceof Date && Number.isFinite(readAt.getTime())
        ? [dayKey(readAt)]
        : [];
    }),
  );
  const cursor = new Date();
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const desks = new Set<string>();
  for (const doc of [...readDocs, ...savedDocs]) {
    if (doc.section) desks.add(doc.section);
  }
  return { storiesRead: readDocs.length, saved: savedDocs.length, streak, desks };
}
