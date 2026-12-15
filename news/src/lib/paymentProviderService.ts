import { cashfreeMode, createCashfreeSubscription } from "@/lib/cashfree";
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
  throw new Error("Only Cashfree payments are supported.");
}
