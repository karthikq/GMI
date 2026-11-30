import { NextResponse } from "next/server";
import { collections, connect } from "@/lib/db";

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

  if (!endpoint || !installId) {
    return NextResponse.json({ error: "Endpoint and install id are required." }, { status: 400 });
  }

  await connect();
  const doc = await collections.pushSubscriptions.findOne({ endpoint });
  if (doc && doc.anonId === installId) {
    await collections.pushSubscriptions.updateOne(
      { _id: doc._id },
      { $set: { status: "deactivated", deactivatedAt: new Date(), userId: null } },
    );
  }

  return NextResponse.json({ ok: true });
}
