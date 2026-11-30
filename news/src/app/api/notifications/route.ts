import { err, readerIdentity } from "@/lib/notifications/http";
import { fetchInbox, INBOX_GROUPS } from "@/lib/notifications/queries";
import { NOTIFICATION_TYPES, type NotificationType } from "@/lib/notifications/types";

// GET /api/notifications?tab=all|unread&group=news|newsletters|account&types=A,B&cursor=…
// Reader inbox. Anonymous readers pass ?anonId=<install uuid>.
export async function GET(request: Request) {
  const identity = await readerIdentity(request);
  if (!identity.userId && !identity.anonId) return err("Sign in or subscribe first.", 401);
  const url = new URL(request.url);
  const tab = url.searchParams.get("tab") === "unread" ? "unread" : "all";
  const group = url.searchParams.get("group") ?? undefined;
  if (group && !(group in INBOX_GROUPS)) return err("Unknown group.");
  const types = (url.searchParams.get("types") ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter((t): t is NotificationType => (NOTIFICATION_TYPES as readonly string[]).includes(t));
  try {
    return Response.json(await fetchInbox({
      identity,
      tab,
      group,
      ...(types.length ? { types } : {}),
      cursor: url.searchParams.get("cursor") ?? undefined,
      limit: Math.min(Number(url.searchParams.get("limit")) || 20, 50),
    }));
  } catch (error) {
    return err(error instanceof Error ? error.message : "Could not load notifications.", 500);
  }
}
