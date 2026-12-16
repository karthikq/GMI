import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { err, isResponse, requireUser } from "@/lib/notifications/http";

export async function GET(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  if (user.role !== "admin" && user.role !== "editor") return err("Moderation access required.", 403);
  await connect();
  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const article = url.searchParams.get("article");
  const q = url.searchParams.get("q");
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 100);
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (article && ObjectId.isValid(article)) filter.articleId = new ObjectId(article);
  if (q) filter.content = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const docs = await collections.articleComments.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
  return Response.json({ comments: docs.map((doc) => ({ ...doc, id: String(doc._id) })) });
}
