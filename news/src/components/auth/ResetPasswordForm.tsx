"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import PasswordInput, { PasswordRules } from "@/components/PasswordInput";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/passwordRules";

export default function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/password/reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password, confirm }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "This reset link is invalid or has expired.");
        return;
      }
      window.location.assign("/reset-password/success");
    } catch {
      setError("Couldn't reset your password. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <label>
        <span>New password</span>
        <PasswordInput required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        {password && <PasswordRules password={password} />}
      </label>
      <label>
        <span>Confirm password</span>
        <PasswordInput required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
        {confirm && confirm !== password && <p className="field-error">Passwords don&rsquo;t match.</p>}
      </label>
      <button type="submit" className="button" disabled={busy || !token}>{busy ? "Resetting…" : "Reset password"}</button>
      {error && <p className="form-note error" role="alert">{error}</p>}
    </form>
  );
}
