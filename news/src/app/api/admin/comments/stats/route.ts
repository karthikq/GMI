import { collections, connect } from "@/lib/db";
import { err, isResponse, requireUser } from "@/lib/notifications/http";

export async function GET() {
  const user = await requireUser();
  if (isResponse(user)) return user;
  if (user.role !== "admin" && user.role !== "editor") return err("Moderation access required.", 403);
  await connect();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [
    total,
    approved,
    pending,
    reported,
    rejected,
    removed,
    postedToday,
  ] = await Promise.all([
    collections.articleComments.countDocuments({}),
    collections.articleComments.countDocuments({ status: "approved" }),
    collections.articleComments.countDocuments({ status: "pending" }),
    collections.articleComments.countDocuments({ reportCount: { $gt: 0 }, status: { $ne: "removed" } }),
    collections.articleComments.countDocuments({ status: "rejected" }),
    collections.articleComments.countDocuments({ status: "removed" }),
    collections.articleComments.countDocuments({ createdAt: { $gte: today } }),
  ]);
  return Response.json({ total, approved, pending, reported, rejected, removed, postedToday });
}
