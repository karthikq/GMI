import { ObjectId } from "mongodb";
import { io } from "next/cache";
import { collections, connect } from "./db";
import { resolveArticleImage } from "./queries";
import { EDITORIAL_ROLES } from "./roles";
import { storyOwnerFilter } from "./attribution";
import { authorSlug } from "./text";

// Days are bucketed in the newsroom's timezone so "today" matches the desk's clock.
const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dayOf = (date: Date) => dayFormat.format(date);

function validDate(value: unknown): Date | null {
  const date =
    value instanceof Date
      ? value
      : typeof value === "string" || typeof value === "number"
        ? new Date(value)
        : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

export type StoryRow = {
  slug: string;
  title: string;
  sectionName: string;
  publishedAt: string;
  updatedAt?: string;
  scheduled: boolean;
  readers: number;
  views: number;
  image: string;
  authorId?: string;
  author: string;
};

// Stories and their reader counts. `authorId` limits the set to one account's
// filed stories — createdBy is authoritative, with authorId the legacy
// fallback on pre-migration documents.
async function loadStories(authorId?: string) {
  await connect();
  await io();
  const [articles, sections] = await Promise.all([
    collections.articles
      .find(authorId ? storyOwnerFilter(authorId) : {}, {
        projection: {
          _id: 0,
          slug: 1,
          title: 1,
          section: 1,
          publishedAt: 1,
          updatedAt: 1,
          authorId: 1,
          author: 1,
          views: 1,
          image: 1,
        },
      })
      .sort({ publishedAt: -1 })
      .toArray(),
    collections.sections.find({}, { projection: { _id: 0, slug: 1, name: 1 } }).toArray(),
  ]);
  const validArticles = articles.flatMap((article) => {
    const publishedAt = validDate(article.publishedAt);
    if (!publishedAt) {
      console.error("[analytics] Story has an invalid publication date.", {
        slug: article.slug,
      });
      return [];
    }
    return [{ article, publishedAt }];
  });
  const slugs = validArticles.map(({ article }) => article.slug as string);
  const reads = slugs.length
    ? await collections.reads
        .find({ slug: { $in: slugs } }, { projection: { _id: 0, slug: 1, firstReadAt: 1 } })
        .toArray()
    : [];

  const names = new Map(sections.map((s) => [s.slug as string, s.name as string]));
  const readers = new Map<string, number>();
  for (const read of reads) readers.set(read.slug as string, (readers.get(read.slug as string) ?? 0) + 1);

  const now = Date.now();
  const rows: StoryRow[] = validArticles.map(({ article: a, publishedAt }) => {
    return {
      slug: a.slug as string,
      title: a.title as string,
      sectionName: names.get(a.section as string) ?? (a.section as string),
      publishedAt: publishedAt.toISOString(),
      ...(a.updatedAt instanceof Date ? { updatedAt: a.updatedAt.toISOString() } : {}),
      scheduled: publishedAt.getTime() > now,
      readers: readers.get(a.slug as string) ?? 0,
      views: typeof a.views === "number" ? a.views : 0,
      image: resolveArticleImage(a.image, a.slug as string),
      authorId: typeof a.authorId === "string" ? a.authorId : undefined,
      author: (a.author as string | undefined) ?? "Newsroom",
    };
  });
  return { rows, reads };
}

function summarize(rows: StoryRow[], reads: unknown[]) {
  const published = rows.filter((row) => !row.scheduled);

  const days = Array.from({ length: 14 }, (_, i) => dayOf(new Date(Date.now() - (13 - i) * 86_400_000)));
  const newReaders = new Map(days.map((day) => [day, 0]));
  for (const read of reads) {
    const firstReadAt = (read as { firstReadAt?: unknown }).firstReadAt;
    const day = firstReadAt instanceof Date ? dayOf(firstReadAt) : null;
    if (day && newReaders.has(day)) newReaders.set(day, (newReaders.get(day) ?? 0) + 1);
  }

  const desks = new Map<string, number>();
  for (const row of rows) desks.set(row.sectionName, (desks.get(row.sectionName) ?? 0) + row.readers);

  const totalReaders = reads.length;
  const totalViews = rows.reduce((sum, row) => sum + row.views, 0);
  return {
    totals: {
      stories: rows.length,
      published: published.length,
      scheduled: rows.length - published.length,
      readers: totalReaders,
      views: totalViews,
      perStory: published.length ? Math.round((totalReaders / published.length) * 10) / 10 : 0,
    },
    daily: days.map((day) => ({ day, count: newReaders.get(day) ?? 0 })),
    desks: [...desks].map(([name, readers]) => ({ name, readers })).sort((a, b) => b.readers - a.readers),
    top: [...published].sort((a, b) => b.readers - a.readers).slice(0, 8),
  };
}

export async function fetchStoryList(authorId: string): Promise<StoryRow[]> {
  return (await loadStories(authorId)).rows;
}

export async function fetchDashboard(authorId: string) {
  const { rows, reads } = await loadStories(authorId);
  return summarize(rows, reads);
}

export type StaffPerformanceRow = {
  id: string;
  name: string;
  profileSlug?: string;
  role: string;
  stories: number;
  published: number;
  scheduled: number;
  readers: number;
  views: number;
};

export type AdminDashboard = Awaited<ReturnType<typeof summarize>> & {
  audience: {
    accounts: number;
    editorial: number;
    subscriberAddresses: number;
    subscriptions: number;
    emailsSent: number;
    emailsFailed: number;
    emailsSkipped: number;
  };
  staff: StaffPerformanceRow[];
};

export async function fetchAdminDashboard(): Promise<AdminDashboard> {
  const { rows, reads } = await loadStories();
  const authorIds = [...new Set(rows.map((row) => row.authorId).filter(Boolean))] as string[];
  const objectIds = authorIds.filter(ObjectId.isValid).map((id) => new ObjectId(id));

  const [authors, accounts, editorial, subscriberAddresses, subscriptionAgg, deliveryAgg] =
    await Promise.all([
      objectIds.length
        ? collections.users
            .find({ _id: { $in: objectIds } }, { projection: { name: 1, username: 1, role: 1 } })
            .toArray()
        : Promise.resolve([]),
      collections.users.countDocuments({}),
      collections.users.countDocuments({ role: { $in: EDITORIAL_ROLES } }),
      collections.subscribers.countDocuments({}),
      collections.subscribers
        .aggregate<{ total: number }>([
          { $project: { count: { $size: { $ifNull: ["$letters", []] } } } },
          { $group: { _id: null, total: { $sum: "$count" } } },
        ])
        .toArray(),
      collections.deliveries
        .aggregate<{ _id: string; count: number }>([
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ])
        .toArray(),
    ]);

  const authorNames = new Map(authors.map((author) => [String(author._id), author]));
  const deliveryCounts = new Map(deliveryAgg.map((row) => [row._id, row.count]));
  const staffById = new Map<string, StaffPerformanceRow>();

  for (const row of rows) {
    const id = row.authorId ?? `byline:${row.author}`;
    const account = row.authorId ? authorNames.get(row.authorId) : undefined;
    const username = typeof account?.username === "string" ? account.username.trim() : "";
    const profileSlug = account
      ? username.toLowerCase() || authorSlug(String(account.name ?? ""))
      : "";
    const item = staffById.get(id) ?? {
      id,
      name: (account?.name as string | undefined) ?? row.author,
      ...(profileSlug ? { profileSlug } : {}),
      role: (account?.role as string | undefined) ?? "Contributor",
      stories: 0,
      published: 0,
      scheduled: 0,
      readers: 0,
      views: 0,
    };
    item.stories += 1;
    if (row.scheduled) item.scheduled += 1;
    else item.published += 1;
    item.readers += row.readers;
    item.views += row.views;
    staffById.set(id, item);
  }

  return {
    ...summarize(rows, reads),
    audience: {
      accounts,
      editorial,
      subscriberAddresses,
      subscriptions: subscriptionAgg[0]?.total ?? 0,
      emailsSent: deliveryCounts.get("sent") ?? 0,
      emailsFailed: deliveryCounts.get("failed") ?? 0,
      emailsSkipped: deliveryCounts.get("skipped") ?? 0,
    },
    staff: [...staffById.values()].sort((a, b) => b.readers - a.readers || b.views - a.views).slice(0, 8),
  };
}

// ── Editorial workflow metrics (admin dashboard) ──────────────────────────
// Counts come from the review block on articles plus the immutable
// approvalEvents log — submissions and published stories stay separate.

export type EditorialMetrics = {
  submitted: number;
  pendingReview: number;
  underReview: number;
  changesRequested: number;
  approved: number;
  rejected: number;
  withdrawn: number;
  revisionRequests: number;
  avgReviewHours: number | null;
  pendingByDesk: { desk: string; count: number }[];
  reviewerLoad: { name: string; approvals: number; rejections: number; changeRequests: number }[];
  daily: { day: string; submitted: number; approved: number; rejected: number }[];
};

export async function fetchEditorialMetrics(): Promise<EditorialMetrics> {
  await connect();
  const statusAgg = collections.articles
    .aggregate<{ _id: string; count: number }>([
      { $match: { "review.status": { $exists: true } } },
      { $group: { _id: "$review.status", count: { $sum: 1 } } },
    ])
    .toArray();
  const deskAgg = collections.articles
    .aggregate<{ _id: string; count: number }>([
      {
        $match: {
          "review.status": { $in: ["pending_review", "under_review"] },
        },
      },
      { $group: { _id: { $ifNull: ["$review.desk", "$section"] }, count: { $sum: 1 } } },
    ])
    .toArray();
  const submitted = collections.approvalEvents.countDocuments({ action: "submit" });
  const changeRequests = collections.approvalEvents.countDocuments({
    action: "request_changes",
  });
  const reviewerAgg = collections.approvalEvents
    .aggregate<{
      _id: string;
      name: string;
      approvals: number;
      rejections: number;
      changeRequests: number;
    }>([
      {
        $match: {
          action: { $in: ["approve", "reject", "request_changes"] },
          actorName: { $exists: true },
        },
      },
      { $group: { _id: "$actorId", action: "$action", name: { $last: "$actorName" }, count: { $sum: 1 } } },
      { $group: {
          _id: "$_id",
          name: { $first: "$name" },
          approvals: { $sum: { $cond: [{ $eq: ["$action", "approve"] }, "$count", 0] } },
          rejections: { $sum: { $cond: [{ $eq: ["$action", "reject"] }, "$count", 0] } },
          changeRequests: { $sum: { $cond: [{ $eq: ["$action", "request_changes"] }, "$count", 0] } },
        },
      },
      { $sort: { approvals: -1 } },
      { $limit: 10 },
    ])
    .toArray();

  // Average turnaround: first "submit" → first "approve"/"reject" per revision.
  const turnaroundAgg = collections.approvalEvents
    .aggregate<{ _id: unknown; hours: number }>([
      { $match: { action: { $in: ["submit", "approve", "reject"] } } },
      { $sort: { at: 1 } },
      {
        $group: {
          _id: { article: "$articleId", rev: "$rev" },
          submitted: {
            $min: { $cond: [{ $eq: ["$action", "submit"] }, "$at", null] },
          },
          decided: {
            $min: {
              $cond: [{ $in: ["$action", ["approve", "reject"]] }, "$at", null],
            },
          },
        },
      },
      {
        $match: {
          $expr: {
            $and: [{ $ne: ["$submitted", null] }, { $ne: ["$decided", null] }],
          },
        },
      },
      {
        $project: { hours: { $divide: [{ $subtract: ["$decided", "$submitted"] }, 3_600_000] } },
      },
      { $group: { _id: null, hours: { $avg: "$hours" } } },
    ])
    .toArray();

  // Approval activity over the last 14 days.
  const since = new Date(Date.now() - 14 * 86_400_000);
  const dailyAgg = collections.approvalEvents
    .aggregate<{ _id: { day: string; action: string }; count: number }>([
      { $match: { at: { $gte: since }, action: { $in: ["submit", "approve", "reject"] } } },
      {
        $group: {
          _id: {
            day: { $dateToString: { format: "%Y-%m-%d", date: "$at", timezone: "Asia/Kolkata" } },
            action: "$action",
          },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();

  const byDay = new Map<string, { submitted: number; approved: number; rejected: number }>();
  for (let i = 13; i >= 0; i -= 1) {
    byDay.set(dayOf(new Date(Date.now() - i * 86_400_000)), { submitted: 0, approved: 0, rejected: 0 });
  }
  for (const row of await dailyAgg) {
    const entry = byDay.get(row._id.day);
    if (!entry) continue;
    if (row._id.action === "submit") entry.submitted += row.count;
    else if (row._id.action === "approve") entry.approved += row.count;
    else entry.rejected += row.count;
  }

  const statusCounts = new Map((await statusAgg).map((r) => [r._id, r.count]));
  const turnaround = await turnaroundAgg;

  return {
    submitted: await submitted,
    pendingReview: statusCounts.get("pending_review") ?? 0,
    underReview: statusCounts.get("under_review") ?? 0,
    changesRequested: statusCounts.get("changes_requested") ?? 0,
    approved: (statusCounts.get("approved") ?? 0) + (statusCounts.get("published") ?? 0),
    rejected: statusCounts.get("rejected") ?? 0,
    withdrawn: statusCounts.get("withdrawn") ?? 0,
    revisionRequests: await changeRequests,
    avgReviewHours: turnaround[0]?.hours != null ? Math.round(turnaround[0].hours * 10) / 10 : null,
    pendingByDesk: (await deskAgg).map((r) => ({ desk: r._id, count: r.count })),
    reviewerLoad: (await reviewerAgg).map((r) => ({
      name: r.name,
      approvals: r.approvals,
      rejections: r.rejections,
      changeRequests: r.changeRequests,
    })),
    daily: [...byDay.entries()].map(([day, counts]) => ({ day, ...counts })),
  };
}
