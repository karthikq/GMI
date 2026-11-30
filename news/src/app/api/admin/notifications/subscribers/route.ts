import { err, isResponse, pageParams, requirePermission, str } from "@/lib/notifications/http";
import { fetchSubscriberPage } from "@/lib/notifications/queries";

// GET /api/admin/notifications/subscribers?status=&kind=&browser=&q=&page=&limit=
export async function GET(request: Request) {
  const user = await requirePermission("viewLogs");
  if (isResponse(user)) return user;
  const { url, page } = pageParams(request);
  try {
    return Response.json(await fetchSubscriberPage({
      status: str(url.searchParams.get("status"), 30),
      kind: str(url.searchParams.get("kind"), 30),
      browser: str(url.searchParams.get("browser"), 60),
      q: str(url.searchParams.get("q"), 120),
      page,
    }));
  } catch {
    return err("Could not load subscribers.", 500);
  }
}
