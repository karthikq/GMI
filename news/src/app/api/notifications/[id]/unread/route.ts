import { err, verifiedIdentity } from "@/lib/notifications/http";
import { markRead } from "@/lib/notifications/queries";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/notifications/:id/unread
export async function PATCH(request: Request, ctx: Ctx) {
  const identity = await verifiedIdentity(request);
  if (!identity) return err("Sign in or subscribe first.", 401);
  const { id } = await ctx.params;
  if (!id) return err("Missing notification id.");
  const result = await markRead(id, identity, false);
  if ("error" in result) return err(result.error, 404);
  return Response.json({ ok: true });
}
