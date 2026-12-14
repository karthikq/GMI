"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { confirmPlan, startSubscription } from "@/app/actions";
import type { PaymentProviderId } from "@/lib/paymentProvider";
import type { Plan } from "@/lib/plans";

type CashfreeInstance = {
  subscriptionsCheckout: (options: {
    subsSessionId: string;
    redirectTarget: string;
  }) => Promise<{ error?: { message?: string } }>;
};

declare global {
  interface Window {
    Cashfree?: (options: { mode: string }) => CashfreeInstance;
  }
}

let sdkPromise: Promise<void> | null = null;
function loadCashfreeSdk(): Promise<void> {
  if (typeof window !== "undefined" && window.Cashfree) return Promise.resolve();
  if (!sdkPromise) {
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
      script.onload = () => resolve();
      script.onerror = () => {
        sdkPromise = null;
        reject(new Error("Couldn't load the payment page."));
      };
      document.head.appendChild(script);
    });
  }
  return sdkPromise;
}

export default function SubscriptionCheckout({
  plan,
  name,
  email,
  phone: initialPhone,
  provider,
}: {
  plan: Plan;
  name: string;
  email: string;
  phone?: string;
  provider: PaymentProviderId;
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
      if (provider === "cashfree") {
        const result = await startSubscription(plan.id, phone);
        if ("error" in result) throw new Error(result.error);
        await loadCashfreeSdk();
        if (!window.Cashfree) throw new Error("Couldn't load the payment page.");
        const cashfree = window.Cashfree({ mode: result.mode });
        const checkout = await cashfree.subscriptionsCheckout({
          subsSessionId: result.sessionId,
          redirectTarget: "_self",
        });
        if (checkout.error?.message) throw new Error(checkout.error.message);
        const confirmed = await confirmPlan(result.subscriptionId);
        router.push(`/subscribe?status=${encodeURIComponent(confirmed.status)}`);
        return;
      }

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
          <dd>{provider === "payu" ? "One-time monthly purchase" : "Monthly Cashfree Autopay"}</dd>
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
        {provider === "payu"
          ? "Optional. If provided, this number will be saved to your profile and sent to PayU."
          : "Cashfree requires a contact number to set up Autopay. It will be saved to your profile."}
      </p>
      {error && <p className="form-note error">{error}</p>}
      {provider === "payu" && pendingTransactionId && (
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
        disabled={busy || (provider === "payu" && Boolean(pendingTransactionId))}
      >
        {busy
          ? provider === "payu"
            ? "Preparing secure checkout…"
            : "Connecting…"
          : provider === "payu"
            ? `Continue to PayU · ${plan.price}/month`
            : `Enable Cashfree Autopay · ${plan.price}/month`}
      </button>
      <p className="form-note">
        {provider === "payu"
          ? "You’ll be redirected to PayU Hosted Checkout. Your payment is verified by our server before Premium access is activated. This is a one-time purchase; renew manually each month."
          : "You’ll be sent to Cashfree’s secure checkout to set up a monthly mandate. Cashfree status is verified by our server before Premium access is activated; cancel the mandate through the provider or your bank."}
      </p>
    </div>
  );
}
