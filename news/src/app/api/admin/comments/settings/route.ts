import { collections, connect } from "@/lib/db";
import { DEFAULT_COMMENT_SETTINGS, commentSettings } from "@/lib/comments";
import { err, isResponse, readJson, requireUser } from "@/lib/notifications/http";

export async function GET() {
  const user = await requireUser();
  if (isResponse(user)) return user;
  if (user.role !== "admin" && user.role !== "editor") return err("Moderation access required.", 403);
  return Response.json(await commentSettings());
}

export async function PATCH(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  if (user.role !== "admin") return err("Only admins can change comment settings.", 403);
  await connect();
  const body = await readJson(request) as Record<string, unknown> | null;
  const value = {
    enabled: typeof body?.enabled === "boolean" ? body.enabled : DEFAULT_COMMENT_SETTINGS.enabled,
    moderation: body?.moderation === "post" ? "post" : "pre",
    maxLength: Math.min(Math.max(Number(body?.maxLength) || 2000, 1), 2000),
    maxReplyDepth: Math.min(Math.max(Number(body?.maxReplyDepth) || 2, 1), 2),
    blockedWords: Array.isArray(body?.blockedWords)
      ? body.blockedWords.filter((word): word is string => typeof word === "string").slice(0, 500)
      : [],
    perMinute: Math.min(Math.max(Number(body?.perMinute) || 5, 1), 100),
    perHour: Math.min(Math.max(Number(body?.perHour) || 30, 1), 1000),
    perReportHour: Math.min(Math.max(Number(body?.perReportHour) || 10, 1), 100),
    allowLinks: typeof body?.allowLinks === "boolean" ? body.allowLinks : true,
    requireVerifiedEmail: typeof body?.requireVerifiedEmail === "boolean" ? body.requireVerifiedEmail : false,
  };
  await collections.commentSettings.updateOne(
    { _id: "global" },
    { $set: { value, updatedAt: new Date() } },
    { upsert: true },
  );
  return Response.json(value);
}
