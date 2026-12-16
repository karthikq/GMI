import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { err, isResponse, readJson, requireUser } from "@/lib/notifications/http";
import { plainText } from "@/lib/comments";

export async function POST(
  request: Request,
  context: { params: Promise<{ commentId: string }> },
) {
  const { commentId: raw } = await context.params;
  if (!ObjectId.isValid(raw)) return err("Comment not found.", 404);
  const user = await requireUser();
  if (isResponse(user)) return user;
  await connect();
  const commentId = new ObjectId(raw);
  const comment = await collections.articleComments.findOne({ _id: commentId, deletedAt: null });
  if (!comment || comment.status !== "approved") return err("Comment is not available for reporting.", 403);
  const body = await readJson(request) as Record<string, unknown> | null;
  const reason = plainText(body?.reason, 80);
  if (!reason) return err("Choose a reason.", 400);
  const reportedBy = new ObjectId(user.id);
  const existing = await collections.articleCommentReports.findOne({ commentId, reportedBy });
  if (existing) return err("You have already reported this comment.", 409);
  const hourly = await collections.articleCommentReports.countDocuments({
    reportedBy,
    createdAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) },
  });
  if (hourly >= 10) return err("Reporting limit reached.", 429);
  const now = new Date();
  await collections.articleCommentReports.insertOne({
    commentId,
    articleId: comment.articleId,
    reportedBy,
    reason,
    description: plainText(body?.description, 500),
    status: "pending",
    reviewedBy: null,
    createdAt: now,
    resolvedAt: null,
  });
  await collections.articleComments.updateOne({ _id: commentId }, { $inc: { reportCount: 1 } });
  return Response.json({ ok: true }, { status: 201 });
}
