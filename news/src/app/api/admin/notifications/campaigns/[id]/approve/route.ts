import { audit, err, isResponse, requirePermission } from "@/lib/notifications/http";
import { approveCampaign } from "@/lib/notifications/adminflow";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/notifications/campaigns/:id/approve — moves a
// PENDING_APPROVAL campaign back to DRAFT so it can be sent or scheduled.
export async function POST(_request: Request, ctx: Ctx) {
  const user = await requirePermission("approve");
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  const doc = await approveCampaign(id, user);
  if (!doc) return err("Only campaigns awaiting approval can be approved.", 409);
  await audit(user, "notify.campaign.approve", id, doc.name);
  return Response.json({ ok: true });
}
