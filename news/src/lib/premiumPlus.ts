// Premium Plus dashboard data — the profile "Premium Plus" tab. Everything
// here passes through the same published+released gates as public surfaces;
// the tab itself only renders for entitled readers.
import { ObjectId } from "mongodb";
import { io } from "next/cache";
import { collections, connect, type ListenDoc } from "./db";
import {
  LIST,
  PUBLISHED,
  fetchArticlesBySlugs,
  present,
  type StoredArticle,
} from "./queries";
import { categoryMaps } from "./queries";
import { requestLang } from "./requestLang";
import { localizeDocs } from "./translate";
import type { Article } from "./api";
import { listArchiveCollections, type ArchiveCollection } from "./archives";
import { getPremiumPlusFlags } from "./featureFlags";

export type ListenEntry = { article: Article; positionSec: number; durationSec: number; at: string };

export type PlusDashboard = {
  deepDives: Article[];
  audioReady: Article[];
  listened: ListenEntry[];
  continueListening: ListenEntry[];
  earlyAccess: Article[];
  collections: ArchiveCollection[];
};

// Early-access stories inside their members-only window right now — the
// embargo predicate is inverted on purpose: we want stories that are NOT yet
// publicly released but ARE in the early-access window.
export async function fetchEarlyAccessStories(limit = 6): Promise<Article[]> {
  await connect();
  await io();
  const now = new Date();
  const [maps, docs] = await Promise.all([
    categoryMaps(),
    collections.articles
      .find(
        {
          ...PUBLISHED(),
          "earlyAccess.enabled": true,
          "earlyAccess.releaseAt": { $gt: now },
        },
        LIST,
      )
      .sort({ publishedAt: -1 })
      .limit(limit)
      .toArray(),
  ]);
  const lang = await requestLang();
  const stored = docs as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return stored.map((doc) => present(doc, maps, { lang }));
}

// Most recent ready narrations joined back to their story cards.
export async function fetchAudioReadyStories(limit = 6): Promise<Article[]> {
  await connect();
  await io();
  const docs = await collections.articleAudio
    .find({ status: "ready" }, { projection: { slug: 1 } })
    .sort({ generatedAt: -1 })
    .limit(limit)
    .toArray();
  return fetchArticlesBySlugs(docs.map((doc) => doc.slug));
}

async function listenEntries(userId: ObjectId): Promise<ListenEntry[]> {
  const docs = (await collections.listens
    .find({ userId })
    .sort({ listenedAt: -1 })
    .limit(12)
    .toArray()) as unknown as ListenDoc[];
  if (!docs.length) return [];
  const articles = new Map(
    (await fetchArticlesBySlugs(docs.map((doc) => doc.slug))).map((a) => [a.slug, a]),
  );
  return docs.flatMap((doc) => {
    const article = articles.get(doc.slug);
    if (!article) return [];
    return [
      {
        article,
        positionSec: doc.positionSec,
        durationSec: doc.durationSec,
        at: doc.listenedAt.toISOString(),
      },
    ];
  });
}

export async function fetchPlusDashboard(userId: string): Promise<PlusDashboard> {
  const flags = await getPremiumPlusFlags();
  const empty: Article[] = [];
  const [deepDives, audioReady, listened, earlyAccess, collections] = await Promise.all([
    flags["deep-dives"] ? fetchArticlesByType("deep-dive", 4) : Promise.resolve(empty),
    flags["article-audio"] ? fetchAudioReadyStories(4) : Promise.resolve(empty),
    flags["article-audio"] && ObjectId.isValid(userId)
      ? listenEntries(new ObjectId(userId))
      : Promise.resolve([] as ListenEntry[]),
    flags["early-access"] ? fetchEarlyAccessStories(4) : Promise.resolve(empty),
    flags["premium-archives"]
      ? listArchiveCollections(true)
      : Promise.resolve([] as ArchiveCollection[]),
  ]);
  // "Continue listening" = unfinished entries (under 95% through).
  const continueListening = listened.filter(
    (entry) => entry.durationSec > 0 && entry.positionSec < entry.durationSec * 0.95,
  );
  return { deepDives, audioReady, listened: listened.slice(0, 6), continueListening, earlyAccess, collections };
}

async function fetchArticlesByType(articleType: string, limit: number): Promise<Article[]> {
  await connect();
  const [maps, docs, lang] = await Promise.all([
    categoryMaps(),
    collections.articles
      // Published only — no RELEASED gate: this member-facing surface shows
      // early-access stories on purpose.
      .find({ ...PUBLISHED(), articleType }, LIST)
      .sort({ publishedAt: -1 })
      .limit(limit)
      .toArray(),
    requestLang(),
  ]);
  const stored = docs as unknown as StoredArticle[];
  await localizeDocs(stored, lang);
  return stored.map((doc) => present(doc, maps, { lang }));
}
