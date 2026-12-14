"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Plan } from "@/lib/plans";

export default function SubscriptionCheckout({
  plan,
  name,
  email,
  phone: initialPhone,
}: {
  plan: Plan;
  name: string;
  email: string;
  phone?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [checkingPending, setCheckingPending] = useState(false);
  const [pendingTransactionId, setPendingTransactionId] = useState("");
  const [error, setError] = useState("");
  const [phone, setPhone] = useState(initialPhone ?? "");

  async function pay() {
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/payments/payu/initiate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ planId: plan.id, phone }),
      });
      const result = (await response.json()) as {
        transactionId?: string;
        checkoutUrl?: string;
        fields?: Record<string, string>;
        error?: string;
      };
      if (!response.ok) {
        if (result.transactionId) setPendingTransactionId(result.transactionId);
        throw new Error(result.error ?? "Couldn't start this payment.");
      }
      const allowedUrls = new Set([
        "https://test.payu.in/_payment",
        "https://secure.payu.in/_payment",
      ]);
      if (!result.checkoutUrl || !allowedUrls.has(result.checkoutUrl) || !result.fields) {
        throw new Error("PayU returned an unapproved checkout destination.");
      }
      const form = document.createElement("form");
      form.method = "POST";
      form.action = result.checkoutUrl;
      form.acceptCharset = "UTF-8";
      for (const [key, value] of Object.entries(result.fields)) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = key;
        input.value = value;
        form.appendChild(input);
      }
      document.body.appendChild(form);
      form.submit();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open the payment page.");
      setBusy(false);
    }
  }

  async function checkAndClearPending() {
    setCheckingPending(true);
    setError("");
    try {
      const response = await fetch("/api/payments/payu/clear-pending", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transactionId: pendingTransactionId }),
      });
      const result = (await response.json()) as { status?: string; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Couldn't check the payment status.");
      if (result.status === "success") {
        router.push(`/subscribe?transactionId=${encodeURIComponent(pendingTransactionId)}`);
        return;
      }
      if (result.status === "failed" || result.status === "cancelled") {
        setPendingTransactionId("");
        setError(`PayU confirmed the previous payment ${result.status}. You can try again.`);
        return;
      }
      setError("PayU still reports this payment as pending. Check again in a little while.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't check the payment status.");
    } finally {
      setCheckingPending(false);
    }
  }

  return (
    <div className="checkout-card">
      <div className="checkout-head">
        <div>
          <p className="kicker">Secure payment</p>
          <h2>{plan.name}</h2>
        </div>
        <p className="checkout-price">
          {plan.price}
          <span>{plan.term}</span>
        </p>
      </div>
      <dl className="checkout-summary">
        <div>
          <dt>Billing</dt>
          <dd>One-time monthly purchase</dd>
        </div>
        <div>
          <dt>Account</dt>
          <dd>
            {name} ({email})
          </dd>
        </div>
      </dl>
      <label className="cms-field">
        <span className="cms-label">Mobile number</span>
        <input
          type="tel"
          value={phone}
          autoComplete="tel"
          inputMode="tel"
          maxLength={24}
          placeholder="+91 98765 43210"
          onChange={(event) => setPhone(event.target.value)}
          disabled={busy}
        />
      </label>
      <p className="form-note">
        Optional. If provided, this number will be saved to your profile and sent to PayU.
      </p>
      {error && <p className="form-note error">{error}</p>}
      {pendingTransactionId && (
        <>
          <p className="form-note">
            This clears the pending checkout only if PayU confirms it failed or was cancelled.
          </p>
          <button
            type="button"
            className="button"
            onClick={checkAndClearPending}
            disabled={checkingPending}
          >
            {checkingPending ? "Checking with PayU…" : "Check and clear previous payment"}
          </button>
        </>
      )}
      <button
        type="button"
        className="button"
        onClick={pay}
        disabled={busy || Boolean(pendingTransactionId)}
      >
        {busy
          ? "Preparing secure checkout…"
          : `Continue to PayU · ${plan.price}/month`}
      </button>
      <p className="form-note">
        You’ll be redirected to PayU Hosted Checkout. Your payment is verified by our server before
        Premium access is activated. This is a one-time purchase; renew manually each month.
      </p>
    </div>
  );
}
