/** @format */

import type { PlanId } from "@/lib/plans";

export type PaymentProviderId = "payu";

export type PaymentCheckoutRequest = {
  userId: string;
  planId: PlanId;
  customer: {
    name: string;
    email: string;
    phone?: string;
  };
};

export type PaymentCheckoutResult = {
  provider: "payu";
  transactionId: string;
  checkoutUrl: string;
  fields: Record<string, string>;
};

export function configuredPaymentProvider(): PaymentProviderId {
  const provider = process.env.PAYMENT_PROVIDER;
  if (!provider || provider === "payu") return "payu";
  throw new Error("PAYMENT_PROVIDER must be payu.");
}

export function payuSubscriptionsEnabled(): boolean {
  return process.env.PAYU_SUBSCRIPTIONS_ENABLED === "true";
}
