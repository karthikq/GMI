import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Refund policy",
  description:
    "How subscription cancellations and payments already made are handled on Good Morning Indian.",
  path: "/refund-policy",
});

export default function RefundPolicyPage() {
  return (
    <LegalPage
      kicker="Policies"
      title="Refund policy"
      intro="How subscription cancellations and payments are handled."
      updated="7 December 2026"
    >
      <h2>Cancelling your subscription</h2>
      <p>
        New PayU purchases are one-time payments and renew manually; no recurring mandate is
        created. This application no longer manages or cancels previously created Cashfree
        mandates. Cancel any existing mandate directly with Cashfree or through your bank/payment
        app, and verify that future debits have stopped.
      </p>

      <h2>After cancelling</h2>
      <p>
        Your paid benefits continue until the end of the period you’ve already paid for, then the
        account falls back to the free plan. Reading history, saves and follows are unaffected.
      </p>

      <h2>Refunds</h2>
      <p>
        Payments already collected are generally non-refundable as the service was provided for that
        period. If you believe a debit was made in error — for example a charge after a confirmed
        cancellation, or a duplicate debit — contact us through the{" "}
        <Link href="/contact-us">contact page</Link> with the transaction reference and we’ll
        investigate with the provider shown in your payment record.
      </p>

      <h2>Failed or pending payments</h2>
      <p>
        A payment can take a short time to complete verification. If a debit appears but your plan
        hasn’t updated, use the status check on the <Link href="/subscribe">subscription page</Link>
        or contact us so we can reconcile the transaction with the payment provider.
      </p>
    </LegalPage>
  );
}
