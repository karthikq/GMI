"use client";

import { useState } from "react";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/password/forgot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = await response.json() as { message?: string };
      setMessage(body.message ?? "If an eligible account exists, a password reset link has been sent.");
    } catch {
      setMessage("Couldn't send the reset email. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <label>
        <span>Email</span>
        <input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <button type="submit" className="button" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
      {message && <p className="form-note" role="status">{message}</p>}
    </form>
  );
}
