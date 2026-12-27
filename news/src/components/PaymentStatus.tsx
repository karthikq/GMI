"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import Modal from "@/components/Modal";
import { BUSINESS_DETAILS } from "@/lib/business";
import { safeInternalPath, type PaymentStatus } from "@/lib/paymentStatus";

type StatusResponse = {
  status: PaymentStatus;
  subscription?: {
    reference?: string;
    providerReference?: string;
    providerStatus?: string;
    planId?: string;
    planName?: string;
    monthlyAmount?: number;
    currency?: string;
    validUntil?: string;
    autoPay?: string;
  };
  error?: string;
};

const MAX_POLLS = 6;
const POLL_DELAY_MS = 3000;

function formatAmount(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date)
    : value;
}

function StatusMark({ status }: { status: PaymentStatus | "loading" }) {
  if (status === "pending" || status === "loading") {
    return <span className="payment-status-clock" aria-hidden="true">◷</span>;
  }
  if (status === "success") {
    return <span className="payment-status-check" aria-hidden="true"><span>✓</span></span>;
  }
  return <span className="payment-status-cross" aria-hidden="true">×</span>;
}

export default function PaymentStatus({
  subscriptionId,
  returnPath,
}: {
  subscriptionId: string;
  returnPath: string;
}) {
  const [status, setStatus] = useState<PaymentStatus | "loading">("loading");
  const [subscription, setSubscription] = useState<StatusResponse["subscription"]>();
  const [error, setError] = useState("");
  const [pollCount, setPollCount] = useState(0);
  const [checking, setChecking] = useState(false);
  const [showCancelConfirmation, setShowCancelConfirmation] = useState(false);
  const [cancelConfirmationError, setCancelConfirmationError] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  const safeReturnPath = safeInternalPath(returnPath);

  const refreshStatus = useCallback(async (manual = false) => {
    if (!subscriptionId) {
      setStatus("failed");
      setError("We couldn't identify the subscription to check. Please open your subscription page.");
      return;
    }
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setChecking(true);
    setError("");
    try {
      const response = await fetch(
        `/api/payments/status?subscription_id=${encodeURIComponent(subscriptionId)}`,
        { cache: "no-store", signal: controller.signal },
      );
      const result = await response.json() as StatusResponse;
      if (response.status === 401 || response.status === 404) {
        setStatus("failed");
        setError(result.error ?? "We couldn't find this subscription for your account.");
        setPollCount(MAX_POLLS);
        return;
      }
      if (!response.ok) throw new Error(result.error ?? "We couldn't verify the subscription.");
      setStatus(result.status);
      setSubscription(result.subscription);
      setPollCount((count) => manual ? 1 : count + 1);
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setError(cause instanceof Error ? cause.message : "We couldn't verify the subscription.");
      setStatus((current) => current === "loading" ? "pending" : current);
      setPollCount((count) => manual ? 1 : count + 1);
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      setChecking(false);
    }
  }, [subscriptionId]);

  const markCheckoutCancelled = async () => {
    setChecking(true);
    setCancelConfirmationError("");
    try {
      const response = await fetch("/api/payments/status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscription_id: subscriptionId }),
      });
      const result = await response.json() as StatusResponse;
      if (!response.ok) throw new Error(result.error ?? "The checkout could not be marked as cancelled.");
      setStatus(result.status);
      setPollCount(MAX_POLLS);
      setShowCancelConfirmation(false);
    } catch (cause) {
      setCancelConfirmationError(cause instanceof Error ? cause.message : "The checkout could not be marked as cancelled.");
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    const timeout = window.setTimeout(() => void refreshStatus(), 0);
    return () => {
      window.clearTimeout(timeout);
      requestRef.current?.abort();
    };
  }, [refreshStatus]);

  useEffect(() => {
    if (status !== "pending" || pollCount >= MAX_POLLS) return;
    const timeout = window.setTimeout(() => void refreshStatus(), POLL_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [pollCount, refreshStatus, status]);

  const title =
    status === "success" ? "Subscription activated" :
      status === "pending" || status === "loading" ? "We’re confirming your payment." :
        status === "cancelled" ? "Checkout cancelled" : "We couldn’t complete the setup";
  const subtitle =
    status === "success"
      ? "Thank you for subscribing to Good Morning Indian."
      : status === "pending" || status === "loading"
        ? "Cashfree is still confirming your Autopay mandate. Your membership will activate only after verification."
        : status === "cancelled"
          ? "The checkout was cancelled. No new subscription period was activated."
          : "Your subscription hasn’t been activated. You can try setting up the mandate again.";

  return (
    <div className="payment-status-page">
      <section className={`payment-status-panel is-${status}`} aria-live="polite">
        <header className="payment-status-header">
          <StatusMark status={status} />
          <p className="payment-status-eyebrow">
            {status === "success" ? "Membership status" : status === "pending" || status === "loading" ? "Verification in progress" : "Membership status"}
          </p>
          <h1>{title}</h1>
          <p className="payment-status-subtitle">{subtitle}</p>
          {status === "success" && (
            <span className="payment-membership-badge">Membership active</span>
          )}
        </header>

        <div className="payment-status-content">
          {status === "success" && (
            <div className="payment-charge-notice">
              Your Autopay mandate is active. The plan’s monthly charge is not collected during
              mandate authorization; Cashfree may show a separate refundable authorization.
            </div>
          )}
          {status === "pending" && (
            <div className="payment-pending-note">
              {pollCount >= MAX_POLLS
                ? "We haven’t received a final update yet. Refresh to check again, or confirm below if you cancelled the checkout."
                : "We’re checking securely with Cashfree. If you cancelled checkout, confirm below before trying again."}
            </div>
          )}
          {error && <p className="payment-status-error" role="alert">{error}</p>}

          {subscription && (
            <>
              {typeof subscription.monthlyAmount === "number" && subscription.currency && (
                <div className="payment-plan-amount">
                  <span>Monthly plan price</span>
                  <strong>{formatAmount(subscription.monthlyAmount, subscription.currency)}</strong>
                </div>
              )}
              <h2 className="payment-details-title">Subscription details</h2>
              <dl className="payment-details">
                {subscription.reference && (
                  <div><dt>Internal subscription ID</dt><dd>{subscription.reference}</dd></div>
                )}
                {subscription.providerReference && (
                  <div><dt>Cashfree reference</dt><dd>{subscription.providerReference}</dd></div>
                )}
                {subscription.providerStatus && (
                  <div><dt>Verification status</dt><dd>{subscription.providerStatus}</dd></div>
                )}
                {subscription.planName && (
                  <div><dt>Subscription plan</dt><dd>{subscription.planName}</dd></div>
                )}
                {subscription.monthlyAmount && subscription.currency && (
                  <div><dt>Billing frequency</dt><dd>Monthly · {formatAmount(subscription.monthlyAmount, subscription.currency)}</dd></div>
                )}
                {subscription.validUntil && (
                  <div><dt>Subscription validity</dt><dd>{formatDate(subscription.validUntil)}</dd></div>
                )}
                {subscription.autoPay && (
                  <div><dt>AutoPay</dt><dd>{subscription.autoPay}</dd></div>
                )}
                <div><dt>Plan charge at authorization</dt><dd>Not collected</dd></div>
              </dl>
            </>
          )}

          <div className="payment-status-actions">
            {status === "pending" && (
              <button
                type="button"
                className="button primary payment-primary-action"
                onClick={() => void refreshStatus(true)}
                disabled={checking}
              >
                {checking ? "Checking…" : "Refresh status"}
              </button>
            )}
            {status === "pending" && subscription?.providerStatus?.toUpperCase() === "INITIALIZED" && (
              <button
                type="button"
                className="button outline payment-primary-action"
                onClick={() => {
                  setCancelConfirmationError("");
                  setShowCancelConfirmation(true);
                }}
                disabled={checking}
              >
                {checking ? "Checking…" : "I cancelled checkout — allow retry"}
              </button>
            )}
            {(status === "failed" || status === "cancelled") && subscription?.planId && (
              <Link
                className="button primary payment-primary-action"
                href={`/subscribe/checkout?plan=${encodeURIComponent(subscription.planId)}&next=${encodeURIComponent(safeReturnPath)}`}
              >
                Retry setup
              </Link>
            )}
            <Link
              className={status === "success" ? "button primary payment-primary-action" : "button outline"}
              href={safeReturnPath}
            >
              Continue reading
            </Link>
            <Link className="button outline" href="/subscribe">Manage subscription</Link>
            <Link className="button outline" href="/profile/billing">Transaction history</Link>
            {status === "success" && (
              <span className="payment-receipt-unavailable" aria-label="Receipt unavailable">
                Receipt available after a plan charge is recorded.
              </span>
            )}
            <a className="button outline" href={`mailto:${BUSINESS_DETAILS.email}?subject=Subscription%20support`}>
              Contact support
            </a>
          </div>
        </div>
      </section>
      {showCancelConfirmation && (
        <Modal
          label="Confirm Cashfree checkout cancellation"
          onClose={() => setShowCancelConfirmation(false)}
        >
          <div className="modal-confirm">
            <h2>Confirm checkout cancellation?</h2>
            <p>
              Only continue if you cancelled or left the Cashfree checkout. We’ll check the
              mandate status with Cashfree before allowing another setup attempt.
            </p>
            {cancelConfirmationError && (
              <p className="payment-status-error" role="alert">{cancelConfirmationError}</p>
            )}
            <div className="modal-confirm-actions">
              <button
                type="button"
                className="button outline"
                onClick={() => setShowCancelConfirmation(false)}
                disabled={checking}
              >
                Keep waiting
              </button>
              <button
                type="button"
                className="button"
                onClick={() => void markCheckoutCancelled()}
                disabled={checking}
              >
                {checking ? "Checking with Cashfree…" : "Confirm cancellation"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
