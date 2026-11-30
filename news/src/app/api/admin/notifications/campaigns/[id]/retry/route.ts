import { ObjectId } from "mongodb";
import { audit, err, isResponse, readJson, requirePermission } from "@/lib/notifications/http";
import { retryPushDeliveries } from "@/lib/notifications/engine";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/notifications/campaigns/:id/retry — requeue failed push
// deliveries. Body may carry { logIds: string[] } to retry individual rows;
// without it every failed/expired delivery of the campaign is retried.
export async function POST(request: Request, ctx: Ctx) {
  const user = await requirePermission("retry");
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  if (!id || !ObjectId.isValid(id)) return err("Unknown campaign.", 404);
  const body = (await readJson(request)) as { logIds?: string[] } | null;
  const logIds = Array.isArray(body?.logIds)
    ? body.logIds.filter((v) => typeof v === "string" && ObjectId.isValid(v)).map((v) => new ObjectId(v)).slice(0, 500)
    : undefined;
  const result = await retryPushDeliveries({
    campaignId: new ObjectId(id),
    ...(logIds?.length ? { _id: { $in: logIds } } : {}),
  });
  if ("error" in result) return err(result.error, 404);
  await audit(user, "notify.campaign.retry", id, `${result.queued} deliveries requeued`);
  import("@/lib/notifications/engine").then(({ processPushQueue }) => processPushQueue(new Date())).catch(() => {});
  return Response.json(result);
}
