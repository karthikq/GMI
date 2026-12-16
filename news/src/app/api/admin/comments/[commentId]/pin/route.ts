import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { err, isResponse, readJson, requireUser } from "@/lib/notifications/http";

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
  const isPinned = body?.isPinned === true;
  await collections.articleComments.updateOne(
    { _id: new ObjectId(commentId) },
    { $set: { isPinned, updatedAt: new Date() } },
  );
  return Response.json({ ok: true, isPinned });
}
