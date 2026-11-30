import {
  audit,
  err,
  isResponse,
  readJson,
  requireAudiencePermission,
  requirePermission,
} from "@/lib/notifications/http";
import { sanitizeCampaignInput, updateCampaignDraft } from "@/lib/notifications/engine";
import { fetchCampaign } from "@/lib/notifications/queries";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/admin/notifications/campaigns/:id
export async function GET(_request: Request, ctx: Ctx) {
  const user = await requirePermission("view");
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  const campaign = await fetchCampaign(id);
  if (!campaign) return err("Unknown campaign.", 404);
  return Response.json({ campaign });
}

// PATCH /api/admin/notifications/campaigns/:id — edit a draft.
export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const input = body ? sanitizeCampaignInput(body) : { error: "Invalid campaign payload." };
  if ("error" in input) return err(input.error);
  const gate = await requireAudiencePermission(input.audience);
  if (isResponse(gate)) return gate;
  const result = await updateCampaignDraft(id, input);
  if ("error" in result) return err(result.error, result.error === "Unknown campaign." ? 404 : 409);
  await audit(gate, "notify.campaign.edit", id, input.name);
  return Response.json(result);
}
