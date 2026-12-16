import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { err, isResponse, readJson, requireUser } from "@/lib/notifications/http";

export async function PUT(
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
  if (!comment || comment.status !== "approved") return err("Comment is not available for voting.", 403);
  const body = await readJson(request) as Record<string, unknown> | null;
  const vote = body?.vote;
  if (vote !== "up" && vote !== "down") return err("Choose up or down.", 400);
  const userId = new ObjectId(user.id);
  const existing = await collections.articleCommentVotes.findOne({ commentId, userId });
  if (existing?.vote === vote) {
    await collections.articleCommentVotes.deleteOne({ _id: existing._id });
    await collections.articleComments.updateOne(
      { _id: commentId },
      { $inc: vote === "up" ? { upvoteCount: -1 } : { downvoteCount: -1 } },
    );
  } else if (existing) {
    await collections.articleCommentVotes.updateOne(
      { _id: existing._id },
      { $set: { vote, updatedAt: new Date() } },
    );
    await collections.articleComments.updateOne(
      { _id: commentId },
      {
        $inc:
          vote === "up"
            ? { upvoteCount: 1, downvoteCount: -1 }
            : { upvoteCount: -1, downvoteCount: 1 },
      },
    );
  } else {
    await collections.articleCommentVotes.insertOne({
      commentId,
      userId,
      vote,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await collections.articleComments.updateOne(
      { _id: commentId },
      { $inc: vote === "up" ? { upvoteCount: 1 } : { downvoteCount: 1 } },
    );
  }
  const updated = await collections.articleComments.findOne(
    { _id: commentId },
    { projection: { upvoteCount: 1, downvoteCount: 1 } },
  );
  return Response.json({
    vote: existing?.vote === vote ? null : vote,
    upvoteCount: updated?.upvoteCount ?? 0,
    downvoteCount: updated?.downvoteCount ?? 0,
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ commentId: string }> },
) {
  const { commentId: raw } = await context.params;
  if (!ObjectId.isValid(raw)) return err("Comment not found.", 404);
  const user = await requireUser();
  if (isResponse(user)) return user;
  await connect();
  const commentId = new ObjectId(raw);
  const existing = await collections.articleCommentVotes.findOne({
    commentId,
    userId: new ObjectId(user.id),
  });
  if (existing) {
    await collections.articleCommentVotes.deleteOne({ _id: existing._id });
    await collections.articleComments.updateOne(
      { _id: commentId },
      { $inc: existing.vote === "up" ? { upvoteCount: -1 } : { downvoteCount: -1 } },
    );
  }
  return Response.json({ vote: null });
}
