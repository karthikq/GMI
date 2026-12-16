import { collections, connect } from "@/lib/db";
import { err, isResponse, requireUser } from "@/lib/notifications/http";

export async function GET(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  if (user.role !== "admin" && user.role !== "editor") return err("Moderation access required.", 403);
  await connect();
  const status = new URL(request.url).searchParams.get("status") ?? "pending";
  const docs = await collections.articleCommentReports.find({ status }).sort({ createdAt: -1 }).limit(100).toArray();
  return Response.json({ reports: docs.map((doc) => ({ ...doc, id: String(doc._id) })) });
}
