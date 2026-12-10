// Backward-compatible author-attribution migration. Introduces the three
// author types (registered / external / desk) on articles that predate them:
//
//   - `createdBy` is backfilled from the legacy `authorId` (the filer) —
//     always safe, never destructive.
//   - Articles whose byline matches the linked account's name/username are
//     classified `authorType: "registered"` and get their canonical
//     `authorSlug` stored.
//   - Articles with no `authorId` at all (e.g. API/RSS inserts) are marked
//     `authorType: "external"` — there is no account to credit; the byline
//     renders as plain text.
//   - Byline != the linked account's name/username is AMBIGUOUS — the
//     manually entered byline may be a different person's name or a desk
//     name. Nothing is classified; the article is flagged for manual review
//     and the editor fixes it on the article edit page. (Meanwhile the
//     public page renders those bylines as plain text once `authorSlug` is
//     stored, since it can no longer mint an internal profile link.)
//
// Bylines matching a top-level desk name are flagged as "possible desk"
// inside the review list — still not auto-classified.
//
// Dry-run by default. Apply with --apply. NEVER runs automatically.
//
//   MONGODB_URI=... MONGODB_DB=meridian node scripts/migrate-authors.mjs
//   MONGODB_URI=... MONGODB_DB=meridian node scripts/migrate-authors.mjs --apply
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const dbName = process.env.MONGODB_DB || "meridian";
const APPLY = process.argv.includes("--apply");

const slugify = (text) =>
  String(text ?? "")
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const canonicalSlug = (user) => {
  const username = typeof user.username === "string" ? user.username.trim().toLowerCase() : "";
  return username || slugify(user.name);
};

const client = new MongoClient(uri);
await client.connect();
const db = client.db(dbName);
const articles = db.collection("articles");
const users = db.collection("users");
const sections = db.collection("sections");

const [docs, allUsers, desks] = await Promise.all([
  articles.find({}).toArray(),
  users.find({}, { projection: { name: 1, username: 1 } }).toArray(),
  sections.find({ parent: null }, { projection: { slug: 1, name: 1 } }).toArray(),
]);
const userById = new Map(allUsers.map((u) => [String(u._id), u]));
const deskSlugs = new Set(desks.map((d) => d.slug));

let createdByBackfill = 0;
let registered = 0;
let external = 0;
let slugBackfill = 0;
const flagged = [];
const writes = [];

for (const doc of docs) {
  const set = {};
  const legacy = !doc.authorType;

  // Accountability: the filer — always backfillable, never ambiguous.
  if (!doc.createdBy && doc.authorId) {
    set.createdBy = doc.authorId;
    createdByBackfill += 1;
  }

  if (legacy) {
    const owner = doc.authorId ? userById.get(String(doc.authorId)) : null;
    if (!doc.authorId || !owner) {
      // No account to credit — the byline can't be an internal author.
      set.authorType = "external";
      external += 1;
    } else {
      const slug = canonicalSlug(owner);
      if (!doc.authorSlug) {
        // Evidence for the display rules + the manual reviewer: whether the
        // byline still matches the credited account's canonical slug.
        set.authorSlug = slug;
        slugBackfill += 1;
      }
      const storedSlug = doc.authorSlug ?? slug;
      if (slugify(doc.author) === storedSlug) {
        set.authorType = "registered";
        registered += 1;
      } else if (slugify(doc.author) === doc.section && deskSlugs.has(doc.section)) {
        set.attributionFlagged = true;
        flagged.push({
          slug: doc.slug,
          byline: doc.author,
          account: owner.name,
          note: "byline equals the filing desk — likely an editorial-desk credit",
        });
      } else {
        set.attributionFlagged = true;
        flagged.push({
          slug: doc.slug,
          byline: doc.author,
          account: owner.name,
          note: "manually entered byline differs from the linked account — review",
        });
      }
    }
  } else if (doc.authorType === "registered" && doc.authorId && !doc.authorSlug) {
    const owner = userById.get(String(doc.authorId));
    if (owner) {
      set.authorSlug = canonicalSlug(owner);
      slugBackfill += 1;
    }
  }

  if (Object.keys(set).length) writes.push({ _id: doc._id, slug: doc.slug, set });
}

console.log(`Scanned ${docs.length} article(s).`);
console.log(`createdBy backfills: ${createdByBackfill}`);
console.log(`authorSlug backfills: ${slugBackfill}`);
console.log(`classified registered: ${registered}`);
console.log(`classified external (no linked account): ${external}`);
console.log(`flagged for manual review: ${flagged.length}`);
for (const item of flagged.slice(0, 50)) {
  console.log(`  - /article/${item.slug} — byline "${item.byline}" vs account "${item.account}": ${item.note}`);
}
if (flagged.length > 50) console.log(`  … and ${flagged.length - 50} more.`);

if (!APPLY) {
  console.log(`\nDRY RUN — no writes made. ${writes.length} update(s) would apply; re-run with --apply to write.`);
} else {
  const ops = writes.map(({ _id, set }) => ({
    updateOne: { filter: { _id }, update: { $set: set } },
  }));
  let applied = 0;
  while (ops.length) {
    const batch = ops.splice(0, 200);
    const res = await articles.bulkWrite(batch, { ordered: false });
    applied += res.modifiedCount;
  }
  console.log(`\nApplied ${applied} update(s).`);
}

await client.close();
