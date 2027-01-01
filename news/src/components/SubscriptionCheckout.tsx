"use client";

import Link from "next/link";
import { useState } from "react";
import { startSubscription } from "@/app/actions";
import { loadCashfreeSdk } from "@/lib/cashfree-client";
import type { Plan } from "@/lib/plans";
import { safeInternalPath } from "@/lib/paymentStatus";

export default function SubscriptionCheckout({
  plan,
  isUpgrade = false,
  returnPath,
  subscriptionId,
  name,
  email,
}: {
  plan: Plan;
  isUpgrade?: boolean;
  returnPath?: string;
  subscriptionId?: string;
  name: string;
  email: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPaymentStatus, setShowPaymentStatus] = useState(false);

  async function pay() {
    setError("");
    setShowPaymentStatus(false);
    setBusy(true);
    try {
      const next = safeInternalPath(returnPath);
      const result = await startSubscription(plan.id, next);
      if ("error" in result) throw new Error(result.error);
      await loadCashfreeSdk();
      if (!window.Cashfree) throw new Error("Couldn't load the payment page.");
      const cashfree = window.Cashfree({ mode: result.mode });
      const checkout = await cashfree.subscriptionsCheckout({
        subsSessionId: result.sessionId,
        redirectTarget: "_self",
      });
      if (checkout.error?.message) throw new Error(checkout.error.message);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Couldn't open the payment page.";
      setError(message);
      setShowPaymentStatus(
        Boolean(subscriptionId && /payment setup is already in progress/i.test(message)),
      );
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
      {isUpgrade && (
        <p className="form-note">
          Your Premium plan stays active during setup. After Cashfree verifies Premium Plus,
          the existing Premium mandate will be cancelled and Premium Plus will bill at the
          price shown above.
        </p>
      )}
      {error && <p className="form-note error">{error}</p>}
      <button
        type="button"
        className="button"
        onClick={pay}
        disabled={busy}
      >
        {busy ? "Connecting…" : `Enable Cashfree Autopay · ${plan.price}/month`}
      </button>
      {showPaymentStatus && subscriptionId && (
        <Link
          className="button outline"
          href={`/payment/status?subscription_id=${encodeURIComponent(subscriptionId)}&next=${encodeURIComponent(safeInternalPath(returnPath))}`}
        >
          Check payment status
        </Link>
      )}
      <p className="form-note">
        You’ll be sent to Cashfree’s secure checkout to set up a monthly mandate. Cashfree status is verified by our server before Premium access is activated; cancel the mandate through the provider or your bank.
      </p>
    </div>
  );
}
