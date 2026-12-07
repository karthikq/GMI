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
        Paid plans run on a Cashfree autopay mandate. You can cancel the mandate at any time — from
        the <Link href="/subscribe">subscription page</Link> or through your bank/payment app’s
        mandate controls — and no further debits will be taken.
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
        investigate with Cashfree.
      </p>

      <h2>Failed or pending payments</h2>
      <p>
        A mandate can take a short time to move from initialised to active at your bank. If a debit
        appears but your plan hasn’t updated, use the status check on the{" "}
        <Link href="/subscribe">subscription page</Link> or contact us — the system reconciles
        mandates automatically and we can review manually if needed.
      </p>
    </LegalPage>
  );
}
