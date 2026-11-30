import { ObjectId } from "mongodb";
import { audit, err, isResponse, readJson, requirePermission } from "@/lib/notifications/http";
import { createCampaign, executeCampaign, processPushQueue, queueCampaign, sanitizeCampaignInput } from "@/lib/notifications/engine";

// POST /api/admin/notifications/test — send a test notification to the
// caller's own subscribed devices only. Body is a campaign payload; the
// audience is forcibly replaced with just this user.
export async function POST(request: Request) {
  const user = await requirePermission("test");
  if (isResponse(user)) return user;
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const input = body ? sanitizeCampaignInput(body) : { error: "Invalid campaign payload." };
  if ("error" in input) return err(input.error);
  input.audience = { kind: "users", userIds: [user.id] };
  const created = await createCampaign(input, { id: user.id, email: user.email, name: user.name }, {
    testMode: true,
    status: "DRAFT",
  });
  if ("error" in created) return err(created.error);
  const queued = await queueCampaign(created.id, undefined);
  if ("error" in queued) return err(queued.error, 409);
  await audit(user, "notify.campaign.test", created.id, input.name);
  // Execute campaign and flush push queue immediately for instant test delivery
  await executeCampaign(new ObjectId(created.id));
  await processPushQueue(new Date());
  return Response.json({ ok: true, id: created.id });
}
