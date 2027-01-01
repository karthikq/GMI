import { connect, collections, db } from "./db.js";

await connect();
await collections.articles.updateMany(
  { commentsEnabled: { $exists: false } },
  { $set: { commentsEnabled: true, commentCount: 0, commentModeration: "inherit" } },
);
await collections.articleComments.updateMany(
  { status: { $exists: false } },
  { $set: { status: "approved", deletedAt: null } },
);
await collections.commentSettings.updateOne(
  { _id: "global" },
  { $setOnInsert: {
    value: { enabled: true, moderation: "post", maxLength: 2000, maxReplyDepth: 2, blockedWords: [], perMinute: 5, perHour: 30, perReportHour: 10, allowLinks: true, requireVerifiedEmail: false },
    updatedAt: new Date(),
  } },
  { upsert: true },
);
await db.command({ ping: 1 });
console.log("[mongo] comment migration complete");
process.exit(0);
