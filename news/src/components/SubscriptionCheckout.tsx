"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { confirmPlan, startSubscription } from "@/app/actions";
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
}: {
  plan: Plan;
  name: string;
  email: string;
  phone?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phone, setPhone] = useState(initialPhone ?? "");

  async function pay() {
    setError("");
    setBusy(true);
    try {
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open the payment page.");
      setBusy(false);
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
          <dd>Monthly Cashfree Autopay</dd>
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
        Cashfree requires a contact number to set up Autopay. It will be saved to your profile.
      </p>
      {error && <p className="form-note error">{error}</p>}
      <button
        type="button"
        className="button"
        onClick={pay}
        disabled={busy}
      >
        {busy ? "Connecting…" : `Enable Cashfree Autopay · ${plan.price}/month`}
      </button>
      <p className="form-note">
        You’ll be sent to Cashfree’s secure checkout to set up a monthly mandate. Cashfree status is verified by our server before Premium access is activated; cancel the mandate through the provider or your bank.
      </p>
    </div>
  );
}
