import { audit, err, isResponse, readJson, requireAdmin, requirePermission } from "@/lib/notifications/http";
import { campaignById, canSendCampaign } from "@/lib/notifications/adminflow";
import { queueCampaign } from "@/lib/notifications/engine";
import { canNotify } from "@/lib/notifications/permissions";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/notifications/campaigns/:id/schedule — body { sendAt }.
export async function POST(request: Request, ctx: Ctx) {
  const sched = await requirePermission("schedule");
  if (isResponse(sched)) return sched;
  const user = await requireAdmin();
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  const body = (await readJson(request)) as { sendAt?: string } | null;
  const sendAt = body?.sendAt ? new Date(body.sendAt) : null;
  if (!sendAt || Number.isNaN(sendAt.getTime())) return err("A valid sendAt time is required.");
  if (sendAt.getTime() < Date.now() - 60_000) return err("Scheduled time must be in the future.");
  const campaign = await campaignById(id);
  if (!campaign) return err("Unknown campaign.", 404);
  if (campaign.status === "PENDING_APPROVAL") {
    return err("This campaign still needs approval before it can be scheduled.", 409);
  }
  const allowed = canSendCampaign(user, campaign);
  if (allowed !== true) return err(allowed, 403);
  if (!canNotify(user.role, "schedule")) return err("You don't have permission to schedule campaigns.", 403);
  const result = await queueCampaign(id, sendAt);
  if ("error" in result) return err(result.error, 409);
  await audit(user, "notify.campaign.schedule", id, `${campaign.name} → ${sendAt.toISOString()}`);
  return Response.json(result);
}
