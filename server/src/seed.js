import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sections as canonicalSections, subsections } from "./categories.js";
import { sections } from "./data.js";
import { client, collections, connect } from "./db.js";

// Subscribers saved before the move to MongoDB.
const SUBSCRIBERS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "subscribers.json");

async function importSubscribers() {
  let saved;
  try {
    saved = JSON.parse(await readFile(SUBSCRIBERS_FILE, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return 0;
    throw error;
  }
  if (!saved.length) return 0;
  await collections.subscribers.bulkWrite(
    saved.map(({ email, subscribedAt }) => ({
      updateOne: {
        filter: { email },
        update: { $setOnInsert: { email, subscribedAt: new Date(subscribedAt) } },
        upsert: true,
      },
    })),
  );
  return saved.length;
}

// Replaces sections with the sample data. Articles, markets and subscribers
// are kept untouched.
export async function seed() {
  await collections.sections.deleteMany({});
  await collections.sections.insertMany(
    sections.map((section, order) => ({ ...section, order })),
  );
  return { sections: sections.length, subscribers: await importSubscribers() };
}

const slugify = (title) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// Default mega-menu membership — mirrors NAV_GROUPS in
// ../news/src/lib/taxonomy.ts. Admin edits through the dashboard win: these
// are insert-only defaults.
const NAV_GROUP_DEFAULTS = new Map([
  ["india", "news-money"], ["world", "news-money"], ["politics", "news-money"],
  ["economy", "news-money"], ["environment", "news-money"],
  ["business", "news-money"], ["markets", "news-money"],
  ["technology", "tech-science"], ["science", "tech-science"],
  ["automobile", "tech-science"], ["gaming", "tech-science"],
  ["entertainment", "life-culture"], ["culture", "life-culture"],
  ["lifestyle", "life-culture"], ["travel", "life-culture"],
  ["education", "society"], ["health", "society"], ["sports", "society"],
  ["opinion", "perspectives"], ["longform", "perspectives"], ["in-pictures", "perspectives"],
]);

const PRIMARY_NAV_SLUGS = new Set([
  "india", "world", "politics", "business", "markets", "technology",
  "sports", "entertainment", "opinion",
]);

// Upserts the canonical sections/subsections tree without touching existing
// categories or their articles: order is refreshed on every run while names,
// blurbs, flags, groups and SEO fields are only written on insert, so admin
// edits survive. Safe to run repeatedly.
export async function seedCategories() {
  const now = new Date();
  await Promise.all(
    canonicalSections.map((section, order) =>
      collections.sections.updateOne(
        { parent: null, slug: section.slug },
        {
          $set: { order, updatedAt: now },
          $setOnInsert: {
            name: section.name,
            blurb: section.blurb,
            parent: null,
            navOrder: PRIMARY_NAV_SLUGS.has(section.slug) ? order + 1 : 99 + order,
            navGroup: NAV_GROUP_DEFAULTS.get(section.slug),
            active: true,
            showInNav: true,
            showInMegaMenu: true,
            showOnHomepage: true,
            showInFooter: true,
            newsletter: true,
            featured: false,
            createdAt: now,
          },
        },
        { upsert: true },
      ),
    ),
  );
  const parents = await collections.sections
    .find(
      { parent: null, slug: { $in: canonicalSections.map((s) => s.slug) } },
      { projection: { slug: 1 } },
    )
    .toArray();
  const parentIds = new Map(parents.map((doc) => [doc.slug, doc._id]));
  const writes = canonicalSections.flatMap((section) => {
    const parentId = parentIds.get(section.slug);
    if (!parentId) return [];
    return (subsections[section.slug] ?? []).map((sub, order) =>
      collections.sections.updateOne(
        { parent: parentId, slug: sub.slug ?? slugify(sub.name) },
        {
          $set: { order, updatedAt: now },
          $setOnInsert: {
            name: sub.name,
            blurb: sub.blurb ?? `Latest ${sub.name} news, analysis and updates.`,
            parent: parentId,
            group: sub.group ?? "topics",
            active: true,
            showInNav: true,
            featured: order < 8,
            createdAt: now,
          },
        },
        { upsert: true },
      ),
    );
  });
  await Promise.all(writes);

  // Second pass: resolve parentSub slugs into ids — only where the doc
  // doesn't already carry a link, so re-runs stay no-ops.
  const linkJobs = canonicalSections.flatMap((section) => {
    const parentId = parentIds.get(section.slug);
    if (!parentId) return [];
    return (subsections[section.slug] ?? [])
      .filter((sub) => sub.parentSub)
      .map(async (sub) => {
        const parentSub = await collections.sections.findOne(
          { parent: parentId, slug: sub.parentSub },
          { projection: { _id: 1 } },
        );
        if (!parentSub) return;
        await collections.sections.updateOne(
          { parent: parentId, slug: sub.slug ?? slugify(sub.name), parentSub: { $exists: false } },
          { $set: { parentSub: parentSub._id, updatedAt: now } },
        );
      });
  });
  await Promise.all(linkJobs);
  return { sections: canonicalSections.length, subsections: writes.length };
}

async function main() {
  await connect();
  const counts = await seed();
  await seedCategories();
  console.log(`Seeded ${counts.sections} sections; imported ${counts.subscribers} saved subscribers.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .catch((error) => {
      console.error("[seed] failed:", error);
      process.exitCode = 1;
    })
    .finally(() => client.close());
}
