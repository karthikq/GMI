/** @format */

import type { PlanId } from "@/lib/plans";

export type PaymentProviderId = "cashfree";

export type PaymentCheckoutRequest = {
  userId: string;
  planId: PlanId;
  returnPath?: string;
  customer: {
    name: string;
    email: string;
  };
};

export type PaymentCheckoutResult =
  | {
      provider: "cashfree";
      sessionId: string;
      subscriptionId: string;
      mode: string;
    };

export function configuredPaymentProvider(): PaymentProviderId {
  return "cashfree";
}
