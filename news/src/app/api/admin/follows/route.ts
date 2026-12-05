import { err, isResponse, requireAdmin } from "@/lib/notifications/http";
import { adminFollowOverview, getFollowNotifySettings } from "@/lib/follows";

// GET /api/admin/follows — sitewide following analytics for the admin centre.
export async function GET() {
  const user = await requireAdmin();
  if (isResponse(user)) return user;
  const [overview, settings] = await Promise.all([adminFollowOverview(), getFollowNotifySettings()]);
  if (!overview) return err("Couldn't load follow analytics.", 500);
  return Response.json({ overview, settings });
}
