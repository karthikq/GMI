import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { err, isResponse, readJson, requireUser } from "@/lib/notifications/http";
import { commentSettings, effectiveModeration, plainText } from "@/lib/comments";
import { shouldRequireCommentApproval } from "@/lib/commentPolicy";

function commentId(value: string) {
  return ObjectId.isValid(value) ? new ObjectId(value) : null;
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
  return Response.json({ ok: true });
}
