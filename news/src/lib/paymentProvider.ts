/** @format */

import type { PlanId } from "@/lib/plans";

export type PaymentProviderId = "cashfree";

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
    };

export function configuredPaymentProvider(): PaymentProviderId {
  return "cashfree";
}
