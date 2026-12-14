import { createPayuCheckout } from "@/lib/payu";
import type { PaymentCheckoutRequest, PaymentCheckoutResult } from "@/lib/paymentProvider";

export async function initiatePayment(
  input: PaymentCheckoutRequest,
): Promise<PaymentCheckoutResult> {
  const checkout = await createPayuCheckout(input);
  return { provider: "payu", ...checkout };
}
