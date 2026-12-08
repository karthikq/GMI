// Premium Plus admin metrics — every number is a live MongoDB count or
// aggregate. Nothing here is sampled, estimated or fabricated; an absent
// feature simply reports zero.
import { io } from "next/cache";
import { collections, connect } from "./db";
import { TERMINAL_MANDATE_STATUSES } from "./entitlements";

export type PremiumPlusMetrics = {
  premiumPlusSubscribers: number;
  activePremiumPlusSubscriptions: number;
  premiumSubscribers: number;
  deepDiveReports: number;
  audioReady: number;
  audioPending: number;
  audioFailed: number;
  audioCharsThisMonth: number;
  audioCostUsdTotal: number;
  audioCostUsdThisMonth: number;
  archiveCollections: number;
  earlyAccessActive: number;
  releasesPending: number;
  scheduledStories: number;
  listensTotal: number;
  listensLast7d: number;
};

export async function fetchPremiumPlusMetrics(): Promise<PremiumPlusMetrics> {
  await connect();
  await io();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const terminal = [...TERMINAL_MANDATE_STATUSES];

  const [
    premiumPlusSubscribers,
    activePremiumPlusSubscriptions,
    premiumSubscribers,
    deepDiveReports,
    audioReady,
    audioPending,
    audioFailed,
    audioUsage,
    archiveCollections,
    earlyAccessActive,
    releasesPending,
    scheduledStories,
    listensTotal,
    listensLast7d,
  ] = await Promise.all([
    collections.users.countDocuments({ plan: "premium-plus" }),
    collections.users.countDocuments({
      plan: "premium-plus",
      $or: [
        { subscription: { $exists: false } },
        { "subscription.status": { $nin: terminal } },
      ],
    }),
    collections.users.countDocuments({ plan: "premium" }),
    collections.articles.countDocuments({ articleType: "deep-dive", publishedAt: { $lte: now } }),
    collections.articleAudio.countDocuments({ status: "ready" }),
    collections.articleAudio.countDocuments({ status: { $in: ["pending", "processing"] } }),
    collections.articleAudio.countDocuments({ status: "failed" }),
    collections.articleAudio
      .aggregate<{ _id: null; chars: number; cost: number; monthChars: number; monthCost: number }>([
        {
          $group: {
            _id: null,
            chars: { $sum: { $ifNull: ["$chars", 0] } },
            cost: { $sum: { $ifNull: ["$estCostUsd", 0] } },
            monthChars: {
              $sum: {
                $cond: [{ $gte: ["$generatedAt", monthStart] }, { $ifNull: ["$chars", 0] }, 0],
              },
            },
            monthCost: {
              $sum: {
                $cond: [{ $gte: ["$generatedAt", monthStart] }, { $ifNull: ["$estCostUsd", 0] }, 0],
              },
            },
          },
        },
      ])
      .toArray(),
    collections.archiveCollections.countDocuments({ active: { $ne: false } }),
    collections.articles.countDocuments({
      "earlyAccess.enabled": true,
      "earlyAccess.releaseAt": { $gt: now },
      publishedAt: { $lte: now },
    }),
    collections.articles.countDocuments({
      "earlyAccess.enabled": true,
      "earlyAccess.releaseAt": { $gt: now },
    }),
    collections.articles.countDocuments({ publishedAt: { $gt: now } }),
    collections.listens.countDocuments({}),
    collections.listens.countDocuments({ listenedAt: { $gte: weekAgo } }),
  ]);

  const usage = audioUsage[0];
  return {
    premiumPlusSubscribers,
    activePremiumPlusSubscriptions,
    premiumSubscribers,
    deepDiveReports,
    audioReady,
    audioPending,
    audioFailed,
    audioCharsThisMonth: usage?.monthChars ?? 0,
    audioCostUsdTotal: usage?.cost ?? 0,
    audioCostUsdThisMonth: usage?.monthCost ?? 0,
    archiveCollections,
    earlyAccessActive,
    releasesPending,
    scheduledStories,
    listensTotal,
    listensLast7d,
  };
}
