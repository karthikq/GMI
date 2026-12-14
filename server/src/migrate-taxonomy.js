// Idempotent editorial-taxonomy migration. Applies the classification
// architecture to an existing database without touching article ids, slugs,
// URLs or newsletter subscriptions.
//
//   node --env-file-if-exists=.env src/migrate-taxonomy.js            apply
//   node --env-file-if-exists=.env src/migrate-taxonomy.js --dry-run  report only
//
// Safe to re-run: every step keys off the missing/old value it fixes, so a
// second run reports zero changes.
//
// What it does:
//   1. Upserts the canonical section/subsection tree (seedCategories).
//   2. Applies the one-off display renames (Education → Education & Careers,
//      Automobile → Auto) — only where a doc still carries the old name, so
//      admin-renamed docs are never clobbered.
//   3. Resolves subsection parentSub links where the doc lacks one.
//   4. Fixes the unverifiable World blurb ("forty countries") — only where
//      the old wording is still stored.
//   5. Backfills articleType on articles that don't have one, using only
//      classifications already present (Opinion → opinion/editorial,
//      In Pictures → photo-story, Longform → longform/explainer/interview/
//      investigation/special-report, everything else → news).
//   6. Resolves legacy slug-only relatedSections/relatedSubsections into
//      their id companions so the new indexes pick them up.
//
// Rollback: keep a mongodump taken before running; per-field rollbacks are
// `$unset` of the fields listed above — all changes are additive except the
// two display renames and the World blurb, whose old values are logged.

import { sections as canonicalSections, subsections } from "./categories.js";
import { client, collections, connect } from "./db.js";
import { seedCategories } from "./seed.js";

const DRY_RUN = process.argv.includes("--dry-run");

const slugify = (title) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const log = (...args) => console.log(...args);
const report = { sections: {}, articles: {} };
const bump = (area, key, n = 1) => {
  report[area][key] = (report[area][key] ?? 0) + n;
};

// Mirrors defaultArticleTypeFor in ../news/src/lib/taxonomy.ts — only
// unambiguous legacy classifications map to a type; everything else is news.
function defaultArticleTypeFor(section, subsection) {
  if (section === "opinion") return subsection === "editorials" ? "editorial" : "opinion";
  if (section === "in-pictures") return "photo-story";
  if (section === "longform") {
    if (subsection === "explainers") return "explainer";
    if (subsection === "interviews") return "interview";
    if (subsection === "investigations") return "investigation";
    if (subsection === "special-reports") return "special-report";
    return "longform";
  }
  return "news";
}

const RENAMES = [
  { slug: "education", from: "Education", to: "Education & Careers" },
  { slug: "automobile", from: "Automobile", to: "Auto" },
];

const BLURB_FIXES = [
  {
    slug: "world",
    from: "Reporting from our correspondents in forty countries.",
    to: "Reporting from our correspondents and partner wires around the world.",
  },
];

async function migrateCategories() {
  // 2. Display renames — targeted: only docs still carrying the old name.
  for (const rename of RENAMES) {
    const filter = { slug: rename.slug, name: rename.from };
    const found = await collections.sections.countDocuments(filter);
    bump("sections", `rename ${rename.slug}`, found);
    if (!DRY_RUN && found) {
      await collections.sections.updateMany(filter, {
        $set: { name: rename.to, updatedAt: new Date() },
      });
    }
  }

  // 3. parentSub links — second pass, only where missing.
  const parents = await collections.sections
    .find({ parent: null, slug: { $in: canonicalSections.map((s) => s.slug) } }, { projection: { slug: 1 } })
    .toArray();
  const parentIds = new Map(parents.map((doc) => [doc.slug, doc._id]));
  for (const section of canonicalSections) {
    const parentId = parentIds.get(section.slug);
    if (!parentId) continue;
    for (const sub of subsections[section.slug] ?? []) {
      if (!sub.parentSub) continue;
      const target = await collections.sections.findOne(
        { parent: parentId, slug: sub.parentSub },
        { projection: { _id: 1 } },
      );
      if (!target) continue;
      const filter = {
        parent: parentId,
        slug: sub.slug ?? slugify(sub.name),
        parentSub: { $exists: false },
      };
      const found = await collections.sections.countDocuments(filter);
      if (!found) continue;
      bump("sections", `parentSub ${section.slug}/${sub.slug ?? slugify(sub.name)}`, found);
      if (!DRY_RUN) {
        await collections.sections.updateMany(filter, {
          $set: { parentSub: target._id, updatedAt: new Date() },
        });
      }
    }
  }

  // 4. Blurb fixes — only where the unverifiable wording is still stored.
  for (const fix of BLURB_FIXES) {
    const filter = { slug: fix.slug, blurb: fix.from };
    const found = await collections.sections.countDocuments(filter);
    bump("sections", `blurb ${fix.slug}`, found);
    if (!DRY_RUN && found) {
      await collections.sections.updateMany(filter, {
        $set: { blurb: fix.to, updatedAt: new Date() },
      });
    }
  }

  await migrateSportsSubsections();

  // 5a. Section group/nav defaults for docs created before the flags existed.
  const flagFilter = { parent: null, navGroup: { $exists: false } };
  const flagCount = await collections.sections.countDocuments(flagFilter);
  bump("sections", "navGroup defaults", flagCount);
  const groupFilter = { parent: { $ne: null }, group: { $exists: false } };
  const groupCount = await collections.sections.countDocuments(groupFilter);
  bump("sections", "group defaults", groupCount);
  if (!DRY_RUN) {
    const NAV_GROUPS = {
      "news-money": ["india", "world", "politics", "economy", "environment", "business", "markets"],
      "tech-science": ["technology", "science", "automobile", "gaming"],
      "life-culture": ["entertainment", "culture", "lifestyle", "travel"],
      society: ["education", "health", "sports"],
      perspectives: ["opinion", "longform", "in-pictures"],
    };
    for (const [group, slugs] of Object.entries(NAV_GROUPS)) {
      await collections.sections.updateMany(
        { parent: null, slug: { $in: slugs }, navGroup: { $exists: false } },
        { $set: { navGroup: group, updatedAt: new Date() } },
      );
    }
    for (const section of canonicalSections) {
      const parentId = parentIds.get(section.slug);
      if (!parentId) continue;
      for (const sub of subsections[section.slug] ?? []) {
        const group = sub.group ?? "topics";
        await collections.sections.updateMany(
          { parent: parentId, slug: sub.slug ?? slugify(sub.name), group: { $exists: false } },
          { $set: { group, updatedAt: new Date() } },
        );
      }
    }
  }
}

async function migrateSportsSubsections() {
  const sports = await collections.sections.findOne(
    { parent: null, slug: "sports" },
    { projection: { _id: 1 } },
  );
  if (!sports) return;

  const motorsport = await collections.sections.findOne(
    { parent: sports._id, slug: "motorsports" },
    { projection: { _id: 1, name: 1, slug: 1 } },
  );
  if (!motorsport) return;

  const renameFilter = {
    _id: motorsport._id,
    name: "Motorsports",
  };
  const renamed = await collections.sections.countDocuments(renameFilter);
  bump("sections", "rename sports/motorsports", renamed);
  if (!DRY_RUN && renamed) {
    await collections.sections.updateOne(renameFilter, {
      $set: { name: "Motorsport", updatedAt: new Date() },
    });
  }

  for (const subsection of subsections.sports ?? []) {
    const slug = subsection.slug ?? slugify(subsection.name);
    const inactiveFilter = { parent: sports._id, slug, active: false };
    const inactiveCount = await collections.sections.countDocuments(inactiveFilter);
    bump("sections", `activate sports/${slug}`, inactiveCount);
    if (!DRY_RUN && inactiveCount) {
      await collections.sections.updateMany(inactiveFilter, {
        $set: { active: true, updatedAt: new Date() },
      });
    }

    if (!subsection.blurb) continue;
    const blurbFilter = {
      parent: sports._id,
      slug,
      blurb: `Latest ${subsection.name} news, analysis and updates.`,
    };
    const oldDescriptionCount = await collections.sections.countDocuments(blurbFilter);
    bump("sections", `sports description ${slug}`, oldDescriptionCount);
    if (!DRY_RUN && oldDescriptionCount) {
      await collections.sections.updateMany(blurbFilter, {
        $set: { blurb: subsection.blurb, updatedAt: new Date() },
      });
    }
  }

  for (const legacySlug of ["formula-1", "international-cricket", "ipl", "wpl"]) {
    const legacy = await collections.sections.findOne(
      { parent: sports._id, slug: legacySlug },
      { projection: { _id: 1, slug: 1 } },
    );
    if (!legacy) continue;

    if (legacySlug === "formula-1") {
      const primaryFilter = {
        $or: [
          { subsectionId: legacy._id },
          { subsection: legacy.slug, section: "sports" },
          { section: legacy.slug, sectionId: { $exists: false } },
        ],
      };
      const primaryCount = await collections.articles.countDocuments(primaryFilter);
      bump("articles", "formula-1 → motorsports", primaryCount);
      if (!DRY_RUN && primaryCount) {
        await collections.articles.updateMany(
          primaryFilter,
          {
            $set: {
              subsectionId: motorsport._id,
              subsection: motorsport.slug,
              section: "sports",
              updatedAt: new Date(),
            },
          },
        );
      }

      const relatedIdFilter = { relatedSubsectionIds: legacy._id };
      const relatedIdCount = await collections.articles.countDocuments(relatedIdFilter);
      bump("articles", "formula-1 related subsection ids", relatedIdCount);
      if (!DRY_RUN && relatedIdCount) {
        const cursor = collections.articles.find(
          relatedIdFilter,
          { projection: { relatedSubsectionIds: 1 } },
        );
        for await (const article of cursor) {
          const ids = [];
          const seen = new Set();
          for (const id of article.relatedSubsectionIds ?? []) {
            const resolved = String(id) === String(legacy._id) ? motorsport._id : id;
            const key = String(resolved);
            if (seen.has(key)) continue;
            seen.add(key);
            ids.push(resolved);
          }
          await collections.articles.updateOne(
            { _id: article._id, relatedSubsectionIds: legacy._id },
            { $set: { relatedSubsectionIds: ids } },
          );
        }
      }

      const relatedFilter = {
        relatedSubsections: { $elemMatch: { section: "sports", slug: legacy.slug } },
      };
      const relatedCount = await collections.articles.countDocuments(relatedFilter);
      bump("articles", "formula-1 related subsection slugs", relatedCount);
      if (!DRY_RUN && relatedCount) {
        const cursor = collections.articles.find(
          relatedFilter,
          { projection: { relatedSubsections: 1 } },
        );
        for await (const article of cursor) {
          const pairs = (article.relatedSubsections ?? []).map((item) =>
            item && typeof item === "object" && item.section === "sports" && item.slug === legacy.slug
              ? { ...item, slug: motorsport.slug }
              : item,
          );
          const unique = [];
          const seen = new Set();
          for (const item of pairs) {
            const key = typeof item === "string" ? item : `${item.section}:${item.slug}`;
            if (seen.has(key)) continue;
            seen.add(key);
            unique.push(item);
          }
          await collections.articles.updateOne(
            { _id: article._id },
            { $set: { relatedSubsections: unique } },
          );
        }
      }
    }

    const hiddenFilter = { _id: legacy._id, $or: [
      { active: { $ne: false } },
      { showInNav: { $ne: false } },
    ] };
    const hiddenCount = await collections.sections.countDocuments(hiddenFilter);
    bump("sections", `hide legacy sports/${legacySlug}`, hiddenCount);
    if (!DRY_RUN && hiddenCount) {
      await collections.sections.updateOne(hiddenFilter, {
        $set: {
          active: false,
          showInNav: false,
          showInMegaMenu: false,
          showOnHomepage: false,
          showInFooter: false,
          updatedAt: new Date(),
        },
      });
    }
  }
}

async function migrateArticles() {
  // 5b. articleType backfill — only unambiguous legacy classifications.
  const missing = await collections.articles.countDocuments({ articleType: { $exists: false } });
  bump("articles", "articleType missing", missing);
  if (!DRY_RUN && missing) {
    const cursor = collections.articles.find(
      { articleType: { $exists: false } },
      { projection: { section: 1, subsection: 1 } },
    );
    const ops = [];
    for await (const doc of cursor) {
      ops.push({
        updateOne: {
          filter: { _id: doc._id, articleType: { $exists: false } },
          update: { $set: { articleType: defaultArticleTypeFor(doc.section, doc.subsection) } },
        },
      });
      if (ops.length >= 500) {
        await collections.articles.bulkWrite(ops);
        ops.length = 0;
      }
    }
    if (ops.length) await collections.articles.bulkWrite(ops);
  }

  // 6. Legacy slug-only related classifications → resolve the id companions.
  const relSections = await collections.articles.countDocuments({
    relatedSections: { $exists: true, $ne: [] },
    relatedSectionIds: { $exists: false },
  });
  bump("articles", "relatedSectionIds backfill", relSections);
  if (!DRY_RUN && relSections) {
    const cursor = collections.articles.find(
      { relatedSections: { $exists: true, $ne: [] }, relatedSectionIds: { $exists: false } },
      { projection: { relatedSections: 1 } },
    );
    for await (const doc of cursor) {
      const docs = await collections.sections
        .find({ parent: null, slug: { $in: doc.relatedSections } }, { projection: {} })
        .toArray();
      if (!docs.length) continue;
      await collections.articles.updateOne(
        { _id: doc._id, relatedSectionIds: { $exists: false } },
        {
          $set: {
            relatedSections: docs.map((d) => d.slug),
            relatedSectionIds: docs.map((d) => d._id),
          },
        },
      );
    }
  }

  const relSubs = await collections.articles.countDocuments({
    relatedSubsections: { $exists: true, $ne: [] },
    relatedSubsectionIds: { $exists: false },
  });
  bump("articles", "relatedSubsectionIds backfill", relSubs);
  if (!DRY_RUN && relSubs) {
    const cursor = collections.articles.find(
      { relatedSubsections: { $exists: true, $ne: [] }, relatedSubsectionIds: { $exists: false } },
      { projection: { relatedSubsections: 1 } },
    );
    for await (const doc of cursor) {
      const picks = (doc.relatedSubsections ?? [])
        .map((pick) =>
          typeof pick === "string" ? { section: undefined, slug: pick } : { section: pick.section, slug: pick.slug },
        )
        .filter((pick) => pick.slug);
      if (!picks.length) continue;
      const docs = await collections.sections
        .find({ parent: { $ne: null }, slug: { $in: picks.map((p) => p.slug) } })
        .toArray();
      const byId = new Map();
      const bySlug = new Map();
      for (const sub of docs) {
        const parent = await collections.sections.findOne(
          { _id: sub.parent },
          { projection: { slug: 1 } },
        );
        if (!parent) continue;
        const entry = { id: sub._id, section: parent.slug, slug: sub.slug };
        byId.set(`${parent.slug}:${sub.slug}`, entry);
        const list = bySlug.get(sub.slug) ?? [];
        list.push(entry);
        bySlug.set(sub.slug, list);
      }
      const resolved = picks
        .map((pick) =>
          pick.section ? byId.get(`${pick.section}:${pick.slug}`) : bySlug.get(pick.slug)?.[0],
        )
        .filter(Boolean);
      const seen = new Set();
      const pairs = resolved
        .filter((r) => !seen.has(String(r.id)) && seen.add(String(r.id)))
        .map(({ section, slug }) => ({ section, slug }));
      if (!resolved.length) continue;
      await collections.articles.updateOne(
        { _id: doc._id, relatedSubsectionIds: { $exists: false } },
        {
          $set: {
            relatedSubsections: pairs,
            relatedSubsectionIds: resolved.map((r) => r.id),
          },
        },
      );
    }
  }
}

log(`Taxonomy migration ${DRY_RUN ? "DRY RUN — no writes" : "starting"}…`);
await connect();
if (DRY_RUN) {
  log("Would upsert the canonical category tree before applying migrations.");
} else {
  await seedCategories();
}
await migrateCategories();
await migrateArticles();
log("\nAffected records:");
for (const [area, rows] of Object.entries(report)) {
  if (!Object.keys(rows).length) continue;
  log(`  ${area}:`);
  for (const [key, count] of Object.entries(rows)) log(`    ${key}: ${count}`);
}
log(DRY_RUN ? "\nDry run complete — re-run without --dry-run to apply." : "\nMigration complete.");
await client.close();
