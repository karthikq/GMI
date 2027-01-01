import { ObjectId } from "mongodb";

const text = (value, max = 2000) =>
  typeof value === "string"
    ? value.replace(/<[^>]*>/g, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max)
    : "";

async function enqueueCommentNotificationJob(collections, commentId, kind) {
  const now = new Date();
  const id = String(commentId);
  const idempotencyKey = `${kind}:${id}`;
  const payload = { commentId };
  await collections.notificationJobs.updateOne(
    { idempotencyKey, status: { $in: ["DONE", "FAILED", "CANCELLED"] } },
    {
      $set: { kind, runAt: now, status: "QUEUED", payload, attempts: 0, updatedAt: now },
      $unset: { nextRetryAt: "", error: "", finishedAt: "", leaseOwner: "", leaseExpiresAt: "" },
    },
  );
  await collections.notificationJobs.updateOne(
    { idempotencyKey },
    {
      $setOnInsert: {
        kind,
        idempotencyKey,
        runAt: now,
        status: "QUEUED",
        payload,
        attempts: 0,
        createdAt: now,
      },
      $set: { updatedAt: now },
    },
    { upsert: true },
  );
}

export function registerCommentRoutes(app, { collections, db }) {
  const authorized = (req, res, next) => {
    const secret = process.env.EDITORIAL_API_TOKEN;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
      return res.status(403).json({ error: "Comment moderation requires editorial API credentials." });
    }
    next();
  };

  app.get("/api/articles/:articleId/comments", async (req, res) => {
    const articleId = req.params.articleId;
    const article = ObjectId.isValid(articleId)
      ? await collections.articles.findOne({ $or: [{ _id: new ObjectId(articleId) }, { slug: articleId }] })
      : await collections.articles.findOne({ slug: articleId });
    if (!article || (article.publishedAt && article.publishedAt > new Date())) {
      return res.status(404).json({ error: "Article not found or not accessible." });
    }
    if (article.commentsEnabled === false) return res.json({ comments: [], commentsEnabled: false, nextCursor: null });
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
    const filter = { articleId: article._id, parentId: null, status: "approved", deletedAt: null };
    const comments = await collections.articleComments.find(filter).sort({ isPinned: -1, createdAt: -1, _id: -1 }).limit(limit).toArray();
    res.json({
      comments: comments.map((comment) => ({ ...comment, id: String(comment._id), articleId: String(comment.articleId), userId: undefined })),
      commentsEnabled: true,
      nextCursor: null,
    });
  });

  app.get("/api/comments/:commentId/replies", async (req, res) => {
    if (!ObjectId.isValid(req.params.commentId)) return res.status(404).json({ error: "Comment not found." });
    const rootId = new ObjectId(req.params.commentId);
    const replies = await collections.articleComments
      .find({ $or: [{ rootId }, { parentId: rootId }], status: "approved", deletedAt: null })
      .sort({ createdAt: 1, _id: 1 })
      .limit(Math.min(Math.max(Number(req.query.limit) || 5, 1), 50))
      .toArray();
    res.json({ replies: replies.map((reply) => ({ ...reply, id: String(reply._id), articleId: String(reply.articleId), userId: undefined })) });
  });

  app.patch("/api/admin/comments/:commentId/moderate", authorized, async (req, res) => {
    if (!ObjectId.isValid(req.params.commentId)) return res.status(404).json({ error: "Comment not found." });
    const status = req.body?.status;
    if (!["approved", "rejected", "removed"].includes(status)) {
      return res.status(400).json({ error: "Invalid moderation status." });
    }
    const id = new ObjectId(req.params.commentId);
    const comment = await collections.articleComments.findOne({ _id: id });
    if (!comment) return res.status(404).json({ error: "Comment not found." });
    const now = new Date();
    await collections.articleComments.updateOne(
      { _id: id },
      { $set: { status, moderationReason: status === "approved" ? null : text(req.body.reason, 500), moderatedAt: now, deletedAt: status === "removed" ? now : null, updatedAt: now } },
    );
    const delta = status === "approved" && comment.status !== "approved" ? 1 : status !== "approved" && comment.status === "approved" ? -1 : 0;
    if (delta) await collections.articles.updateOne({ _id: comment.articleId }, { $inc: { commentCount: delta } });
    if (status === "approved" && comment.status !== "approved") {
      try {
        await enqueueCommentNotificationJob(collections, id, "article-comment");
      } catch (error) {
        console.error("[notifications] Could not queue approved comment notification:", error);
      }
    } else if (status !== "approved" && comment.status === "approved") {
      try {
        await enqueueCommentNotificationJob(collections, id, "article-comment-reconcile");
      } catch (error) {
        console.error("[notifications] Could not queue comment notification reconciliation:", error);
      }
    }
    res.json({ ok: true, status });
  });

  app.get("/api/admin/comments/settings", authorized, async (_req, res) => {
    const settings = await collections.commentSettings.findOne({ _id: "global" });
    res.json({
      enabled: true,
      maxLength: 2000,
      maxReplyDepth: 2,
      blockedWords: [],
      allowLinks: true,
      requireVerifiedEmail: false,
      ...(settings?.value ?? {}),
      moderation: "post",
    });
  });

  app.patch("/api/admin/comments/settings", authorized, async (req, res) => {
    const value = {
      enabled: req.body?.enabled !== false,
      moderation: "post",
      maxLength: Math.min(Math.max(Number(req.body?.maxLength) || 2000, 1), 2000),
      maxReplyDepth: Math.min(Math.max(Number(req.body?.maxReplyDepth) || 2, 1), 2),
      blockedWords: Array.isArray(req.body?.blockedWords) ? req.body.blockedWords.filter((v) => typeof v === "string").slice(0, 500) : [],
      allowLinks: req.body?.allowLinks !== false,
      requireVerifiedEmail: req.body?.requireVerifiedEmail === true,
    };
    await collections.commentSettings.updateOne({ _id: "global" }, { $set: { value, updatedAt: new Date() } }, { upsert: true });
    res.json(value);
  });
}
