import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { assertSafeEndpoint, cleanDevice, pushConfigured } from "@/lib/notifications/push";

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
  const unlink = existing?.anonId && existing.anonId !== installId;

  const resolvedUserId = user ? new ObjectId(user.id) : unlink ? null : existing?.userId ?? null;

  await collections.pushSubscriptions.updateOne(
    { endpoint },
    {
      $set: {
        endpoint,
        keys: { p256dh, auth },
        anonId: installId,
        status: "active",
        lastSeenAt: now,
        device: cleanDevice(body.device),
        ua: str(request.headers.get("user-agent"), 300),
        ...(resolvedUserId ? { userId: resolvedUserId } : unlink ? { userId: null } : {}),
      },
      $unset: { deactivatedAt: "", resubscribeRequired: "" },
      $setOnInsert: {
        createdAt: now,
        ...(resolvedUserId ? {} : { userId: null }),
      },
    },
    { upsert: true },
  );

  return NextResponse.json({ ok: true }, { status: 201 });
}
