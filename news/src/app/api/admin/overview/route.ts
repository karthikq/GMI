import { collections, connect } from "@/lib/db";
import { requireAdmin, isResponse } from "@/lib/notifications/http";
import { privateJson } from "@/lib/invitationHttp";

const EDITORIAL_ROLES = ["admin", "editor", "journalist", "editorial"];
const startOfDay = (date: Date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

function publishedBetween(from: Date, to: Date) {
  return {
    $and: [
      { publishedAt: { $gte: from, $lt: to } },
      {
        $or: [
          { "review.status": { $in: ["published", "scheduled"] } },
          { "review.status": { $exists: false }, status: "published" },
        ],
      },
    ],
  };
}

async function publishedBreakdown(from: Date, to: Date) {
  const base = publishedBetween(from, to);
  const [total, staff, rss, webStory] = await Promise.all([
    collections.articles.countDocuments(base),
    collections.articles.countDocuments({ $and: [base, { $or: [{ sourceType: "staff" }, { sourceType: { $exists: false } }] }] }),
    collections.articles.countDocuments({ $and: [base, { sourceType: "rss" }] }),
    collections.articles.countDocuments({ $and: [base, { sourceType: "web-story" }] }),
  ]);
  return { total, staff, rss, webStory };
}

async function paidRevenue(from: Date, to: Date) {
  const [row] = await collections.payments.aggregate<{
    amount: number;
    transactions: number;
  }>([
    { $match: { verified: true, status: { $in: ["paid", "success", "completed"] } } },
    {
      $addFields: {
        revenueAt: { $ifNull: ["$paidAt", "$createdAt"] },
        revenueAmount: { $ifNull: ["$totalAmount", "$amount"] },
      },
    },
    { $match: { revenueAt: { $gte: from, $lt: to } } },
    {
      $group: {
        _id: null,
        amount: { $sum: "$revenueAmount" },
        transactions: { $sum: 1 },
      },
    },
  ]).toArray();
  return { amount: row?.amount ?? 0, transactions: row?.transactions ?? 0 };
}

export async function GET() {
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  try {
    await connect();
    const now = new Date();
    const today = startOfDay(now);
    const yesterday = new Date(today.getTime() - 24 * 60 * 60_000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60_000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60_000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60_000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60_000);
    const pendingFilter = {
      $or: [
        { "review.status": { $in: ["pending_review", "under_review", "submitted", "pending"] } },
        { "review.status": { $exists: false }, status: "pending" },
      ],
    };
    const [pendingApprovals, activeAuthors, paidSubscribers, publishedToday, publishedYesterday, overdueApprovals, failingFeeds, authorsThisPeriod, authorsPreviousPeriod, revenue, previousRevenue, recentActivity] =
      await Promise.all([
        collections.articles.countDocuments(pendingFilter),
        collections.users.countDocuments({
          role: { $in: EDITORIAL_ROLES },
          active: { $ne: false },
        }),
        collections.users.countDocuments({
          role: { $nin: EDITORIAL_ROLES },
          plan: { $in: ["premium", "premium-plus"] },
          $and: [
            {
              $or: [
                { subscription: { $exists: false } },
                { subscription: null },
                { "subscription.currentPeriodEnd": { $gt: now } },
                { "subscription.expiresAt": { $gt: now } },
                { "subscription.graceUntil": { $gt: now } },
                {
                  $and: [
                    { "subscription.currentPeriodEnd": { $exists: false } },
                    { "subscription.expiresAt": { $exists: false } },
                    { "subscription.graceUntil": { $exists: false } },
                    { "subscription.status": { $nin: ["CANCELLED", "COMPLETED", "EXPIRED"] } },
                  ],
                },
              ],
            },
          ],
        }),
        publishedBreakdown(today, now),
        publishedBreakdown(yesterday, today),
        collections.articles.countDocuments({
          $and: [
            pendingFilter,
            {
              $or: [
                { "review.submittedAt": { $lt: new Date(now.getTime() - 24 * 60 * 60_000) } },
                { submittedAt: { $lt: new Date(now.getTime() - 24 * 60 * 60_000) } },
              ],
            },
          ],
        }),
        collections.newsSources.countDocuments({
          enabled: true,
          lastError: { $exists: true, $nin: ["", null] },
        }),
        collections.users.countDocuments({
          role: { $in: EDITORIAL_ROLES },
          active: { $ne: false },
          createdAt: { $gte: sevenDaysAgo, $lt: now },
        }),
        collections.users.countDocuments({
          role: { $in: EDITORIAL_ROLES },
          active: { $ne: false },
          createdAt: { $gte: fourteenDaysAgo, $lt: sevenDaysAgo },
        }),
        paidRevenue(thirtyDaysAgo, now),
        paidRevenue(sixtyDaysAgo, thirtyDaysAgo),
        collections.adminAuditLog
          .find(
            {},
            { projection: { actorName: 1, action: 1, targetType: 1, targetId: 1, createdAt: 1 } },
          )
          .sort({ createdAt: -1 })
          .limit(8)
          .toArray(),
      ]);

    const alerts = {
      overdueApprovals,
      failingRssFeeds: failingFeeds,
      total: overdueApprovals + failingFeeds,
    };
    return privateJson({
      generatedAt: now.toISOString(),
      kpis: {
        pendingApprovals: { count: pendingApprovals, delta: null },
        publishedToday: {
          ...publishedToday,
          delta: {
            staff: publishedToday.staff - publishedYesterday.staff,
            rss: publishedToday.rss - publishedYesterday.rss,
            webStory: publishedToday.webStory - publishedYesterday.webStory,
            total: publishedToday.total - publishedYesterday.total,
          },
          comparison: "previous-day",
        },
        activeAuthors: {
          count: activeAuthors,
          delta: authorsThisPeriod - authorsPreviousPeriod,
          comparison: "new-authors-7d-vs-previous-7d",
        },
        paidSubscribers: { count: paidSubscribers, delta: null },
        revenue30d: {
          ...revenue,
          delta: revenue.amount - previousRevenue.amount,
          comparison: "previous-30-days",
          currency: "INR",
        },
      },
      alerts,
      recentActivity: recentActivity.map((entry) => ({
        actorName: String(entry.actorName ?? "Newsroom"),
        action: String(entry.action ?? ""),
        targetType: String(entry.targetType ?? ""),
        ...(entry.targetId ? { targetId: String(entry.targetId) } : {}),
        createdAt: entry.createdAt ?? null,
      })),
    });
  } catch {
    return privateJson({ error: "Couldn't load the admin overview." }, { status: 503 });
  }
}
