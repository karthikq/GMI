import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { abandonCashfreeCheckout, confirmSubscription } from "@/lib/cashfree";
import { PLANS } from "@/lib/plans";
import { normalizePaymentStatus } from "@/lib/paymentStatus";

function isoDate(value: Date | string | undefined): string | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to view this subscription." }, { status: 401 });
  }

  const subscriptionId = new URL(request.url).searchParams.get("subscription_id")?.trim();
  const pendingUpgrade =
    user.pendingSubscription?.id === subscriptionId ||
    user.pendingSubscription?.cfId === subscriptionId;
  const selectedSubscription = pendingUpgrade ? user.pendingSubscription : user.subscription;
  if (
    !subscriptionId ||
    subscriptionId.length > 160 ||
    (selectedSubscription?.id !== subscriptionId && selectedSubscription?.cfId !== subscriptionId)
  ) {
    return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
  }

  try {
    const status = await confirmSubscription(user.id, subscriptionId, 1);
    const refreshedUser = await getSessionUser();
    const refreshedPendingUpgrade =
      refreshedUser?.pendingSubscription?.id === subscriptionId ||
      refreshedUser?.pendingSubscription?.cfId === subscriptionId;
    const subscription = refreshedPendingUpgrade
      ? refreshedUser?.pendingSubscription
      : refreshedUser?.subscription;
    if (
      !refreshedUser ||
      (subscription?.id !== subscriptionId && subscription?.cfId !== subscriptionId)
    ) {
      return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
    }

    const plan = PLANS.find((item) => item.id === subscription.planId);
    const reconciledStatus = normalizePaymentStatus(status);
    const confirmedStatus =
      reconciledStatus === "success" &&
      subscription.status === "ACTIVE" &&
      plan &&
      refreshedUser.plan === subscription.planId
        ? "success"
        : subscription.status === "INITIALIZED" && subscription.checkoutAbandonedAt
          ? "cancelled"
          : reconciledStatus === "success"
            ? "pending"
            : reconciledStatus;
    return NextResponse.json(
      {
        status: confirmedStatus,
        subscription: {
          reference: subscription.id,
          providerReference: subscription.cfId,
          providerStatus: subscription.status,
          planId: subscription.planId,
          planName: plan?.name,
          monthlyAmount: plan?.amount,
          currency: plan ? "INR" : undefined,
          validUntil: isoDate(subscription.currentPeriodEnd ?? subscription.expiresAt),
          autoPay: subscription.status === "ACTIVE" ? "Active mandate" : subscription.status,
        },
      },
      { headers: { "cache-control": "no-store, private" } },
    );
  } catch (error) {
    console.error("[payment-status] Cashfree subscription verification failed.", error);
    return NextResponse.json(
      { error: "We couldn't verify the subscription right now. Please try again." },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to update this subscription." }, { status: 401 });
  }

  const body = await request.json().catch(() => null) as { subscription_id?: unknown } | null;
  const subscriptionId = typeof body?.subscription_id === "string" ? body.subscription_id.trim() : "";
  const pendingUpgrade =
    user.pendingSubscription?.id === subscriptionId ||
    user.pendingSubscription?.cfId === subscriptionId;
  const selectedSubscription = pendingUpgrade ? user.pendingSubscription : user.subscription;
  if (
    !subscriptionId ||
    subscriptionId.length > 160 ||
    (selectedSubscription?.id !== subscriptionId && selectedSubscription?.cfId !== subscriptionId)
  ) {
    return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
  }

  try {
    const status = await abandonCashfreeCheckout(user.id, subscriptionId);
    if (status === "cancelled" || status === "failed") {
      return NextResponse.json({ status }, { headers: { "cache-control": "no-store, private" } });
    }
    if (status === "success") {
      return NextResponse.json({ error: "Cashfree has activated this mandate. Refresh the status." }, { status: 409 });
    }
    return NextResponse.json(
      { error: "Cashfree still reports this setup as pending. Refresh the status before retrying." },
      { status: 409 },
    );
  } catch (error) {
    console.error("[payment-status] Cashfree checkout cancellation could not be confirmed.", error);
    return NextResponse.json(
      { error: "We couldn't confirm the checkout cancellation. Please refresh the status and try again." },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}
