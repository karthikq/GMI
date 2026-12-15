import { NextResponse } from "next/server";
import { reconcileSubscription, verifyWebhookSignature } from "@/lib/cashfree";

export async function POST(request: Request) {
  const raw = await request.text();
  if (
    !verifyWebhookSignature(
      raw,
      request.headers.get("x-webhook-timestamp"),
      request.headers.get("x-webhook-signature"),
    )
  ) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }
  const data = (payload as Record<string, unknown>).data;
  const subscription =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>).subscription
      : undefined;
  const details =
    subscription && typeof subscription === "object" && !Array.isArray(subscription)
      ? (subscription as Record<string, unknown>)
      : {};
  const dataRecord =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};
  const subscriptionId =
    details.subscription_id ??
    details.cf_subscription_id ??
    dataRecord.subscription_id;
  if (
    (typeof subscriptionId === "string" || typeof subscriptionId === "number") &&
    String(subscriptionId).length > 0
  ) {
    await reconcileSubscription(String(subscriptionId));
  }
  return NextResponse.json({ ok: true });
}
