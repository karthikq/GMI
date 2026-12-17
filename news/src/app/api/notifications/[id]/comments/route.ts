import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { err, verifiedIdentity } from "@/lib/notifications/http";
import { articleCommentAccess, commentSettings, plainText } from "@/lib/comments";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const identity = await verifiedIdentity(request);
  if (!identity?.userId) return err("Sign in to view article comments.", 401);
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) return err("Notification not found.", 404);
  await connect();

  const row = await collections.userNotifications.findOne({
    _id: new ObjectId(id),
    userId: identity.userId,
    dismissedAt: { $exists: false },
  });
  if (!row) return err("Notification not found.", 404);
  const notification = await collections.notifications.findOne({
    _id: row.notificationId,
    recipientId: identity.userId,
    type: "ARTICLE_COMMENT",
    hidden: { $ne: true },
  });
  if (!notification) return err("Notification not found.", 404);
  const article = await collections.articles.findOne({ _id: notification.articleId });
  if (!article || !(await articleCommentAccess(article))) {
    return err("Notification not found.", 404);
  }
  const settings = await commentSettings();
  if (article.commentsEnabled === false || settings.enabled === false) {
    return err("Notification not found.", 404);
  }

  const url = new URL(request.url);
  const limit = Math.min(Math.max(Math.trunc(Number(url.searchParams.get("limit")) || 5), 1), 5);
  const cursor = url.searchParams.get("cursor");
  const filter: Record<string, unknown> = {
    notificationId: notification._id,
    recipientId: identity.userId,
    type: "ARTICLE_COMMENT",
    visible: true,
  };
  if (cursor) {
    const [ms, eventId] = cursor.split(":");
    const timestamp = new Date(Number(ms));
    if (!Number.isNaN(timestamp.getTime()) && ObjectId.isValid(eventId)) {
      filter.$or = [
        { createdAt: { $lt: timestamp } },
        { createdAt: timestamp, _id: { $lt: new ObjectId(eventId) } },
      ];
    }
  }
  const events = await collections.notificationEvents
    .find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .toArray();
  const hasMore = events.length > limit;
  const page = events.slice(0, limit);
  const comments = page.length
    ? await collections.articleComments
        .find({
          _id: { $in: page.map((event) => event.commentId) },
          articleId: notification.articleId,
          status: "approved",
          deletedAt: null,
        })
        .project({ _id: 1, content: 1, createdAt: 1 })
        .toArray()
    : [];
  const byCommentId = new Map(comments.map((comment) => [String(comment._id), comment]));
  const items = page.flatMap((event) => {
    const comment = byCommentId.get(String(event.commentId));
    if (!comment) return [];
    return [{
      id: String(event.commentId),
      name: event.displayName,
      avatar: event.avatar,
      excerpt: plainText(comment.content, 160),
      createdAt: comment.createdAt.toISOString(),
      url: `/article/${encodeURIComponent(String(notification.articleSlug ?? ""))}?comment=${event.commentId}#comments`,
    }];
  });
  const last = page.at(-1);
  return Response.json({
    items,
    version: notification.version ?? 0,
    nextCursor: hasMore && last ? `${last.createdAt.getTime()}:${String(last._id)}` : null,
  });
}
