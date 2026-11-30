import { audit, err, isResponse, requirePermission } from "@/lib/notifications/http";
import { cancelCampaign } from "@/lib/notifications/engine";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/notifications/campaigns/:id/cancel
export async function POST(_request: Request, ctx: Ctx) {
  const user = await requirePermission("create");
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  const result = await cancelCampaign(id);
  if ("error" in result) return err(result.error, result.error === "Unknown campaign." ? 404 : 409);
  await audit(user, "notify.campaign.cancel", id);
  return Response.json(result);
}
