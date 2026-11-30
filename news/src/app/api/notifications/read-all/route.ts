import { err, verifiedIdentity } from "@/lib/notifications/http";
import { markAllRead } from "@/lib/notifications/queries";

// PATCH /api/notifications/read-all
export async function PATCH(request: Request) {
  const identity = await verifiedIdentity(request);
  if (!identity) return err("Sign in or subscribe first.", 401);
  return Response.json({ updated: await markAllRead(identity) });
}
