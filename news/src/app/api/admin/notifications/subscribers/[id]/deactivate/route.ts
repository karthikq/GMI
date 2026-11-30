import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { audit, err, isResponse, requirePermission } from "@/lib/notifications/http";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/notifications/subscribers/:id/deactivate — mark a stale or
// bogus subscription inactive. The browser keeps its push grant; the row just
// stops being a delivery target until the device re-registers.
export async function POST(_request: Request, ctx: Ctx) {
  const user = await requirePermission("manageSubscribers");
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) return err("Unknown subscription.", 404);
  await connect();
  const result = await collections.pushSubscriptions.updateOne(
    { _id: new ObjectId(id), status: "active" },
    { $set: { status: "deactivated", deactivatedAt: new Date() } },
  );
  if (!result.matchedCount) return err("Subscription is not active.", 409);
  await audit(user, "notify.subscriber.deactivate", id);
  return Response.json({ ok: true });
}
