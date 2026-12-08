// Premium archive collections — curated slug lists and "On This Day"
// calendar rules stored in `archiveCollections`, resolved to article cards
// at read time through the same released/published gates every list uses.
import { ObjectId } from "mongodb";
import { io } from "next/cache";
import { collections, connect, type ArchiveCollectionDoc } from "./db";
import { PUBLISHED, RELEASED, fetchArticlesBySlugs } from "./queries";
import type { Article } from "./api";

export type ArchiveCollection = {
  id: string;
  slug: string;
  name: string;
  description?: string;
  kind: "curated" | "on-this-day";
  premiumOnly: boolean;
  articles: Article[];
};

const cleanSlug = (value: unknown) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

// Resolves one collection doc to card data. "On This Day" matches the stored
// month/day across prior years — never the current year (that's just news).
async function resolveCollection(doc: ArchiveCollectionDoc, now: Date): Promise<Article[]> {
  if (doc.kind === "on-this-day" && doc.month && doc.day) {
    const docs = await collections.articles
      .find(
        {
          ...PUBLISHED(),
          $and: [
            RELEASED(),
            {
              $expr: {
                $and: [
                  { $eq: [{ $month: "$publishedAt" }, doc.month] },
                  { $eq: [{ $dayOfMonth: "$publishedAt" }, doc.day] },
                  { $lt: [{ $year: "$publishedAt" }, now.getUTCFullYear()] },
                ],
              },
            },
          ],
        },
        { projection: { slug: 1 } },
      )
      .sort({ publishedAt: -1 })
      .limit(8)
      .toArray();
    return fetchArticlesBySlugs(docs.map((row) => String(row.slug)));
  }
  return fetchArticlesBySlugs((doc.slugs ?? []).slice(0, 12));
}

// Collections for the archive page. `includePremium` comes from the
// premium-archives entitlement — premium-only collections are withheld
// entirely, not just blurred.
export async function listArchiveCollections(
  includePremium: boolean,
): Promise<ArchiveCollection[]> {
  await connect();
  await io();
  const docs = await collections.archiveCollections
    .find({ active: { $ne: false }, ...(includePremium ? {} : { premiumOnly: { $ne: true } }) })
    .sort({ createdAt: -1 })
    .limit(12)
    .toArray();
  const now = new Date();
  const resolved = await Promise.all(
    docs.map(async (doc) => ({
      id: String(doc._id),
      slug: doc.slug,
      name: doc.name,
      ...(doc.description ? { description: doc.description } : {}),
      kind: doc.kind,
      premiumOnly: Boolean(doc.premiumOnly),
      articles: await resolveCollection(doc, now),
    })),
  );
  return resolved.filter((collection) => collection.articles.length > 0);
}

// ── Admin management ───────────────────────────────────────────────────────

export type CollectionInput = {
  name: string;
  description?: string;
  kind: "curated" | "on-this-day";
  slugs?: string[];
  month?: number;
  day?: number;
  premiumOnly?: boolean;
  active?: boolean;
};

function sanitizeInput(input: Record<string, unknown>): CollectionInput | { error: string } {
  const name = String(input.name ?? "").trim().slice(0, 120);
  if (!name) return { error: "Give the collection a name." };
  const kind = input.kind === "on-this-day" ? "on-this-day" : "curated";
  const clean: CollectionInput = {
    name,
    kind,
    premiumOnly: Boolean(input.premiumOnly),
    active: input.active !== false,
  };
  const description = String(input.description ?? "").trim().slice(0, 300);
  if (description) clean.description = description;
  if (kind === "curated") {
    const slugs = (Array.isArray(input.slugs) ? input.slugs : [])
      .map((slug) => cleanSlug(slug))
      .filter(Boolean)
      .slice(0, 60);
    if (!slugs.length) return { error: "Add at least one story slug." };
    clean.slugs = slugs;
  } else {
    const month = Math.floor(Number(input.month));
    const day = Math.floor(Number(input.day));
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return { error: "Pick a valid month and day for On This Day." };
    }
    clean.month = month;
    clean.day = day;
  }
  return clean;
}

export async function createArchiveCollection(
  input: Record<string, unknown>,
  createdBy?: string,
): Promise<{ ok: true; id: string } | { error: string }> {
  await connect();
  const clean = sanitizeInput(input);
  if ("error" in clean) return clean;
  let slug = cleanSlug(clean.name) || "collection";
  for (
    let n = 2;
    await collections.archiveCollections.findOne({ slug }, { projection: { _id: 1 } });
    n += 1
  ) {
    slug = `${cleanSlug(clean.name)}-${n}`;
  }
  const now = new Date();
  const result = await collections.archiveCollections.insertOne({
    slug,
    name: clean.name,
    ...(clean.description ? { description: clean.description } : {}),
    kind: clean.kind,
    ...(clean.slugs ? { slugs: clean.slugs } : {}),
    ...(clean.month ? { month: clean.month, day: clean.day } : {}),
    premiumOnly: Boolean(clean.premiumOnly),
    active: clean.active !== false,
    ...(createdBy ? { createdBy } : {}),
    createdAt: now,
    updatedAt: now,
  } as ArchiveCollectionDoc);
  return { ok: true, id: String(result.insertedId) };
}

export async function updateArchiveCollection(
  id: string,
  input: Record<string, unknown>,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown collection." };
  const clean = sanitizeInput(input);
  if ("error" in clean) return clean;
  const unset: Record<string, string> = {};
  if (!clean.description) unset.description = "";
  if (clean.kind === "curated") {
    unset.month = "";
    unset.day = "";
  } else {
    unset.slugs = "";
  }
  const result = await collections.archiveCollections.updateOne(
    { _id: new ObjectId(id) },
    {
      $set: {
        name: clean.name,
        ...(clean.description ? { description: clean.description } : {}),
        kind: clean.kind,
        premiumOnly: Boolean(clean.premiumOnly),
        active: clean.active !== false,
        updatedAt: new Date(),
        ...(clean.slugs ? { slugs: clean.slugs } : {}),
        ...(clean.month ? { month: clean.month, day: clean.day } : {}),
      },
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    },
  );
  return result.matchedCount ? { ok: true } : { error: "Unknown collection." };
}

export async function deleteArchiveCollection(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (!ObjectId.isValid(id)) return { error: "Unknown collection." };
  const result = await collections.archiveCollections.deleteOne({ _id: new ObjectId(id) });
  return result.deletedCount ? { ok: true } : { error: "Unknown collection." };
}

// Rows for the admin list — no article resolution, just the stored docs.
export async function adminArchiveCollections(): Promise<
  (ArchiveCollectionDoc & { id: string })[]
> {
  await connect();
  const docs = await collections.archiveCollections
    .find()
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  return docs.map((doc) => ({ ...doc, id: String(doc._id) }));
}
