"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function ConfirmEmail({
  token,
  returnTo = "/",
}: {
  token: string;
  returnTo?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/verification/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!response.ok) {
        setError("This verification link is invalid or has expired.");
        return;
      }
      router.replace(`/verify-email/success?next=${encodeURIComponent(returnTo)}`);
    } catch {
      setError("Couldn't verify your email. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className="button" disabled={busy} onClick={confirm}>
        {busy ? "Verifying…" : "Confirm my email"}
      </button>
      {error && <p className="form-note error" role="alert">{error}</p>}
    </div>
  );
}
