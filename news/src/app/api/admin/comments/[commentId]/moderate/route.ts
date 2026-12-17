import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { err, isResponse, readJson, requireUser } from "@/lib/notifications/http";
import { plainText } from "@/lib/comments";
import {
  enqueueArticleCommentNotification,
  reconcileArticleCommentNotification,
} from "@/lib/notifications/articleComments";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ commentId: string }> },
) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  if (user.role !== "admin" && user.role !== "editor") return err("Moderation access required.", 403);
  const { commentId } = await context.params;
  if (!ObjectId.isValid(commentId)) return err("Comment not found.", 404);
  await connect();
  const body = await readJson(request) as Record<string, unknown> | null;
  const status = body?.status;
  if (!["pending", "approved", "rejected", "removed"].includes(String(status))) {
    return err("Invalid moderation status.", 400);
  }
  const id = new ObjectId(commentId);
  const comment = await collections.articleComments.findOne({ _id: id });
  if (!comment) return err("Comment not found.", 404);
  const now = new Date();
  await collections.articleComments.updateOne(
    { _id: id },
    {
      $set: {
        status,
        moderatedBy: new ObjectId(user.id),
        moderationReason: status === "approved" ? null : plainText(body?.reason, 500),
        moderatedAt: now,
        deletedAt: status === "removed" ? now : null,
        updatedAt: now,
      },
    },
  );
  const approvedDelta = status === "approved" && comment.status !== "approved" ? 1
    : status !== "approved" && comment.status === "approved" ? -1 : 0;
  if (approvedDelta) {
    await collections.articles.updateOne(
      { _id: comment.articleId },
      { $inc: { commentCount: approvedDelta } },
    );
  }
  await collections.auditLog.insertOne({
    userId: user.id,
    userEmail: user.email,
    action: "comment_moderate",
    target: String(id),
    detail: String(status),
    at: now,
  });
  if (status === "approved" && comment.status !== "approved") {
    try {
      await enqueueArticleCommentNotification(id);
    } catch (error) {
      console.error("[notifications] Could not queue approved comment notification:", error);
    }
  } else if (status !== "approved" && comment.status === "approved") {
    try {
      await reconcileArticleCommentNotification(id);
    } catch (error) {
      console.error("[notifications] Could not reconcile moderated comment notification:", error);
    }
  }
  return Response.json({ ok: true, status });
}
