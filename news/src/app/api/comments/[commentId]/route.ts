import { ObjectId } from "mongodb";
import { authorSlug } from "@/lib/text";
import { collections, connect } from "@/lib/db";
import { err, isResponse, readJson, requireUser } from "@/lib/notifications/http";
import {
  articleCommentAccess,
  commentSettings,
  effectiveModeration,
  plainText,
} from "@/lib/comments";
import { shouldRequireCommentApproval } from "@/lib/commentPolicy";
import {
  reconcileArticleCommentNotification,
  refreshArticleCommentNotification,
} from "@/lib/notifications/articleComments";

function commentId(value: string) {
  return ObjectId.isValid(value) ? new ObjectId(value) : null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ commentId: string }> },
) {
  const { commentId: raw } = await context.params;
  const id = commentId(raw);
  if (!id) return err("This comment is no longer available.", 404);
  await connect();
  const comment = await collections.articleComments.findOne({
    _id: id,
    status: "approved",
    deletedAt: null,
  });
  if (!comment) return err("This comment is no longer available.", 404);
  const articleKey = new URL(request.url).searchParams.get("articleId");
  if (!articleKey) return err("This comment is no longer available.", 404);
  const article = await collections.articles.findOne(
    ObjectId.isValid(articleKey)
      ? { $or: [{ _id: new ObjectId(articleKey) }, { slug: articleKey }] }
      : { slug: articleKey },
    { projection: { slug: 1 } },
  );
  if (
    !article ||
    String(article._id) !== String(comment.articleId) ||
    !(await articleCommentAccess(article)) ||
    article.commentsEnabled === false ||
    (await commentSettings()).enabled === false
  ) {
    return err("This comment is no longer available.", 404);
  }
  const [user] = await collections.users
    .find({ _id: comment.userId })
    .project({ name: 1, username: 1, picture: 1, avatar: 1, role: 1 })
    .limit(1)
    .toArray();
  const name = String(user?.name ?? "Reader");
  const role = String(user?.role ?? "reader");
  const username = typeof user?.username === "string" ? user.username.trim() : "";
  const hasPublicProfile = ["admin", "editor", "journalist", "editorial"].includes(role.toLowerCase());
  return Response.json({
    comment: {
      id: String(comment._id),
      articleId: String(comment.articleId),
      parentId: comment.parentId ? String(comment.parentId) : null,
      rootId: comment.rootId ? String(comment.rootId) : null,
      content: comment.content,
      createdAt: comment.createdAt,
      upvoteCount: comment.upvoteCount,
      downvoteCount: comment.downvoteCount,
      replyCount: comment.replyCount,
      author: {
        id: String(comment.userId),
        name,
        picture: user?.picture ?? user?.avatar ?? null,
        role,
        ...(hasPublicProfile ? { profileSlug: username || authorSlug(name) } : {}),
      },
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ commentId: string }> },
) {
  const { commentId: raw } = await context.params;
  const id = commentId(raw);
  if (!id) return err("Comment not found.", 404);
  const user = await requireUser();
  if (isResponse(user)) return user;
  await connect();
  const comment = await collections.articleComments.findOne({ _id: id, deletedAt: null });
  if (!comment) return err("Comment not found.", 404);
  if (String(comment.userId) !== user.id && user.role !== "admin" && user.role !== "editor") {
    return err("You can only edit your own comment.", 403);
  }
  const body = await readJson(request) as Record<string, unknown> | null;
  const content = plainText(body?.content, 2000);
  if (!content) return err("Write a comment before submitting.", 400);
  const article = await collections.articles.findOne({ _id: comment.articleId });
  const settings = await commentSettings();
  const status = shouldRequireCommentApproval(
    user,
    effectiveModeration(article ?? {}, settings),
  )
    ? "pending"
    : "approved";
  await collections.articleComments.updateOne(
    { _id: id },
    { $set: { content, status, isEdited: true, editedAt: new Date(), updatedAt: new Date() } },
  );
  if (comment.status === "approved" && status !== "approved") {
    await collections.articles.updateOne({ _id: comment.articleId }, { $inc: { commentCount: -1 } });
  } else if (comment.status !== "approved" && status === "approved") {
    await collections.articles.updateOne({ _id: comment.articleId }, { $inc: { commentCount: 1 } });
  }
  try {
    if (comment.status === "approved" && status !== "approved") {
      await reconcileArticleCommentNotification(id);
    } else if (status === "approved") {
      await refreshArticleCommentNotification(id);
    }
  } catch (error) {
    console.error("[notifications] Could not refresh edited comment notification:", error);
  }
  return Response.json({ ok: true, status });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ commentId: string }> },
) {
  const { commentId: raw } = await context.params;
  const id = commentId(raw);
  if (!id) return err("Comment not found.", 404);
  const user = await requireUser();
  if (isResponse(user)) return user;
  await connect();
  const comment = await collections.articleComments.findOne({ _id: id });
  if (!comment || comment.deletedAt) return err("Comment not found.", 404);
  if (String(comment.userId) !== user.id && user.role !== "admin" && user.role !== "editor") {
    return err("You can only delete your own comment.", 403);
  }
  const now = new Date();
  await collections.articleComments.updateOne(
    { _id: id },
    { $set: { status: "removed", deletedAt: now, updatedAt: now } },
  );
  if (comment.parentId) {
    await collections.articleComments.updateOne(
      { _id: comment.parentId, replyCount: { $gt: 0 } },
      { $inc: { replyCount: -1 }, $set: { updatedAt: now } },
    );
  }
  if (comment.status === "approved") {
    await collections.articles.updateOne({ _id: comment.articleId }, { $inc: { commentCount: -1 } });
  }
  try {
    await reconcileArticleCommentNotification(id);
  } catch (error) {
    console.error("[notifications] Could not reconcile deleted comment notification:", error);
  }
  return Response.json({ ok: true });
}
