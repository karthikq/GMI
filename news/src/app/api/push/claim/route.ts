import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { err, isResponse, readJson, requireUser, str } from "@/lib/notifications/http";

// POST /api/push/claim — link an anonymous push subscription to the signed-in
// account. Called after login and on every site reopen while subscribed.
// Body: { endpoint?: string, anonId?: string }
export async function POST(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const endpoint = str(body?.endpoint, 2048);
  const anonId = str(body?.anonId, 64);
  if (!endpoint && !anonId) return err("endpoint or anonId is required.");
  await connect();
  const filter: Record<string, unknown> = endpoint
    ? { endpoint }
    : { anonId };
  const result = await collections.pushSubscriptions.updateMany(
    { ...filter, status: "active" },
    { $set: { userId: new ObjectId(user.id), lastSeenAt: new Date() } },
  );
  if (anonId) {
    await collections.userNotifications.updateMany(
      { anonId, userId: { $exists: false } },
      { $set: { userId: new ObjectId(user.id) } },
    );
  }
  return Response.json({ ok: true, claimed: result.modifiedCount });
}

// DELETE /api/push/claim — detach this browser's subscription from the
// account (sign-out / account switch). Notifications targeting the previous
// account must not reach a different account sharing the browser.
export async function DELETE(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const endpoint = str(body?.endpoint, 2048);
  const anonId = str(body?.anonId, 64);
  if (!endpoint && !anonId) return err("endpoint or anonId is required.");
  await connect();
  const result = await collections.pushSubscriptions.updateMany(
    {
      userId: new ObjectId(user.id),
      ...(endpoint ? { endpoint } : { anonId }),
    },
    { $set: { userId: null } },
  );
  return Response.json({ ok: true, unclaimed: result.modifiedCount });
}
