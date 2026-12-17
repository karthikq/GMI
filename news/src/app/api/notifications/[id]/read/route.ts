import { err, readJson, verifiedIdentity } from "@/lib/notifications/http";
import { markRead } from "@/lib/notifications/queries";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/notifications/:id/read
export async function PATCH(request: Request, ctx: Ctx) {
  const identity = await verifiedIdentity(request);
  if (!identity) return err("Sign in or subscribe first.", 401);
  const { id } = await ctx.params;
  if (!id) return err("Missing notification id.");
  const body = await readJson(request) as { version?: unknown } | null;
  const version = typeof body?.version === "number" ? body.version : undefined;
  const result = await markRead(id, identity, true, version);
  if ("error" in result) {
    return err(result.error, result.error.startsWith("Notification changed") ? 409 : result.error.includes("version") ? 400 : 404);
  }
  return Response.json({ ok: true });
}
