import { readerIdentity } from "@/lib/notifications/http";
import { unreadCount } from "@/lib/notifications/queries";

// GET /api/notifications/unread-count — polled by the header bell.
export async function GET(request: Request) {
  const identity = await readerIdentity(request);
  if (!identity.userId && !identity.anonId) return Response.json({ count: 0 });
  return Response.json({ count: await unreadCount(identity) });
}
