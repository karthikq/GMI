import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { err, isResponse, readJson, requireUser } from "@/lib/notifications/http";
import { authorSlug } from "@/lib/text";
import { commentVisibilityFilter, createComment, plainText, resolveArticle } from "@/lib/comments";
import { canUserComment } from "@/lib/commentPolicy";
import {
  enqueueArticleCommentNotification,
} from "@/lib/notifications/articleComments";

export async function GET(
  request: Request,
  context: { params: Promise<{ commentId: string }> },
) {
  const { commentId: raw } = await context.params;
  if (!ObjectId.isValid(raw)) return err("Comment not found.", 404);
  await connect();
  const rootId = new ObjectId(raw);
  const root = await collections.articleComments.findOne({ _id: rootId });
  if (!root) return err("Comment not found.", 404);
  const viewer = await getSessionUser();
  const canSeeRoot =
    root.status === "approved" ||
    commentVisibilityFilter(viewer).some(
      (condition) => condition.status === "pending" &&
        (!condition.userId || String(condition.userId) === String(root.userId)),
    );
  if (!canSeeRoot || root.deletedAt) return err("Comment not found.", 404);
  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 5, 1), 50);
  const cursor = url.searchParams.get("cursor");
  const filter: Record<string, unknown> = {
    $and: [
      { $or: [{ rootId }, { parentId: rootId }] },
      { $or: commentVisibilityFilter(viewer) },
    ],
    deletedAt: null,
  };
  if (cursor && ObjectId.isValid(cursor)) {
    filter.createdAt = { $lt: new Date(cursor) };
  }
  const docs = await collections.articleComments.find(filter).sort({ createdAt: 1, _id: 1 }).limit(limit + 1).toArray();
  const hasMore = docs.length > limit;
  const replies = docs.slice(0, limit);
  const users = await collections.users
    .find({ _id: { $in: [...new Set(replies.map((reply) => reply.userId))] } })
    .project({ name: 1, username: 1, picture: 1, avatar: 1, role: 1 })
    .toArray();
  const byId = new Map(users.map((user) => [String(user._id), user]));
  const replyToIds = [...new Set(replies.map((reply) => reply.replyToUserId).filter(Boolean))] as ObjectId[];
  const replyUsers = replyToIds.length
    ? await collections.users.find({ _id: { $in: replyToIds } }).project({ name: 1 }).toArray()
    : [];
  const replyNames = new Map(replyUsers.map((user) => [String(user._id), user.name]));
  const payload = replies.map((reply) => {
    const user = byId.get(String(reply.userId));
    const name = String(user?.name ?? "Reader");
    const role = String(user?.role ?? "reader");
    const username = typeof user?.username === "string" ? user.username.trim() : "";
    const hasPublicProfile = ["admin", "editor", "journalist", "editorial"].includes(role.toLowerCase());
    return {
      ...reply,
      id: String(reply._id),
      articleId: String(reply.articleId),
      userId: undefined,
      replyToName: reply.replyToUserId ? replyNames.get(String(reply.replyToUserId)) ?? null : null,
      author: {
        id: String(reply.userId),
        name,
        picture: user?.picture ?? user?.avatar ?? null,
        role,
        ...(hasPublicProfile ? { profileSlug: username || authorSlug(name) } : {}),
      },
    };
  });
  const last = replies.at(-1);
  return Response.json({
    replies: payload,
    nextCursor: hasMore && last ? last.createdAt.toISOString() : null,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ commentId: string }> },
) {
  const { commentId: raw } = await context.params;
  if (!ObjectId.isValid(raw)) return err("Comment not found.", 404);
  const user = await requireUser();
  if (isResponse(user)) return user;
  await connect();
  const parentId = new ObjectId(raw);
  const parent = await collections.articleComments.findOne({ _id: parentId, deletedAt: null });
  if (!parent) return err("Comment not found.", 404);
  const article = await resolveArticle(String(parent.articleId));
  if (!article) return err("Article not found.", 404);
  if (!canUserComment(user)) {
    return err("Please subscribe to comment on this article.", 403);
  }
  const body = await readJson(request) as Record<string, unknown> | null;
  try {
    const comment = await createComment({
      article,
      user,
      content: plainText(body?.content),
      parentId,
      replyToUserId: ObjectId.isValid(String(body?.replyToUserId ?? ""))
        ? new ObjectId(String(body?.replyToUserId))
        : parent.userId,
    });
    if (comment.status === "approved") {
      try {
        await enqueueArticleCommentNotification(comment._id);
      } catch (error) {
        console.error("[notifications] Could not process article reply notification:", error);
      }
    }
    return Response.json({ comment: { ...comment, id: String(comment._id) }, pendingApproval: comment.status === "pending" }, { status: 201 });
  } catch (error) {
    const status = error instanceof Error && "status" in error
      ? Number((error as Error & { status: number }).status)
      : 400;
    return err(error instanceof Error ? error.message : "Could not post reply.", status);
  }
}
