import { NextResponse } from "next/server";
import { collections, connect } from "@/lib/db";
import { verifyPushClaim } from "@/lib/notifications/pushClaim";

const str = (v: unknown, max = Infinity) => String(v ?? "").trim().slice(0, max);

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) ?? {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const endpoint = str(body.endpoint, 2000);
  const installId = str(body.installId, 80);
  const keys = body.keys && typeof body.keys === "object"
    ? body.keys as { p256dh?: unknown; auth?: unknown }
    : {};

  if (!endpoint || !installId || !keys.p256dh || !keys.auth) {
    return NextResponse.json({ error: "Subscription credentials are required." }, { status: 400 });
  }

  await connect();
  const doc = await collections.pushSubscriptions.findOne({ endpoint });
  if (
    doc &&
    doc.anonId === installId &&
    verifyPushClaim(body.claimToken, doc.claimTokenHash, keys, doc.keys)
  ) {
    await collections.pushSubscriptions.updateOne(
      {
        _id: doc._id,
        "keys.p256dh": keys.p256dh,
        "keys.auth": keys.auth,
      },
      { $set: { status: "deactivated", deactivatedAt: new Date(), userId: null } },
    );
  }

  return NextResponse.json({ ok: true });
}
