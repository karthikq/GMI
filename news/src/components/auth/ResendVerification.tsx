"use client";

import { useEffect, useState } from "react";

export default function ResendVerification({
  email,
  returnTo,
}: {
  email: string;
  returnTo?: string;
}) {
  const [seconds, setSeconds] = useState(60);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  async function resend() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/verification/resend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, next: returnTo }),
      });
      const body = await response.json() as { message?: string };
      setMessage(body.message ?? "If an eligible account exists, a verification email has been sent.");
      setSeconds(60);
    } catch {
      setMessage("Couldn't resend the email. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className="button" disabled={busy || seconds > 0} onClick={resend}>
        {busy ? "Sending…" : seconds > 0 ? `Resend in ${seconds}s` : "Resend verification email"}
      </button>
      {message && <p className="form-note" role="status">{message}</p>}
    </div>
  );
}
