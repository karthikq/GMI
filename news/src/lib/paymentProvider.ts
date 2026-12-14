/** @format */

import type { PlanId } from "@/lib/plans";

export type PaymentProviderId = "cashfree" | "payu";

export type PaymentCheckoutRequest = {
  userId: string;
  planId: PlanId;
  customer: {
    name: string;
    email: string;
    phone?: string;
  };
};

export type PaymentCheckoutResult =
  | {
      provider: "cashfree";
      sessionId: string;
      subscriptionId: string;
      mode: string;
    }
  | {
      provider: "payu";
      transactionId: string;
      checkoutUrl: string;
      fields: Record<string, string>;
    };

// Keep the legacy provider unless deployment explicitly opts into PayU.
// This prevents a code deploy from silently switching production checkout.
export function configuredPaymentProvider(): PaymentProviderId {
  const provider = process.env.PAYMENT_PROVIDER;
  if (!provider || provider === "cashfree") return "cashfree";
  if (provider === "payu") return "payu";
  throw new Error("PAYMENT_PROVIDER must be either cashfree or payu.");
}

export function payuSubscriptionsEnabled(): boolean {
  return process.env.PAYU_SUBSCRIPTIONS_ENABLED === "true";
}
