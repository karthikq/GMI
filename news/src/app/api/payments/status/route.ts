import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { confirmSubscription } from "@/lib/cashfree";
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
  if (
    !subscriptionId ||
    subscriptionId.length > 160 ||
    (user.subscription?.id !== subscriptionId && user.subscription?.cfId !== subscriptionId)
  ) {
    return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
  }

  try {
    const status = await confirmSubscription(user.id, subscriptionId, 1);
    const refreshedUser = await getSessionUser();
    const subscription = refreshedUser?.subscription;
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
