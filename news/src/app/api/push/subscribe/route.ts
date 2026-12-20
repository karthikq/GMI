import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { assertSafeEndpoint, cleanDevice, pushConfigured } from "@/lib/notifications/push";
import { createPushClaimToken, hashPushClaimToken, verifyPushClaim } from "@/lib/notifications/pushClaim";

const str = (v: unknown, max = Infinity) => String(v ?? "").trim().slice(0, max);

export async function POST(request: Request) {
  if (!pushConfigured()) {
    return NextResponse.json({ error: "Push is not configured." }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) ?? {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const keys = (body.keys && typeof body.keys === "object" ? body.keys : {}) as Record<string, unknown>;
  const p256dh = str(keys.p256dh, 200);
  const auth = str(keys.auth, 100);
  const installId = str(body.installId, 80);

  if (!p256dh || !auth || !installId || !/^[A-Za-z0-9_-]{16,80}$/.test(installId)) {
    return NextResponse.json({ error: "A valid subscription and install id are required." }, { status: 400 });
  }

  let endpoint: string;
  try {
    endpoint = await assertSafeEndpoint(body.endpoint);
  } catch (err: unknown) {
    const error = err as { status?: number; message?: string };
    return NextResponse.json({ error: error.message || "Invalid endpoint." }, { status: error.status || 400 });
  }

  await connect();
  const user = await getSessionUser();
  const now = new Date();
  const existing = await collections.pushSubscriptions.findOne({ endpoint });
  if (existing && (existing.keys?.p256dh !== p256dh || existing.keys?.auth !== auth)) {
    return NextResponse.json({ error: "This push subscription is already registered." }, { status: 409 });
  }
  if (user && existing?.userId && String(existing.userId) !== user.id) {
    return NextResponse.json({ error: "This push subscription is linked to another account." }, { status: 409 });
  }
  const providedClaimToken = String(body.claimToken ?? "");
  const claimToken = existing?.claimTokenHash &&
    verifyPushClaim(providedClaimToken, existing.claimTokenHash, { p256dh, auth }, existing.keys)
    ? providedClaimToken
    : createPushClaimToken();
  const unlink = existing?.anonId && existing.anonId !== installId;

  const resolvedUserId = user ? new ObjectId(user.id) : unlink ? null : existing?.userId ?? null;

  const fields = {
    endpoint,
    keys: { p256dh, auth },
    claimTokenHash: hashPushClaimToken(claimToken),
    anonId: installId,
    status: "active" as const,
    lastSeenAt: now,
    device: cleanDevice(body.device),
    ua: str(request.headers.get("user-agent"), 300),
    ...(resolvedUserId ? { userId: resolvedUserId } : unlink ? { userId: null } : {}),
  };
  if (existing) {
    const filter = {
      _id: existing._id,
      ...(existing.claimTokenHash
        ? { claimTokenHash: existing.claimTokenHash }
        : { claimTokenHash: { $exists: false } }),
    };
    const updated = await collections.pushSubscriptions.updateOne(
      filter,
      { $set: fields, $unset: { deactivatedAt: "", resubscribeRequired: "" } },
    );
    if (updated.matchedCount !== 1) {
      return NextResponse.json({ error: "This push subscription changed; register it again." }, { status: 409 });
    }
  } else {
    try {
      await collections.pushSubscriptions.insertOne({
        ...fields,
        userId: resolvedUserId ?? null,
        createdAt: now,
      } as never);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return NextResponse.json({ error: "This push subscription was registered in another request." }, { status: 409 });
      }
      throw error;
    }
  }

  return NextResponse.json({ ok: true, claimToken }, { status: 201 });
}
