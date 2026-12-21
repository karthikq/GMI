import { NextResponse } from "next/server";
import { syncCashfreeBillingWebhook } from "@/lib/billing";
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
  const dataRecord =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};
  const subscription =
    dataRecord.subscription_details ?? dataRecord.subscription;
  const details =
    subscription && typeof subscription === "object" && !Array.isArray(subscription)
      ? (subscription as Record<string, unknown>)
      : {};
  const subscriptionId =
    details.subscription_id ??
    details.cf_subscription_id ??
    dataRecord.subscription_id;
  try {
    await syncCashfreeBillingWebhook(payload);
    if (
      (typeof subscriptionId === "string" || typeof subscriptionId === "number") &&
      String(subscriptionId).length > 0
    ) {
      await reconcileSubscription(String(subscriptionId));
    }
  } catch (error) {
    console.error("[cashfree-webhook] Could not process a verified event.", error);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
