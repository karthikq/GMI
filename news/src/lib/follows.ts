// Reader following: journalists, editors and news desks. One unified
// `follows` collection backs all three — desk follows additionally write
// through to notificationPreferences.desks so the existing desk-subscription
// pipeline (campaign audiences, the preferences UI) keeps working untouched.
//
//   follows  { userId, targetType: "desk"|"author", targetId: <slug>,
//              notifications: { inApp, push }, createdAt, updatedAt }
//
// Authors are keyed by their public /author/[slug] slug; only writers that
// resolve to an editorial account (journalist/editor/admin) can be followed.
import { ObjectId, type Document } from "mongodb";
import { io } from "next/cache";
import type { Article } from "./api";
import { collections, connect } from "./db";
import {
  RELEASED,
  authorSlug,
  fetchArticlesFiltered,
  resolveEditorialAuthor,
  resolveEditorialAuthors,
  type EditorialAuthor,
} from "./queries";
import type { Role } from "./roles";
import { getPreferences, prefKeyForUser } from "./notifications/preferences";
import { resolveAvatarDetails } from "./avatarSeed";

export type FollowTargetType = "desk" | "author";

export type FollowDoc = Document & {
  userId: ObjectId;
  targetType: FollowTargetType;
  targetId: string; // desk slug or author slug
  notifications: { inApp: boolean; push: boolean };
  createdAt: Date;
  updatedAt: Date;
};

export type FollowStatus = {
  following: boolean;
  notifications: { inApp: boolean; push: boolean };
};

export const FOLLOW_TARGET_TYPES: FollowTargetType[] = ["desk", "author"];
const MAX_FOLLOWS = 500;

export const cleanSlug = (value: unknown): string =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .slice(0, 80);

// ── Target validation ──────────────────────────────────────────────────────

async function activeDeskSlugs(): Promise<Set<string>> {
  const docs = await collections.sections
    .find({ parent: null, active: { $ne: false } }, { projection: { slug: 1 } })
    .toArray();
  return new Set(docs.map((doc) => String(doc.slug)));
}

// An author target must resolve to a live editorial account.
export async function validateTarget(
  targetType: FollowTargetType,
  targetId: string,
): Promise<{ ok: true; author?: EditorialAuthor } | { error: string }> {
  await connect();
  if (targetType === "desk") {
    const slugs = await activeDeskSlugs();
    return slugs.has(targetId) ? { ok: true } : { error: "Unknown desk." };
  }
  const author = await resolveEditorialAuthor(targetId);
  if (!author) return { error: "That author can't be followed." };
  return { ok: true, author };
}

// ── Writes ─────────────────────────────────────────────────────────────────

// Keeps the legacy notificationPreferences.desks array in step with desk
// follows so both read paths agree. `on` mirrors the follow state.
async function syncDeskPref(userId: ObjectId, desk: string, on: boolean): Promise<void> {
  const key = prefKeyForUser(userId);
  const prefs = await getPreferences(key);
  const desks = on
    ? [...new Set([...prefs.desks, desk])]
    : prefs.desks.filter((slug) => slug !== desk);
  await collections.notificationPreferences.updateOne(
    { _id: key },
    { $set: { ...prefs, desks, updatedAt: new Date() } },
    { upsert: true },
  );
}

export async function followTarget(
  userId: string,
  targetType: FollowTargetType,
  rawTargetId: string,
): Promise<{ ok: true; status: FollowStatus } | { error: string }> {
  await connect();
  const targetId = cleanSlug(rawTargetId);
  if (!FOLLOW_TARGET_TYPES.includes(targetType) || !targetId) {
    return { error: "Invalid follow target." };
  }
  const target = await validateTarget(targetType, targetId);
  if ("error" in target) return target;
  // A writer can never follow themselves.
  if (target.author && target.author.userId === userId) {
    return { error: "You can't follow yourself." };
  }
  const count = await collections.follows.countDocuments({ userId: new ObjectId(userId) });
  const existing = await collections.follows.findOne({
    userId: new ObjectId(userId),
    targetType,
    targetId,
  });
  if (!existing && count >= MAX_FOLLOWS) {
    return { error: `You can follow up to ${MAX_FOLLOWS} desks and authors.` };
  }
  const now = new Date();
  await collections.follows.updateOne(
    { userId: new ObjectId(userId), targetType, targetId },
    {
      $setOnInsert: {
        userId: new ObjectId(userId),
        targetType,
        targetId,
        notifications: { inApp: true, push: true },
        createdAt: now,
      },
      $set: { updatedAt: now },
    },
    { upsert: true },
  );
  if (targetType === "desk") {
    await syncDeskPref(new ObjectId(userId), targetId, true).catch(() => {});
  }
  const doc = await collections.follows.findOne({
    userId: new ObjectId(userId),
    targetType,
    targetId,
  });
  return {
    ok: true,
    status: { following: true, notifications: doc?.notifications ?? { inApp: true, push: true } },
  };
}

export async function unfollowTarget(
  userId: string,
  targetType: FollowTargetType,
  rawTargetId: string,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  const targetId = cleanSlug(rawTargetId);
  if (!FOLLOW_TARGET_TYPES.includes(targetType) || !targetId) {
    return { error: "Invalid follow target." };
  }
  await collections.follows.deleteOne({
    userId: new ObjectId(userId),
    targetType,
    targetId,
  });
  if (targetType === "desk") {
    await syncDeskPref(new ObjectId(userId), targetId, false).catch(() => {});
  }
  return { ok: true };
}

export async function setFollowNotifications(
  userId: string,
  targetType: FollowTargetType,
  rawTargetId: string,
  input: { inApp?: boolean; push?: boolean },
): Promise<{ ok: true; status: FollowStatus } | { error: string }> {
  await connect();
  const targetId = cleanSlug(rawTargetId);
  const update: Record<string, boolean> = {};
  if (typeof input.inApp === "boolean") update["notifications.inApp"] = input.inApp;
  if (typeof input.push === "boolean") update["notifications.push"] = input.push;
  if (!Object.keys(update).length) return { error: "Nothing to update." };
  // Legacy desk follows live only in preferences — materialize the follows
  // doc so the toggles have somewhere to persist.
  const existing = await collections.follows.findOne({
    userId: new ObjectId(userId),
    targetType,
    targetId,
  });
  if (!existing && targetType === "desk") {
    const prefs = await getPreferences(prefKeyForUser(new ObjectId(userId)));
    if (prefs.desks.includes(targetId)) await followTarget(userId, "desk", targetId);
  }
  const doc = await collections.follows.findOneAndUpdate(
    { userId: new ObjectId(userId), targetType, targetId },
    { $set: { ...update, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!doc) return { error: "You don't follow that yet." };
  return { ok: true, status: { following: true, notifications: doc.notifications } };
}

// ── Reads ──────────────────────────────────────────────────────────────────

export async function getFollowStatuses(
  userId: string | undefined,
  targets: { targetType: FollowTargetType; targetId: string }[],
): Promise<Map<string, FollowStatus>> {
  const map = new Map<string, FollowStatus>();
  if (!userId || !ObjectId.isValid(userId) || !targets.length) return map;
  await connect();
  const oid = new ObjectId(userId);
  const deskTargets = new Set(
    targets.filter((target) => target.targetType === "desk").map((target) => cleanSlug(target.targetId)),
  );
  const [docs, preferences] = await Promise.all([
    collections.follows
      .find({
        userId: oid,
        $or: targets.map((t) => ({ targetType: t.targetType, targetId: cleanSlug(t.targetId) })),
      })
      .toArray() as unknown as Promise<FollowDoc[]>,
    deskTargets.size ? getPreferences(prefKeyForUser(oid)) : Promise.resolve(null),
  ]);
  for (const doc of docs) {
    map.set(`${doc.targetType}:${doc.targetId}`, {
      following: true,
      notifications: doc.notifications,
    });
  }
  for (const desk of preferences?.desks ?? []) {
    const targetId = cleanSlug(desk);
    const key = `desk:${targetId}`;
    if (deskTargets.has(targetId) && !map.has(key)) {
      map.set(key, { following: true, notifications: { inApp: true, push: true } });
    }
  }
  return map;
}

// Public follower counts for a batch of author slugs — one grouped query,
// never one count per card.
export async function authorFollowerCounts(slugs: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const wanted = slugs.map(cleanSlug).filter(Boolean);
  if (!wanted.length) return map;
  await connect();
  const rows = await collections.follows
    .aggregate<{ _id: string; n: number }>([
      { $match: { targetType: "author", targetId: { $in: wanted } } },
      { $group: { _id: "$targetId", n: { $sum: 1 } } },
    ])
    .toArray();
  for (const row of rows) map.set(row._id, row.n);
  return map;
}

export async function followerCount(authorSlugValue: string): Promise<number> {
  return (await authorFollowerCounts([authorSlugValue])).get(cleanSlug(authorSlugValue)) ?? 0;
}

// Everything a reader follows, merged across the new collection and the
// legacy preferences.desks list (which predates the follows collection).
export async function myFollows(userId: string): Promise<{
  desks: string[];
  authors: { slug: string; role: Role; name: string; userId: string }[];
}> {
  await connect();
  const oid = new ObjectId(userId);
  const [docs, prefs] = await Promise.all([
    collections.follows.find({ userId: oid }).toArray() as unknown as Promise<FollowDoc[]>,
    getPreferences(prefKeyForUser(oid)),
  ]);
  const deskSet = new Set<string>(prefs.desks);
  const authorSlugs = new Set<string>();
  for (const doc of docs) {
    if (doc.targetType === "desk") deskSet.add(doc.targetId);
    else authorSlugs.add(doc.targetId);
  }
  const resolved = await resolveEditorialAuthors([...authorSlugs]);
  const authors = [...authorSlugs]
    .map((slug) => resolved.get(slug))
    .filter((a): a is EditorialAuthor => Boolean(a))
    .map((a) => ({ slug: a.slug, role: a.role as Role, name: a.name, userId: a.userId }));
  return { desks: [...deskSet], authors };
}

export type FollowListTab = "desks" | "journalists" | "editors";
export type FollowListSort = "recent" | "oldest" | "name-asc" | "name-desc";

export type FollowListItem = {
  targetType: FollowTargetType;
  targetId: string;
  name: string;
  href: string;
  image?: string;
  avatarSeed?: string;
  avatarStyle?: EditorialAuthor["avatarStyle"];
  detail?: string; // designation or desk blurb
  role?: "journalist" | "editor";
  notifications: { inApp: boolean; push: boolean };
  since: string;
};

export type FollowListCounts = { desks: number; journalists: number; editors: number };

export async function listFollows(
  userId: string,
  params: { tab?: FollowListTab; q?: string; sort?: FollowListSort; page?: number; per?: number },
): Promise<{
  items: FollowListItem[];
  total: number;
  page: number;
  pages: number;
  counts: FollowListCounts;
}> {
  await connect();
  await io();
  const tab: FollowListTab =
    params.tab === "journalists" || params.tab === "editors" ? params.tab : "desks";
  const sort: FollowListSort =
    params.sort === "oldest" || params.sort === "name-asc" || params.sort === "name-desc"
      ? params.sort
      : "recent";
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const per = Math.min(Math.max(Math.floor(params.per ?? 12), 1), 50);
  const oid = new ObjectId(userId);
  const query = String(params.q ?? "").trim().slice(0, 60);
  const qRx = query ? new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;

  const docs = (await collections.follows.find({ userId: oid }).toArray()) as unknown as FollowDoc[];
  const docByTarget = new Map(docs.map((d) => [`${d.targetType}:${d.targetId}`, d]));

  // Desk follows merge the follows docs with the legacy preferences list;
  // author follows resolve through the editorial directory. Both run on
  // every call so the summary counts stay accurate for the inactive tabs.
  const [prefs, resolved] = await Promise.all([
    getPreferences(prefKeyForUser(oid)),
    resolveEditorialAuthors(docs.filter((d) => d.targetType === "author").map((d) => d.targetId)),
  ]);
  const deskSlugs = [
    ...new Set([...prefs.desks, ...docs.filter((d) => d.targetType === "desk").map((d) => d.targetId)]),
  ];
  const sections = await collections.sections
    .find({ parent: null, slug: { $in: deskSlugs } }, { projection: { slug: 1, name: 1, blurb: 1 } })
    .toArray();
  const deskItems: FollowListItem[] = sections.map((section) => {
    const doc = docByTarget.get(`desk:${section.slug}`);
    return {
      targetType: "desk" as const,
      targetId: String(section.slug),
      name: String(section.name),
      href: `/${section.slug}`,
      ...(section.blurb ? { detail: String(section.blurb).slice(0, 140) } : {}),
      notifications: doc?.notifications ?? { inApp: true, push: true },
      since: (doc?.createdAt ?? new Date()).toISOString(),
    };
  });
  const authorItems: FollowListItem[] = [...resolved.values()].map((author) => {
    const doc = docByTarget.get(`author:${author.slug}`)!;
    return {
      targetType: "author" as const,
      targetId: author.slug,
      name: author.name,
      href: `/author/${author.slug}`,
      ...(author.photo ? { image: author.photo } : {}),
      avatarSeed: author.avatarSeed,
      avatarStyle: author.avatarStyle,
      detail: author.designation ?? "Contributor",
      role: (author.role === "journalist" ? "journalist" : "editor") as "journalist" | "editor",
      notifications: doc.notifications,
      since: doc.createdAt.toISOString(),
    };
  });
  const counts: FollowListCounts = {
    desks: deskItems.length,
    journalists: authorItems.filter((item) => item.role === "journalist").length,
    editors: authorItems.filter((item) => item.role !== "journalist").length,
  };

  let items =
    tab === "desks"
      ? deskItems
      : authorItems.filter((item) =>
          tab === "journalists" ? item.role === "journalist" : item.role !== "journalist",
        );

  if (qRx) items = items.filter((item) => qRx.test(item.name));
  const byName = (a: FollowListItem, b: FollowListItem) => a.name.localeCompare(b.name);
  const bySince = (a: FollowListItem, b: FollowListItem) =>
    Date.parse(a.since) - Date.parse(b.since);
  items.sort(
    sort === "oldest"
      ? bySince
      : sort === "name-asc"
        ? byName
        : sort === "name-desc"
          ? (a, b) => byName(b, a)
          : (a, b) => bySince(b, a),
  );
  const total = items.length;
  return {
    items: items.slice((page - 1) * per, page * per),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / per)),
    counts,
  };
}

export async function followCounts(userId: string): Promise<{ desks: number; authors: number }> {
  const mine = await myFollows(userId);
  return { desks: mine.desks.length, authors: mine.authors.length };
}

// ── Personalized feed ──────────────────────────────────────────────────────

export type FeedFilter = "all" | "desks" | "authors" | "latest" | "journalists" | "editors";
export const FEED_FILTERS: FeedFilter[] = ["all", "desks", "authors", "latest", "journalists", "editors"];

// A feed row is the shared article shape plus the personalisation note —
// which followed desk or byline put the story in this reader's feed.
export type FeedArticle = Article & { feedReason?: string };

export type FeedSort = "newest" | "oldest";

// The followed entities behind each feed tab — drives the secondary filter
// strip (desks the reader follows under Desks, and so on). Names resolve live.
export type FollowedSources = Awaited<ReturnType<typeof myFollows>>;

export async function feedSources(
  userId: string,
  followed?: FollowedSources,
): Promise<{
  desks: { slug: string; name: string }[];
  journalists: { slug: string; name: string }[];
  editors: { slug: string; name: string }[];
}> {
  const mine = followed ?? await myFollows(userId);
  const sections = mine.desks.length
    ? await collections.sections
        .find({ slug: { $in: mine.desks } }, { projection: { slug: 1, name: 1 } })
        .toArray()
    : [];
  const deskName = new Map(sections.map((s) => [String(s.slug), String(s.name)]));
  const byName = <T extends { name: string }>(list: T[]) =>
    [...list].sort((a, b) => a.name.localeCompare(b.name));
  return {
    desks: byName(mine.desks.map((slug) => ({ slug, name: deskName.get(slug) ?? slug }))),
    journalists: byName(
      mine.authors.filter((a) => a.role === "journalist").map((a) => ({ slug: a.slug, name: a.name })),
    ),
    editors: byName(
      mine.authors.filter((a) => a.role !== "journalist").map((a) => ({ slug: a.slug, name: a.name })),
    ),
  };
}

// Why a story landed in this reader's feed. Desk follows name the desk ("You
// follow India"); byline follows report the followed role. Each article gets
// at most one reason — the desk wins when both apply so the note names the
// concrete source.
function feedReason(
  doc: Document | undefined,
  article: Article,
  mine: Awaited<ReturnType<typeof myFollows>>,
): string {
  if (mine.desks.includes(article.section)) return `You follow ${article.sectionName}`;
  const byIds = (ids: Set<string>) =>
    doc &&
    [doc.authorId, ...(Array.isArray(doc.authorIds) ? doc.authorIds : [])]
      .filter(Boolean)
      .some((id) => ids.has(String(id)));
  const byNames = (names: Set<string>) =>
    doc &&
    [doc.author, ...(Array.isArray(doc.authors) ? doc.authors : [])]
      .filter(Boolean)
      .some((name) => names.has(String(name)));
  const journalists = mine.authors.filter((a) => a.role === "journalist");
  const editors = mine.authors.filter((a) => a.role !== "journalist");
  if (byIds(new Set(journalists.map((a) => a.userId))) || byNames(new Set(journalists.map((a) => a.name)))) {
    return "You follow this journalist";
  }
  if (byIds(new Set(editors.map((a) => a.userId))) || byNames(new Set(editors.map((a) => a.name)))) {
    return "You follow this editor";
  }
  return "From a desk you follow";
}

export async function followingFeed(
  userId: string,
  params: { filter?: string; target?: string; sort?: string; page?: number; pageSize?: number } = {},
): Promise<{ articles: FeedArticle[]; total: number; page: number; pages: number; empty: boolean }> {
  const mine = await myFollows(userId);
  return followingFeedForSources(userId, mine, params);
}

export async function followingFeedForSources(
  userId: string,
  mine: FollowedSources,
  params: { filter?: string; target?: string; sort?: string; page?: number; pageSize?: number } = {},
): Promise<{ articles: FeedArticle[]; total: number; page: number; pages: number; empty: boolean }> {
  if (!mine.desks.length && !mine.authors.length) {
    return { articles: [], total: 0, page: 1, pages: 1, empty: true };
  }
  const filter = (FEED_FILTERS as string[]).includes(params.filter ?? "")
    ? (params.filter as FeedFilter)
    : "all";
  const target = cleanSlug(params.target);
  const or: Record<string, unknown>[] = [];
  if (filter === "all" || filter === "latest" || filter === "desks") {
    // A `target` narrows to one followed desk; an unknown slug matches nothing.
    const desks = filter === "all" ? mine.desks : target ? (mine.desks.includes(target) ? [target] : []) : mine.desks;
    if (desks.length) or.push({ section: { $in: desks } });
  }
  if (filter !== "desks") {
    const authors = (
      filter === "journalists"
        ? mine.authors.filter((a) => a.role === "journalist")
        : filter === "editors"
          ? mine.authors.filter((a) => a.role !== "journalist")
          : mine.authors
    ).filter((a) => !target || a.slug === target);
    const ids = authors.map((a) => a.userId);
    const names = authors.map((a) => a.name);
    if (ids.length) or.push({ authorId: { $in: ids } }, { authorIds: { $in: ids } });
    if (names.length) or.push({ author: { $in: names } }, { authors: { $in: names } });
  }
  // No applicable sources (e.g. the Editors tab with no editors followed, or an
  // unknown target) — not the same as following nothing at all.
  if (!or.length) return { articles: [], total: 0, page: 1, pages: 1, empty: false };
  const result = await fetchArticlesFiltered(
    { $or: or },
    {
      page: params.page,
      pageSize: params.pageSize ?? 12,
      sort: filter !== "latest" && params.sort === "oldest" ? "oldest" : "newest",
    },
  );
  if (!result.articles.length) return { ...result, empty: false };
  // The reason note needs the raw byline fields (co-author names and ids),
  // which the shared list projection keeps but present() doesn't surface.
  const raw = await collections.articles
    .find(
      { slug: { $in: result.articles.map((a) => a.slug) } },
      { projection: { slug: 1, section: 1, author: 1, authors: 1, authorId: 1, authorIds: 1 } },
    )
    .toArray();
  const rawBySlug = new Map(raw.map((doc) => [String(doc.slug), doc]));
  return {
    ...result,
    articles: result.articles.map((article) => ({
      ...article,
      feedReason: feedReason(rawBySlug.get(article.slug), article, mine),
    })),
    empty: false,
  };
}

// ── Author discovery (/author) ─────────────────────────────────────────────

export type AuthorCard = EditorialAuthor & {
  articleCount: number;
  lastPublishedAt?: string;
  desks: { slug: string; name: string }[];
  followers: number;
};

export async function authorsDirectory(params: {
  q?: string;
  desk?: string;
  role?: "journalist" | "editor";
  sort?: "recent" | "name";
  page?: number;
  per?: number;
}): Promise<{ authors: AuthorCard[]; total: number; page: number; pages: number }> {
  await connect();
  await io();
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const per = Math.min(Math.max(Math.floor(params.per ?? 12), 1), 48);

  // All editorial accounts resolve to author cards; published-article stats
  // come from one grouped pass over the articles collection. Counts join on
  // the stored author ids (primary + registered co-authors) — flagged
  // mismatches and external/desk bylines never count toward an account.
  const creditMatch = {
    publishedAt: { $lte: new Date() },
    $and: [RELEASED()],
    attributionFlagged: { $ne: true },
    authorType: { $nin: ["external", "desk"] },
  };
  const [users, stats, sections] = await Promise.all([
    collections.users.find({ role: { $in: ["admin", "editor", "journalist", "editorial"] } }).toArray(),
    collections.articles
      .aggregate<{
        _id: string;
        n: number;
        last: Date;
        sections: string[];
      }>([
        { $match: creditMatch },
        {
          $set: {
            _creditIds: {
              $cond: [
                { $isArray: "$authorIds" },
                { $concatArrays: [["$authorId"], "$authorIds"] },
                ["$authorId"],
              ],
            },
          },
        },
        { $unwind: "$_creditIds" },
        { $match: { _creditIds: { $ne: null } } },
        {
          $group: {
            _id: "$_creditIds",
            n: { $sum: 1 },
            last: { $max: "$publishedAt" },
            sections: { $addToSet: "$section" },
          },
        },
      ])
      .toArray(),
    collections.sections
      .find({ parent: null }, { projection: { slug: 1, name: 1 } })
      .toArray(),
  ]);
  // Byline-based stats for writers whose stories don't carry an authorId —
  // legacy docs only; flagged mismatches and external/desk bylines excluded.
  const byName = await collections.articles
    .aggregate<{ _id: string; n: number; last: Date; sections: string[] }>([
      { $match: creditMatch },
      {
        $group: {
          _id: "$author",
          n: { $sum: 1 },
          last: { $max: "$publishedAt" },
          sections: { $addToSet: "$section" },
        },
      },
    ])
    .toArray();
  const statsById = new Map(stats.filter((s) => s._id).map((s) => [String(s._id), s]));
  const statsByName = new Map(byName.map((s) => [String(s._id), s]));
  const sectionNames = new Map(sections.map((s) => [String(s.slug), String(s.name)]));

  const q = String(params.q ?? "").trim().slice(0, 60);
  const qRx = q ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;
  const deskFilter = cleanSlug(params.desk);

  let cards = users
    .map((user) => {
      const doc = user as { [key: string]: unknown; _id: ObjectId };
      const author = ((): EditorialAuthor | null => {
        const role = (doc.role === "editorial" ? "editor" : doc.role) as string;
        if (!["admin", "editor", "journalist"].includes(role)) return null;
        const block = (doc.profile ?? {}) as Record<string, unknown>;
        const slug =
          (typeof doc.username === "string" && doc.username
            ? doc.username.toLowerCase()
            : authorSlug(String(doc.name ?? ""))) || "";
        const name = typeof doc.name === "string" ? doc.name.trim() : "";
        if (!slug || !name) return null;
        const photo =
          (typeof block.photo === "string" && block.photo) ||
          (doc.avatar !== "none" && typeof doc.avatarUrl === "string" && doc.avatarUrl) ||
          (doc.avatar !== "none" && typeof doc.avatar === "string" && doc.avatar) ||
          (typeof doc.picture === "string" && doc.picture) ||
          undefined;
        const avatar = resolveAvatarDetails(
          doc.avatarSeed,
          doc.avatarStyle,
          typeof doc.email === "string" ? doc.email : String(doc._id),
        );
        const designation =
          (typeof block.designation === "string" && block.designation) ||
          (typeof block.title === "string" && block.title) ||
          undefined;
        const bio = typeof block.bio === "string" ? block.bio.slice(0, 600) : undefined;
        return {
          slug,
          name,
          userId: String(doc._id),
          role: role as EditorialAuthor["role"],
          ...(designation ? { designation } : {}),
          ...(photo ? { photo } : {}),
          ...avatar,
          ...(bio ? { bio } : {}),
        };
      })();
      if (!author) return null;
      const byId = statsById.get(String(doc._id));
      const byline = statsByName.get(author.name);
      const articleCount = (byId?.n ?? 0) + (byId ? 0 : byline?.n ?? 0);
      const last = byId?.last ?? byline?.last;
      const deskSlugs = [...new Set([...(byId?.sections ?? []), ...(byline?.sections ?? [])])];
      return {
        ...author,
        articleCount,
        ...(last ? { lastPublishedAt: new Date(last).toISOString() } : {}),
        desks: deskSlugs.slice(0, 4).map((slug) => ({ slug, name: sectionNames.get(slug) ?? slug })),
        followers: 0,
      } satisfies AuthorCard;
    })
    .filter((card): card is AuthorCard => Boolean(card));

  if (params.role === "journalist") cards = cards.filter((c) => c.role === "journalist");
  else if (params.role === "editor") cards = cards.filter((c) => c.role !== "journalist");
  if (deskFilter) cards = cards.filter((c) => c.desks.some((d) => d.slug === deskFilter));
  if (qRx) cards = cards.filter((c) => qRx.test(c.name));

  if (params.sort === "name") {
    cards.sort((a, b) => a.name.localeCompare(b.name));
  } else {
    // "Recently active" first; writers without stories sink to the end.
    cards.sort(
      (a, b) => (b.lastPublishedAt ?? "").localeCompare(a.lastPublishedAt ?? "") || a.name.localeCompare(b.name),
    );
  }

  const counts = await authorFollowerCounts(cards.map((c) => c.slug));
  for (const card of cards) card.followers = counts.get(card.slug) ?? 0;

  const total = cards.length;
  return {
    authors: cards.slice((page - 1) * per, page * per),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / per)),
  };
}

// ── Audience analytics (the writer's own dashboard) ────────────────────────

const DAY = 86_400_000;

export async function authorAudience(userId: string): Promise<{
  slug: string;
  followers: number;
  new7: number;
  new30: number;
  growth: { day: string; count: number }[];
  published: number;
  notified: number;
  clicks: number;
  ctr: number | null;
  topArticles: { slug: string; title: string; clicks: number }[];
} | null> {
  await connect();
  await io();
  const user = await collections.users.findOne(
    { _id: new ObjectId(userId) },
    { projection: { name: 1, username: 1 } },
  );
  if (!user) return null;
  const slug =
    (typeof user.username === "string" && user.username
      ? user.username.toLowerCase()
      : authorSlug(String(user.name ?? ""))) || "";
  if (!slug) return null;

  const now = Date.now();
  const since30 = new Date(now - 30 * DAY);
  const since7 = new Date(now - 7 * DAY);
  const since14 = new Date(now - 14 * DAY);

  const [followers, new7, new30, growthRows, published, notifDocs] = await Promise.all([
    collections.follows.countDocuments({ targetType: "author", targetId: slug }),
    collections.follows.countDocuments({ targetType: "author", targetId: slug, createdAt: { $gte: since7 } }),
    collections.follows.countDocuments({ targetType: "author", targetId: slug, createdAt: { $gte: since30 } }),
    collections.follows
      .aggregate<{ _id: string; n: number }>([
        { $match: { targetType: "author", targetId: slug, createdAt: { $gte: since14 } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, n: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    // Published count joins on the stored author ids only — byline text
    // would miscredit external/desk stories and migration-flagged ones.
    collections.articles.countDocuments({
      publishedAt: { $lte: new Date() },
      $and: [RELEASED()],
      attributionFlagged: { $ne: true },
      authorType: { $nin: ["external", "desk"] },
      $or: [
        { authorId: userId },
        { authorIds: userId },
        // Pre-migration docs only carried names — a registered account still
        // owns a legacy byline that exactly matches its display name.
        { author: user.name, authorType: { $exists: false } },
        { authors: user.name, authorType: { $exists: false } },
      ],
    }),
    collections.notifications
      .find({ "meta.kind": "author-follow", "meta.authorSlug": slug }, { projection: { _id: 1, articleSlug: 1, body: 1 } })
      .toArray(),
  ]);

  const growthByDay = new Map(growthRows.map((row) => [row._id, row.n]));
  const days = Array.from({ length: 14 }, (_, i) => new Date(now - (13 - i) * DAY).toISOString().slice(0, 10));

  const notifIds = notifDocs.map((doc) => doc._id as ObjectId);
  let notified = 0;
  let clicks = 0;
  const clickByArticle = new Map<string, number>();
  if (notifIds.length) {
    const [inboxCount, clickCount, pushCount, clickRows] = await Promise.all([
      collections.userNotifications.countDocuments({ notificationId: { $in: notifIds } } as never),
      collections.userNotifications.countDocuments({ notificationId: { $in: notifIds }, clickedAt: { $exists: true } } as never),
      collections.notificationDeliveryLogs.countDocuments({ notificationId: { $in: notifIds }, status: { $in: ["ACCEPTED", "DEVICE_RECEIVED"] } }),
      collections.userNotifications
        .aggregate<{ _id: string; n: number }>([
          { $match: { notificationId: { $in: notifIds }, clickedAt: { $exists: true } } as never },
          { $group: { _id: "$notificationId", n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    notified = inboxCount + pushCount;
    clicks = clickCount;
    const articleByNotif = new Map(notifDocs.map((doc) => [String(doc._id), String(doc.articleSlug ?? "")]));
    for (const row of clickRows) {
      const slugKey = articleByNotif.get(row._id);
      if (slugKey) clickByArticle.set(slugKey, (clickByArticle.get(slugKey) ?? 0) + row.n);
    }
  }
  const topSlugs = [...clickByArticle.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const topDocs = topSlugs.length
    ? await collections.articles
        .find({ slug: { $in: topSlugs.map(([s]) => s) } }, { projection: { slug: 1, title: 1 } })
        .toArray()
    : [];
  const titleBySlug = new Map(topDocs.map((doc) => [String(doc.slug), String(doc.title)]));

  return {
    slug,
    followers,
    new7,
    new30,
    growth: days.map((day) => ({ day, count: growthByDay.get(day) ?? 0 })),
    published,
    notified,
    clicks,
    ctr: notified > 0 ? Math.round((clicks / notified) * 1000) / 10 : null,
    topArticles: topSlugs.map(([s, n]) => ({ slug: s, title: titleBySlug.get(s) ?? s, clicks: n })),
  };
}

// ── Follow-notification settings (admin controls) ──────────────────────────

export type FollowNotifySettings = {
  enabled: boolean; // global switch for author+desk follow notifications
  cooldownMinutes: number; // minimum gap between author-follow notifications per author
  authorPushDailyLimit: number; // per-reader daily cap for author-follow pushes (0 = reader pref only)
  disabledAuthors: string[]; // author slugs muted site-wide
};

export async function getFollowNotifySettings(): Promise<FollowNotifySettings> {
  await connect();
  const doc = await collections.settings.findOne({ _id: "followNotify" });
  try {
    const parsed = JSON.parse(doc?.value ?? "") as Partial<FollowNotifySettings>;
    return {
      enabled: parsed.enabled !== false,
      cooldownMinutes: Math.min(Math.max(Number(parsed.cooldownMinutes) || 0, 0), 10080),
      authorPushDailyLimit: Math.min(Math.max(Number(parsed.authorPushDailyLimit) || 0, 0), 50),
      disabledAuthors: Array.isArray(parsed.disabledAuthors)
        ? parsed.disabledAuthors.map(cleanSlug).filter(Boolean).slice(0, 200)
        : [],
    };
  } catch {
    return { enabled: true, cooldownMinutes: 0, authorPushDailyLimit: 0, disabledAuthors: [] };
  }
}

export async function saveFollowNotifySettings(input: Partial<FollowNotifySettings>): Promise<FollowNotifySettings> {
  await connect();
  const current = await getFollowNotifySettings();
  const next: FollowNotifySettings = {
    enabled: typeof input.enabled === "boolean" ? input.enabled : current.enabled,
    cooldownMinutes:
      input.cooldownMinutes !== undefined
        ? Math.min(Math.max(Math.trunc(Number(input.cooldownMinutes)) || 0, 0), 10080)
        : current.cooldownMinutes,
    authorPushDailyLimit:
      input.authorPushDailyLimit !== undefined
        ? Math.min(Math.max(Math.trunc(Number(input.authorPushDailyLimit)) || 0, 0), 50)
        : current.authorPushDailyLimit,
    disabledAuthors: Array.isArray(input.disabledAuthors)
      ? [...new Set(input.disabledAuthors.map(cleanSlug).filter(Boolean))].slice(0, 200)
      : current.disabledAuthors,
  };
  await collections.settings.updateOne(
    { _id: "followNotify" },
    { $set: { value: JSON.stringify(next) } },
    { upsert: true },
  );
  return next;
}

export async function setAuthorNotifyDisabled(authorSlugValue: string, disabled: boolean): Promise<FollowNotifySettings> {
  const current = await getFollowNotifySettings();
  const slug = cleanSlug(authorSlugValue);
  const disabledAuthors = disabled
    ? [...new Set([...current.disabledAuthors, slug])]
    : current.disabledAuthors.filter((s) => s !== slug);
  return saveFollowNotifySettings({ disabledAuthors });
}

// ── Admin analytics ────────────────────────────────────────────────────────

export async function adminFollowOverview(): Promise<{
  totalAuthorFollows: number;
  uniqueFollowers: number;
  totalDeskFollows: number;
  topJournalists: { slug: string; name: string; followers: number; notificationsMuted: boolean }[];
  topEditors: { slug: string; name: string; followers: number; notificationsMuted: boolean }[];
  growth: { day: string; count: number }[];
  delivery: { attempted: number; accepted: number; failed: number; clicks: number };
  settings: FollowNotifySettings;
}> {
  await connect();
  const now = Date.now();
  const [totalAuthorFollows, uniqueRows, totalDeskFollows, growthRows, topRows] = await Promise.all([
    collections.follows.countDocuments({ targetType: "author" }),
    collections.follows.distinct("userId", { targetType: "author" }),
    collections.follows.countDocuments({ targetType: "desk" }),
    collections.follows
      .aggregate<{ _id: string; n: number }>([
        { $match: { createdAt: { $gte: new Date(now - 30 * DAY) } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, n: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    collections.follows
      .aggregate<{ _id: string; n: number }>([
        { $match: { targetType: "author" } },
        { $group: { _id: "$targetId", n: { $sum: 1 } } },
        { $sort: { n: -1 } },
        { $limit: 10 },
      ])
      .toArray(),
  ]);

  const resolved = await resolveEditorialAuthors(topRows.map((row) => row._id));
  const settings = await getFollowNotifySettings();
  const muted = new Set(settings.disabledAuthors);
  const rank = (role: "journalist" | "editor") =>
    topRows
      .map((row) => ({ row, author: resolved.get(row._id) }))
      .filter((entry) => entry.author && (role === "editor" ? entry.author.role !== "journalist" : entry.author.role === "journalist"))
      .slice(0, 5)
      .map((entry) => ({
        slug: entry.row._id,
        name: entry.author!.name,
        followers: entry.row.n,
        notificationsMuted: muted.has(entry.row._id),
      }));

  const growthByDay = new Map(growthRows.map((row) => [row._id, row.n]));
  const days = Array.from({ length: 30 }, (_, i) => new Date(now - (29 - i) * DAY).toISOString().slice(0, 10));

  // Delivery figures for follow-source notifications (both kinds).
  const [pushAgg, notifIds] = await Promise.all([
    collections.notificationDeliveryLogs
      .aggregate<{ _id: string; n: number }>([
        { $match: { dedupeKey: { $regex: /^f:/ } } },
        { $group: { _id: "$status", n: { $sum: 1 } } },
      ])
      .toArray(),
    collections.notifications
      .find({ "meta.kind": { $in: ["author-follow", "desk-follow"] } }, { projection: { _id: 1 } })
      .toArray(),
  ]);
  const inboxClicks = notifIds.length
    ? await collections.userNotifications.countDocuments({
        notificationId: { $in: notifIds.map((doc) => doc._id) },
        clickedAt: { $exists: true },
      } as never)
    : 0;
  const pushByStatus = new Map(pushAgg.map((row) => [row._id, row.n]));
  const accepted = (pushByStatus.get("ACCEPTED") ?? 0) + (pushByStatus.get("DEVICE_RECEIVED") ?? 0);
  const failed = (pushByStatus.get("FAILED") ?? 0) + (pushByStatus.get("EXPIRED") ?? 0) + (pushByStatus.get("UNKNOWN") ?? 0);

  return {
    totalAuthorFollows,
    uniqueFollowers: uniqueRows.length,
    totalDeskFollows,
    topJournalists: rank("journalist"),
    topEditors: rank("editor"),
    growth: days.map((day) => ({ day, count: growthByDay.get(day) ?? 0 })),
    delivery: {
      attempted: accepted + failed + (pushByStatus.get("QUEUED") ?? 0) + (pushByStatus.get("PROCESSING") ?? 0),
      accepted,
      failed,
      clicks: inboxClicks,
    },
    settings,
  };
}