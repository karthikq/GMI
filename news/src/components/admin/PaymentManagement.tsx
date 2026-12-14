"use client";

import { useCallback, useEffect, useState } from "react";

type PaymentRow = {
  provider: string;
  transactionId: string;
  providerPaymentId?: string;
  userId: string;
  customer: string;
  planId: string;
  amount: number;
  currency: string;
  status: string;
  paymentMethod: string;
  verified: boolean;
  refundStatus: string;
  createdAt?: string | Date;
  legacy?: boolean;
  reconcilable?: boolean;
};

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

export default function PaymentManagement() {
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [provider, setProvider] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    const query = new URLSearchParams();
    if (provider) query.set("provider", provider);
    if (status) query.set("status", status);
    try {
      const response = await fetch(`/api/admin/payments?${query}`, { cache: "no-store" });
      const result = (await response.json()) as { payments?: PaymentRow[]; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Payment history is unavailable.");
      setPayments(result.payments ?? []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Payment history is unavailable.");
    } finally {
      setLoading(false);
    }
  }, [provider, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function reconcile(payment: PaymentRow) {
    setBusy(payment.transactionId);
    setMessage("");
    try {
      const response = await fetch("/api/admin/payments/reconcile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: payment.provider,
          transactionId: payment.transactionId,
          userId: payment.userId,
        }),
      });
      const result = (await response.json()) as { status?: string; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Reconciliation failed.");
      setMessage(`Reconciliation result: ${result.status ?? "unknown"}.`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Reconciliation failed.");
    } finally {
      setBusy("");
    }
  }

  async function refund(payment: PaymentRow) {
    setBusy(payment.transactionId);
    setMessage("");
    try {
      const response = await fetch("/api/payments/payu/refund", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transactionId: payment.transactionId }),
      });
      const result = (await response.json()) as { status?: string; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Refund request failed.");
      setMessage(`PayU refund request ${result.status ?? "accepted"}; final settlement is pending.`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Refund request failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <div className="section-head">
        <label>
          Provider{" "}
          <select value={provider} onChange={(event) => setProvider(event.target.value)}>
            <option value="">All providers</option>
            <option value="cashfree">Cashfree</option>
            <option value="payu">PayU</option>
          </select>
        </label>
        <label>
          Status{" "}
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            <option value="success">Successful</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </select>
        </label>
        <button type="button" className="button" onClick={() => void load()} disabled={loading}>
          Refresh
        </button>
      </div>
      {message && <p className="form-note" role="status">{message}</p>}
      {loading ? (
        <p className="side-note">Loading payments…</p>
      ) : payments.length ? (
        <div className="subs-table-wrap">
          <table className="subs-table">
            <thead>
              <tr>
                <th>Provider / transaction</th>
                <th>Customer / plan</th>
                <th>Amount</th>
                <th>Method / status</th>
                <th>Verified / refund</th>
                <th>Date / actions</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={`${payment.provider}-${payment.transactionId}-${payment.userId}`}>
                  <td>
                    <strong>{payment.provider === "payu" ? "PayU" : payment.legacy ? "Cashfree mandate" : "Cashfree (historical)"}</strong>
                    <span className="subs-name">{payment.transactionId}</span>
                    {payment.providerPaymentId && (
                      <span className="subs-name">Provider payment ID: {payment.providerPaymentId}</span>
                    )}
                  </td>
                  <td>
                    <span>{payment.customer}</span>
                    <span className="subs-name">{payment.planId || "—"}</span>
                  </td>
                  <td>{payment.currency} {Number(payment.amount).toFixed(2)}</td>
                  <td>
                    <span>{payment.paymentMethod || "—"}</span>
                    <span className="subs-name">{payment.status}</span>
                  </td>
                  <td>
                    <span>{payment.verified ? "Verified" : "Not verified"}</span>
                    <span className="subs-name">Refund: {payment.refundStatus || "none"}</span>
                  </td>
                  <td>
                    <span>
                      {payment.createdAt
                        ? dateFormat.format(new Date(payment.createdAt))
                        : "—"}
                    </span>
                    <div className="subs-letters">
                      {payment.provider === "payu" && payment.status === "pending" && (
                        <button
                          type="button"
                          className="button"
                          disabled={busy === payment.transactionId}
                          onClick={() => void reconcile(payment)}
                        >
                          {busy === payment.transactionId ? "Working…" : "Reconcile"}
                        </button>
                      )}
                      {payment.provider === "cashfree" && payment.reconcilable && (
                        <button
                          type="button"
                          className="button"
                          disabled={busy === payment.transactionId}
                          onClick={() => void reconcile(payment)}
                        >
                          {busy === payment.transactionId ? "Working…" : "Reconcile mandate"}
                        </button>
                      )}
                      {payment.provider === "payu" &&
                        payment.status === "success" &&
                        ["none", "failed", ""].includes(payment.refundStatus) && (
                          <button
                            type="button"
                            className="button"
                            disabled={busy === payment.transactionId}
                            onClick={() => void refund(payment)}
                          >
                            Request refund
                          </button>
                        )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="side-note">No matching payment records.</p>
      )}
    </>
  );
}
