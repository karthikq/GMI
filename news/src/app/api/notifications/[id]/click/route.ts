import { err, verifiedIdentity } from "@/lib/notifications/http";
import { recordClick } from "@/lib/notifications/queries";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/notifications/:id/click — records an in-app click and returns the
// destination so the client can navigate (validation happened at creation).
export async function POST(request: Request, ctx: Ctx) {
  const identity = await verifiedIdentity(request);
  if (!identity) return err("Sign in or subscribe first.", 401);
  const { id } = await ctx.params;
  if (!id) return err("Missing notification id.");
  const result = await recordClick(id, identity);
  if ("error" in result) return err(result.error, 404);
  return Response.json(result);
}
