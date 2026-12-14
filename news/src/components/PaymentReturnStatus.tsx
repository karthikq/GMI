"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type PaymentState = "loading" | "pending" | "success" | "failed" | "cancelled" | "error";

export default function PaymentReturnStatus({ transactionId }: { transactionId: string }) {
  const [state, setState] = useState<PaymentState>("loading");
  const [message, setMessage] = useState("Verifying your payment securely…");

  const checkStatus = useCallback(async () => {
    if (!/^[A-Za-z0-9_-]{8,25}$/.test(transactionId)) {
      setState("error");
      setMessage("This payment reference is invalid.");
      return;
    }
    setState("loading");
    setMessage("Verifying your payment securely…");
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const response = await fetch(
          `/api/payments/status/${encodeURIComponent(transactionId)}`,
          { cache: "no-store" },
        );
        const result = (await response.json()) as { status?: string; error?: string };
        if (!response.ok) {
          setState("error");
          setMessage(result.error ?? "We couldn't check this payment.");
          return;
        }
        if (result.status === "success") {
          setState("success");
          setMessage("Payment verified — your plan is active.");
          return;
        }
        if (result.status === "failed" || result.status === "cancelled") {
          setState(result.status);
          setMessage(
            result.status === "cancelled"
              ? "Checkout was cancelled. No subscription was activated."
              : "The payment did not complete. No subscription was activated.",
          );
          return;
        }
        setState("pending");
        setMessage("Payment is still being confirmed. Premium access will start after verification.");
        if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 2000));
      } catch {
        setState("error");
        setMessage("We couldn't reach the payment verification service.");
        return;
      }
    }
  }, [transactionId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void checkStatus(), 0);
    return () => window.clearTimeout(timer);
  }, [checkStatus]);

  return (
    <section className={`form-note ${state === "success" ? "ok" : state === "loading" || state === "pending" ? "" : "error"}`} aria-live="polite">
      <p>{message}</p>
      {(state === "pending" || state === "error") && (
        <button type="button" className="button" onClick={() => void checkStatus()}>
          Check again
        </button>
      )}
      {(state === "failed" || state === "cancelled") && (
        <Link className="button" href="/subscribe">
          Try again
        </Link>
      )}
    </section>
  );
}
