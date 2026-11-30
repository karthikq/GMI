import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";

const str = (v: unknown, max = Infinity) => String(v ?? "").trim().slice(0, max);

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) ?? {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const event = str(body.event, 20);
  const notificationId = str(body.notificationId, 80);

  if (!["received", "closed", "clicked"].includes(event) || !notificationId) {
    return NextResponse.json({ error: "Unknown event." }, { status: 400 });
  }

  const endpoint = str(body.endpoint, 2000);
  await connect();

  const sub = endpoint
    ? await collections.pushSubscriptions.findOne({ endpoint }, { projection: { _id: 1 } })
    : null;

  const campaignId = str(body.campaignId, 80) || null;
  const notifOid = ObjectId.isValid(notificationId) ? new ObjectId(notificationId) : null;
  const campOid = campaignId && ObjectId.isValid(campaignId) ? new ObjectId(campaignId) : null;

  await collections.pushEvents.insertOne({
    notificationId,
    event,
    subscriptionId: sub?._id ?? null,
    campaignId,
    at: new Date(),
  });

  if (sub && event === "received" && notifOid) {
    await collections.notificationDeliveryLogs.updateMany(
      { notificationId: notifOid, subscriptionId: sub._id, status: "ACCEPTED" },
      { $set: { status: "DEVICE_RECEIVED", receivedAt: new Date(), updatedAt: new Date() } },
    );
  }

  if (event === "clicked" && notifOid) {
    const filter: Record<string, unknown> = { notificationId: notifOid };
    if (sub?._id) filter.subscriptionId = sub._id;
    const clicks = await collections.notificationDeliveryLogs.updateMany(
      filter,
      { $set: { clickedAt: new Date(), updatedAt: new Date() } },
    );
    if (campOid && clicks.modifiedCount) {
      await collections.notificationCampaigns.updateOne(
        { _id: campOid },
        { $inc: { "stats.clicked": 1 } },
      );
    }
  }

  return NextResponse.json({ ok: true }, { status: 202 });
}
