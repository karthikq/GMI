import { audit, err, isResponse, requirePermission } from "@/lib/notifications/http";
import { duplicateCampaign } from "@/lib/notifications/engine";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/notifications/campaigns/:id/duplicate — always lands as a
// fresh draft; never sends.
export async function POST(_request: Request, ctx: Ctx) {
  const user = await requirePermission("create");
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  const result = await duplicateCampaign(id, { id: user.id, email: user.email, name: user.name });
  if ("error" in result) return err(result.error, 404);
  await audit(user, "notify.campaign.duplicate", id, `new draft ${result.id}`);
  return Response.json(result, { status: 201 });
}
