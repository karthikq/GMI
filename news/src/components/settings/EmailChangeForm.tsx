"use client";

import { useState } from "react";

export default function EmailChangeForm({ email }: { email?: string }) {
  const [nextEmail, setNextEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/account/email/change/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: nextEmail }),
      });
      const result = await response.json() as { ok?: boolean; message?: string; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error ?? "Couldn't start email verification. Try again.");
      } else {
        setMessage(result.message ?? "Check your new email address for a verification link.");
        setNextEmail("");
      }
    } catch {
      setError("Couldn't reach the account service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <label>
        <span>{email ? "Change email address" : "Add an email address"}</span>
        <input
          type="email"
          autoComplete="email"
          required
          value={nextEmail}
          onChange={(event) => setNextEmail(event.target.value)}
        />
      </label>
      <button type="submit" className="button" disabled={busy} aria-busy={busy}>
        {busy ? "Sending…" : "Send verification link"}
      </button>
      {message && <p className="form-note" role="status">{message}</p>}
      {error && <p className="form-note error" role="alert">{error}</p>}
    </form>
  );
}
