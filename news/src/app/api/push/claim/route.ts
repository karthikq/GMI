import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { err, isResponse, readJson, requireUser, str } from "@/lib/notifications/http";
import { createPushClaimToken, hashPushClaimToken, verifyPushClaim } from "@/lib/notifications/pushClaim";

// POST /api/push/claim — link an anonymous push subscription to the signed-in
// account. The browser must prove possession of its subscription keys and
// the server-issued claim token before account or inbox data is linked.
export async function POST(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const endpoint = str(body?.endpoint, 2048);
  const keys = body?.keys && typeof body.keys === "object"
    ? body.keys as { p256dh?: unknown; auth?: unknown }
    : {};
  if (!endpoint) return err("A push endpoint is required.");
  await connect();
  const subscription = await collections.pushSubscriptions.findOne({ endpoint, status: "active" });
  if (!subscription || !verifyPushClaim(body?.claimToken, subscription.claimTokenHash, keys, subscription.keys)) {
    return err("This browser could not prove ownership of the push subscription.", 403);
  }
  if (subscription.userId && String(subscription.userId) !== user.id) {
    return err("This push subscription is linked to another account.", 409);
  }
  const claimToken = subscription.claimTokenHash ? undefined : createPushClaimToken();
  const userId = new ObjectId(user.id);
  const result = await collections.pushSubscriptions.updateOne(
    {
      _id: subscription._id,
      status: "active",
      $or: [{ userId: null }, { userId: { $exists: false } }, { userId }],
    },
    {
      $set: {
        userId,
        lastSeenAt: new Date(),
        ...(claimToken ? { claimTokenHash: hashPushClaimToken(claimToken) } : {}),
      },
    },
  );
  if (result.matchedCount !== 1) return err("This push subscription changed; try again.", 409);
  await collections.userNotifications.updateMany(
    { anonId: subscription.anonId, userId: { $exists: false } },
    { $set: { userId } },
  );
  return Response.json({ ok: true, ...(claimToken ? { claimToken } : {}) });
}

// DELETE /api/push/claim — detach this browser's subscription from the
// account (sign-out / account switch). Notifications targeting the previous
// account must not reach a different account sharing the browser.
export async function DELETE(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const endpoint = str(body?.endpoint, 2048);
  const installId = str(body?.installId, 80);
  const keys = body?.keys && typeof body.keys === "object"
    ? body.keys as { p256dh?: unknown; auth?: unknown }
    : {};
  if (!endpoint) {
    if (!installId || !/^[A-Za-z0-9_-]{16,80}$/.test(installId)) {
      return err("A valid install id is required.");
    }
    await connect();
    const result = await collections.pushSubscriptions.updateMany(
      { userId: new ObjectId(user.id), anonId: installId },
      { $set: { userId: null } },
    );
    return Response.json({ ok: true, unclaimed: result.modifiedCount });
  }
  await connect();
  const subscription = await collections.pushSubscriptions.findOne({
    endpoint,
    userId: new ObjectId(user.id),
  });
  if (!subscription || !verifyPushClaim(body?.claimToken, subscription.claimTokenHash, keys, subscription.keys)) {
    return err("This browser could not prove ownership of the push subscription.", 403);
  }
  const result = await collections.pushSubscriptions.updateMany(
    {
      userId: new ObjectId(user.id),
      endpoint,
      "keys.p256dh": keys.p256dh,
      "keys.auth": keys.auth,
    },
    { $set: { userId: null } },
  );
  return Response.json({ ok: true, unclaimed: result.modifiedCount });
}
