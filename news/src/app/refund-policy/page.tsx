import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { BUSINESS_DETAILS } from "@/lib/business";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Refund and cancellation policy",
  description:
    "How subscription cancellations and payments already made are handled on Good Morning Indian.",
  path: "/refund-policy",
});

export default function RefundPolicyPage() {
  return (
    <LegalPage
      kicker="Policies"
      title="Refund and Cancellation Policy"
      intro="How subscription cancellations and payments are handled."
      updated="7 December 2026"
    >
      <h2>Cancelling your subscription</h2>
      <p>
        Cashfree purchases require a monthly Autopay mandate. The application does not provide in-app mandate cancellation;
        cancel an existing Cashfree mandate directly through Cashfree or your bank/payment app,
        and verify that future debits have stopped.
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
        cancellation, or a duplicate debit — contact us at{" "}
        <a href={`mailto:${BUSINESS_DETAILS.email}`}>{BUSINESS_DETAILS.email}</a> or through the{" "}
        <Link href="/contact-us">contact page</Link> with the transaction reference and we’ll
        investigate with the provider shown in your payment record.
      </p>

      <h2>Failed or pending payments</h2>
      <p>
        Cashfree mandate confirmation can take a short time. Keep the confirmation page open while
        it checks the provider; your paid membership starts only after verification. Setting up a
        mandate does not collect the monthly plan price. See verified charges in{" "}
        <Link href="/profile/billing">billing history</Link>, or contact us so we can investigate
        a debit that is not shown there.
      </p>
    </LegalPage>
  );
}
