import { NextResponse } from "next/server";
import { collections, connect } from "@/lib/db";

const str = (v: unknown, max = Infinity) => String(v ?? "").trim().slice(0, max);

export async function GET(request: Request) {
  const url = new URL(request.url);
  const endpoint = str(url.searchParams.get("endpoint"), 2000);
  const installId = str(url.searchParams.get("installId"), 80);

  if (!endpoint || !installId) {
    return NextResponse.json({ error: "Endpoint and install id are required." }, { status: 400 });
  }

  await connect();
  const doc = await collections.pushSubscriptions.findOne({ endpoint, anonId: installId });

  return NextResponse.json({
    subscribed: doc?.status === "active",
    userLinked: Boolean(doc?.userId),
    createdAt: doc?.createdAt ?? null,
    lastSeenAt: doc?.lastSeenAt ?? null,
  });
}
