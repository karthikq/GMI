import { err, isResponse, requirePermission } from "@/lib/notifications/http";
import { notificationOverview } from "@/lib/notifications/queries";

// GET /api/admin/notifications/overview?days=30
export async function GET(request: Request) {
  const user = await requirePermission("view");
  if (isResponse(user)) return user;
  const days = Math.min(Math.max(Number(new URL(request.url).searchParams.get("days")) || 30, 1), 365);
  try {
    return Response.json(await notificationOverview(days));
  } catch {
    return err("Could not load the notification overview.", 500);
  }
}
