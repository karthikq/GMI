// Publishes comments left pending by the former pre-moderation policy and
// queues their normal notification jobs. Dry-run by default; never automatic.
//
// MONGODB_URI=... MONGODB_DB=meridian node scripts/auto-approve-pending-comments.mjs
// MONGODB_URI=... MONGODB_DB=meridian node scripts/auto-approve-pending-comments.mjs --apply
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const dbName = process.env.MONGODB_DB || "meridian";
const APPLY = process.argv.includes("--apply");
const client = new MongoClient(uri);

await client.connect();
const db = client.db(dbName);
const comments = db.collection("articleComments");
const articles = db.collection("articles");
const notificationJobs = db.collection("notificationJobs");
const pending = await comments
  .find({
    status: "pending",
    $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }],
  })
  .sort({ createdAt: 1, _id: 1 })
  .toArray();

let published = 0;
let jobsQueued = 0;

if (APPLY) {
  for (const comment of pending) {
    const now = new Date();
    const idempotencyKey = `article-comment:${String(comment._id)}`;
    const session = client.startSession();
    try {
      let changed = false;
      await session.withTransaction(async () => {
        const result = await comments.updateOne(
          {
            _id: comment._id,
            status: "pending",
            $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }],
          },
          {
            $set: {
              status: "approved",
              moderatedBy: null,
              moderationReason: null,
              moderatedAt: now,
              deletedAt: null,
              updatedAt: now,
            },
          },
          { session },
        );
        if (!result.modifiedCount) return;
        changed = true;

        if (comment.articleId) {
          await articles.updateOne(
            { _id: comment.articleId },
            { $inc: { commentCount: 1 } },
            { session },
          );
        }

        await notificationJobs.updateOne(
          { idempotencyKey, status: { $in: ["DONE", "FAILED", "CANCELLED"] } },
          {
            $set: {
              kind: "article-comment",
              runAt: now,
              status: "QUEUED",
              payload: { commentId: comment._id },
              attempts: 0,
              updatedAt: now,
            },
            $unset: {
              nextRetryAt: "",
              error: "",
              finishedAt: "",
              leaseOwner: "",
              leaseExpiresAt: "",
            },
          },
          { session },
        );
        await notificationJobs.updateOne(
          { idempotencyKey },
          {
            $setOnInsert: {
              kind: "article-comment",
              idempotencyKey,
              runAt: now,
              status: "QUEUED",
              payload: { commentId: comment._id },
              attempts: 0,
              createdAt: now,
            },
            $set: { updatedAt: now },
          },
          { upsert: true, session },
        );
      });
      if (changed) {
        published += 1;
        jobsQueued += 1;
      }
    } finally {
      await session.endSession();
    }
  }
}

console.log(`Found ${pending.length} pending comment(s).`);
if (APPLY) {
  console.log(`Published ${published}; notification jobs queued ${jobsQueued}.`);
} else {
  console.log("DRY RUN — no changes made. Re-run with --apply to publish and queue notifications.");
}

await client.close();
