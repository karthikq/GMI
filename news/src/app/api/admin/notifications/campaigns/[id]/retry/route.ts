import { ObjectId } from "mongodb";
import { audit, err, isResponse, readJson, requirePermission } from "@/lib/notifications/http";
import { collections, connect } from "@/lib/db";
import { executeCampaign, processPushQueue, retryPushDeliveries } from "@/lib/notifications/engine";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/notifications/campaigns/:id/retry — requeue failed push
// deliveries. Body may carry { logIds: string[] } to retry individual rows;
// without it every failed/expired delivery of the campaign is retried.
// A campaign that failed before fan-out has no deliveries to retry, so it is
// re-queued and re-executed instead (execution is idempotent).
export async function POST(request: Request, ctx: Ctx) {
  const user = await requirePermission("retry");
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  if (!id || !ObjectId.isValid(id)) return err("Unknown campaign.", 404);
  const body = (await readJson(request)) as { logIds?: string[] } | null;
  const logIds = Array.isArray(body?.logIds)
    ? body.logIds.filter((v) => typeof v === "string" && ObjectId.isValid(v)).map((v) => new ObjectId(v)).slice(0, 500)
    : undefined;
  const campaignId = new ObjectId(id);
  const result = await retryPushDeliveries({
    campaignId,
    ...(logIds?.length ? { _id: { $in: logIds } } : {}),
  });
  if ("error" in result) {
    // No delivery rows to requeue — if the campaign itself failed, put it
    // back on the queue and run it again.
    if (logIds?.length) return err(result.error, 404);
    await connect();
    const now = new Date();
    const requeued = await collections.notificationCampaigns.updateOne(
      { _id: campaignId, status: { $in: ["FAILED", "PARTIAL_FAILURE"] } },
      { $set: { status: "QUEUED", sendAt: now, updatedAt: now }, $unset: { error: "" } },
    );
    if (!requeued.modifiedCount) return err(result.error, 404);
    await audit(user, "notify.campaign.retry", id, "campaign re-executed");
    void executeCampaign(campaignId)
      .then(() => processPushQueue(new Date()))
      .catch(() => {});
    return Response.json({ ok: true, queued: 0, requeued: "campaign" });
  }
  await audit(user, "notify.campaign.retry", id, `${result.queued} deliveries requeued`);
  import("@/lib/notifications/engine").then(({ processPushQueue }) => processPushQueue(new Date())).catch(() => {});
  return Response.json(result);
}
