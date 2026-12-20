import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { PLANS } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Billing history",
  robots: { index: false, follow: false },
};

function formatAmount(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function formatDate(value: Date | undefined): string {
  if (!value || !Number.isFinite(value.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(value);
}

export default async function BillingHistoryPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin?next=%2Fprofile%2Fbilling");
  await connect();
  const payments = await collections.payments
    .find({ userId: new ObjectId(user.id), provider: "cashfree" })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  return (
    <main className="billing-history-page">
      <header className="page-head">
        <p className="kicker">Your account</p>
        <h1>Billing history</h1>
        <p>Recorded transactions are listed here. Receipts are available only for verified successful charges.</p>
      </header>
      {payments.length ? (
        <div className="billing-history-table-wrap">
          <table className="billing-history-table">
            <thead>
              <tr>
                <th scope="col">Recorded</th>
                <th scope="col">Plan</th>
                <th scope="col">Amount</th>
                <th scope="col">Status</th>
                <th scope="col">Reference</th>
                <th scope="col">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => {
                const transactionId = payment.transactionId ?? payment.providerPaymentId;
                const plan = PLANS.find((item) => item.id === payment.planId);
                const paid = payment.verified === true &&
                  ["success", "paid", "completed"].includes(String(payment.status ?? "").toLowerCase());
                return (
                  <tr key={String(payment._id)}>
                    <td>{formatDate(payment.createdAt)}</td>
                    <td>{plan?.name ?? payment.planId ?? "Subscription"}</td>
                    <td>
                      {typeof payment.amount === "number"
                        ? formatAmount(payment.amount, payment.currency ?? "INR")
                        : "—"}
                    </td>
                    <td>{payment.status ?? "Unknown"}</td>
                    <td className="billing-reference">{transactionId ?? "—"}</td>
                    <td>
                      {paid && transactionId ? (
                        <a href={`/api/payments/${encodeURIComponent(transactionId)}/receipt`}>Download</a>
                      ) : (
                        <span className="billing-unverified">Unavailable</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <section className="billing-history-empty">
          <h2>No recorded plan charges</h2>
          <p>
            Setting up Cashfree Autopay authorizes future monthly billing; it does not collect
            the plan price. Verified charges will appear here after Cashfree confirms them.
          </p>
          <Link className="button outline" href="/subscribe">Manage subscription</Link>
        </section>
      )}
      <p className="billing-history-back"><Link href="/profile">← Back to profile</Link></p>
    </main>
  );
}
