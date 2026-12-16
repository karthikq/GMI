import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { err, isResponse, readJson, requireUser } from "@/lib/notifications/http";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ reportId: string }> },
) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  if (user.role !== "admin" && user.role !== "editor") return err("Moderation access required.", 403);
  const { reportId } = await context.params;
  if (!ObjectId.isValid(reportId)) return err("Report not found.", 404);
  await connect();
  const body = await readJson(request) as Record<string, unknown> | null;
  const status = body?.status;
  if (status !== "resolved" && status !== "dismissed") return err("Invalid report status.", 400);
  await collections.articleCommentReports.updateOne(
    { _id: new ObjectId(reportId) },
    { $set: { status, reviewedBy: new ObjectId(user.id), resolvedAt: new Date() } },
  );
  return Response.json({ ok: true, status });
}
