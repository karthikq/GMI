import { err, isResponse, pageParams, requirePermission, str } from "@/lib/notifications/http";
import { fetchDeliveryLogPage } from "@/lib/notifications/queries";

// GET /api/admin/notifications/delivery-logs?campaignId=&status=&page=&limit=
export async function GET(request: Request) {
  const user = await requirePermission("viewLogs");
  if (isResponse(user)) return user;
  const { url, page } = pageParams(request);
  try {
    return Response.json(await fetchDeliveryLogPage({
      campaignId: str(url.searchParams.get("campaignId"), 40),
      status: str(url.searchParams.get("status"), 30),
      page,
    }));
  } catch {
    return err("Could not load delivery logs.", 500);
  }
}
