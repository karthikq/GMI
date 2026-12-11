import { apiBase, internalSecret } from "./ai";
import type { LanguageCode } from "./languages";

/**
 * Cached machine translation of an article's public headline/standfirst,
 * keyed by language code on the stored document (`translations.<lang>`).
 * Filled on demand by the newsroom translate endpoint — see server/src/ai.js.
 */
export type ArticleTranslation = {
  title?: string;
  dek?: string;
  translatedAt?: Date | string;
  model?: string;
};

/** Minimal shape localizeDocs needs — StoredArticle satisfies this. */
export type TranslatableDoc = {
  slug: string;
  title: string;
  dek?: string;
  translations?: Record<string, ArticleTranslation>;
};

// Matches the endpoint's per-call cap; two chunks bounds the added latency
// of a cold-cache page to roughly two provider round-trips.
const BATCH = 30;
const MAX_CHUNKS = 2;

/**
 * Fills `doc.translations[lang]` for every doc missing one, via the internal
 * translate endpoint (which also persists them, so later requests are free).
 * Mutates the docs in place; failures leave the English fields untouched.
 * No-op for English or when the internal secret isn't configured.
 */
export async function localizeDocs<T extends TranslatableDoc>(
  docs: T[],
  lang: LanguageCode,
): Promise<void> {
  if (lang === "en" || !docs.length || !internalSecret()) return;

  const seen = new Set<string>();
  const missing: T[] = [];
  for (const doc of docs) {
    if (seen.has(doc.slug)) continue;
    seen.add(doc.slug);
    if (!doc.translations?.[lang]?.title) missing.push(doc);
  }
  if (!missing.length) return;

  const chunks = [];
  for (let i = 0; i < Math.min(missing.length, BATCH * MAX_CHUNKS); i += BATCH) {
    chunks.push(missing.slice(i, i + BATCH));
  }

  for (const chunk of chunks) {
    try {
      const response = await fetch(`${apiBase()}/api/internal/news-ai/translate`, {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
        headers: {
          accept: "application/json",
          authorization: `Bearer ${internalSecret()}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          lang,
          items: chunk.map((doc) => ({ slug: doc.slug, title: doc.title, dek: doc.dek ?? "" })),
        }),
      });
      if (!response.ok) {
        console.error(`[i18n] translate ${lang} responded ${response.status}`);
        continue;
      }
      const payload = (await response.json()) as {
        translations?: Record<string, { title?: string; dek?: string }>;
        model?: string;
      };
      const map = payload.translations ?? {};
      for (const doc of chunk) {
        const translated = map[doc.slug];
        if (!translated?.title) continue;
        doc.translations = {
          ...(doc.translations ?? {}),
          [lang]: {
            title: translated.title,
            dek: translated.dek || doc.dek,
            translatedAt: new Date(),
            ...(payload.model ? { model: payload.model } : {}),
          },
        };
      }
    } catch (error) {
      console.error(`[i18n] translate ${lang} failed:`, error);
    }
  }
}
