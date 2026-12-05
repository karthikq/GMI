import { ObjectId } from "mongodb";
import { audit, err, isResponse, requireAdmin } from "@/lib/notifications/http";
import { campaignById, canSendCampaign } from "@/lib/notifications/adminflow";
import { executeCampaign, processPushQueue, queueCampaign } from "@/lib/notifications/engine";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/notifications/campaigns/:id/send — queue immediately.
export async function POST(_request: Request, ctx: Ctx) {
  const user = await requireAdmin();
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  const campaign = await campaignById(id);
  if (!campaign) return err("Unknown campaign.", 404);
  if (campaign.status === "PENDING_APPROVAL") {
    return err("This campaign still needs approval before it can be sent.", 409);
  }
  const allowed = canSendCampaign(user, campaign);
  if (allowed !== true) return err(allowed, 403);
  const result = await queueCampaign(id, undefined);
  if ("error" in result) return err(result.error, 409);
  await audit(user, "notify.campaign.send", id, campaign.name);
  void executeCampaign(new ObjectId(id))
    .then(() => processPushQueue(new Date()))
    .catch(() => {});
  return Response.json(result);
}
