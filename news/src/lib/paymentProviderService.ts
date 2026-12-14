import { cashfreeMode, createCashfreeSubscription } from "@/lib/cashfree";
import { createPayuCheckout } from "@/lib/payu";
import type {
  PaymentCheckoutRequest,
  PaymentCheckoutResult,
  PaymentProviderId,
} from "@/lib/paymentProvider";

export async function initiatePayment(
  provider: PaymentProviderId,
  input: PaymentCheckoutRequest,
): Promise<PaymentCheckoutResult> {
  if (provider === "cashfree") {
    const checkout = await createCashfreeSubscription(input);
    return { provider, ...checkout, mode: cashfreeMode() };
  }
  const checkout = await createPayuCheckout(input);
  return { provider, ...checkout };
}
