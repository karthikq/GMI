import { err, verifiedIdentity } from "@/lib/notifications/http";
import { dismiss } from "@/lib/notifications/queries";

type Ctx = { params: Promise<{ id: string }> };

// DELETE /api/notifications/:id — dismiss a single inbox row.
export async function DELETE(request: Request, ctx: Ctx) {
  const identity = await verifiedIdentity(request);
  if (!identity) return err("Sign in or subscribe first.", 401);
  const { id } = await ctx.params;
  if (!id) return err("Missing notification id.");
  const result = await dismiss(id, identity);
  if ("error" in result) return err(result.error, 404);
  return Response.json({ ok: true });
}
