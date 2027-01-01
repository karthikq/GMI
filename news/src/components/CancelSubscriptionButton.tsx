"use client";

import { useState } from "react";

export default function CancelSubscriptionButton() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function cancelSubscription() {
    if (
      !window.confirm(
        "Cancel your subscription renewal? You won't be charged for future renewals, and your paid access will remain until the current billing period ends.",
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/billing/autopay", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ autoPayEnabled: false }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? "Your subscription could not be cancelled.");
      }

      const renewalDate =
        typeof result.nextRenewalDate === "string"
          ? new Date(result.nextRenewalDate)
          : null;
      const dateText =
        renewalDate && Number.isFinite(renewalDate.getTime())
          ? ` Your paid access remains until ${renewalDate.toLocaleDateString("en-IN", { dateStyle: "medium" })}.`
          : " Your paid access remains until the current billing period ends.";
      setMessage(`Subscription renewal cancelled.${dateText}`);
    } catch (cancelError) {
      setError(
        cancelError instanceof Error
          ? cancelError.message
          : "Your subscription could not be cancelled.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (message) {
    return <p className="plan-cancel-message" role="status">{message}</p>;
  }

  return (
    <div className="plan-cancel-action">
      <button
        type="button"
        className="button outline danger plan-cancel-button"
        onClick={() => void cancelSubscription()}
        disabled={busy}
      >
        {busy ? "Cancelling…" : "Cancel subscription"}
      </button>
      {error && <p className="plan-cancel-error" role="alert">{error}</p>}
    </div>
  );
}
