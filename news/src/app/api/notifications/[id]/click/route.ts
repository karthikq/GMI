import { err, readJson, verifiedIdentity } from "@/lib/notifications/http";
import { recordClick } from "@/lib/notifications/queries";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/notifications/:id/click — records an in-app click and returns the
// destination so the client can navigate (validation happened at creation).
export async function POST(request: Request, ctx: Ctx) {
  const identity = await verifiedIdentity(request);
  if (!identity) return err("Sign in or subscribe first.", 401);
  const { id } = await ctx.params;
  if (!id) return err("Missing notification id.");
  const body = await readJson(request) as { version?: unknown } | null;
  const version = typeof body?.version === "number" ? body.version : undefined;
  const result = await recordClick(id, identity, version);
  if ("error" in result) {
    return err(result.error, result.error.startsWith("Notification changed") ? 409 : result.error.includes("version") ? 400 : 404);
  }
  return Response.json(result);
}
