import { ObjectId } from "mongodb";
import { err, isResponse, readJson, requirePermission } from "@/lib/notifications/http";
import { buildPushPayload, sanitizeCampaignInput } from "@/lib/notifications/engine";
import type { NotificationDoc } from "@/lib/notifications/types";

// POST /api/admin/notifications/preview — validates a campaign payload and
// returns exactly what the in-app card and the push message would carry.
export async function POST(request: Request) {
  const user = await requirePermission("create");
  if (isResponse(user)) return user;
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const input = body ? sanitizeCampaignInput(body) : { error: "Invalid campaign payload." };
  if ("error" in input) return err(input.error);
  const doc = {
    _id: new ObjectId(),
    type: input.type,
    priority: input.priority,
    title: input.content.title,
    body: input.content.body,
    ...(input.content.image ? { image: input.content.image } : {}),
    url: input.content.url,
    createdAt: new Date(),
    ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
  } as NotificationDoc & { _id: ObjectId };
  return Response.json({ ok: true, input, pushPayload: buildPushPayload(doc, undefined) });
}
