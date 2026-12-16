"use client";

import Link from "next/link";
import { useState } from "react";
import { NEWSROOM_ROLE_DESCRIPTIONS } from "@/lib/roles";

type Role = keyof typeof NEWSROOM_ROLE_DESCRIPTIONS;

export default function InviteForm() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("journalist");
  const [personalMessage, setPersonalMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [savedInvitationId, setSavedInvitationId] = useState("");

  const send = async () => {
    setBusy(true);
    setError("");
    setSuccess("");
    setSavedInvitationId("");
    try {
      const response = await fetch("/api/admin/invitations", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role, personalMessage }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        saved?: boolean;
        invitationId?: string;
        error?: string;
      };
      if (!response.ok || !result.ok) {
        if (result.saved && result.invitationId) setSavedInvitationId(result.invitationId);
        throw new Error(result.error || "Couldn't send the invitation.");
      }
      setSuccess(`Invitation email accepted for delivery to ${email.trim()}.`);
      setEmail("");
      setPersonalMessage("");
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Couldn't send the invitation.");
    } finally {
      setBusy(false);
    }
  };

  const retry = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/invitations/${encodeURIComponent(savedInvitationId)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resend" }),
      });
      const result = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) throw new Error(result.error || "Email delivery failed.");
      setSuccess("Invitation email accepted for delivery.");
      setSavedInvitationId("");
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : "Email delivery failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="invite-form"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <label>
        <span>Recipient email</span>
        <input
          type="email"
          name="email"
          required
          maxLength={254}
          autoComplete="email"
          placeholder="colleague@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <label>
        <span>Newsroom role</span>
        <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
          <option value="journalist">Journalist</option>
          <option value="editor">Editor</option>
          <option value="admin">Administrator</option>
        </select>
      </label>
      <p className="invite-role-description">{NEWSROOM_ROLE_DESCRIPTIONS[role].description}</p>
      <label>
        <span>Personal message (optional)</span>
        <textarea
          name="personalMessage"
          rows={3}
          maxLength={1000}
          value={personalMessage}
          onChange={(event) => setPersonalMessage(event.target.value)}
          placeholder="Add a note for your colleague"
        />
      </label>
      <p className="invite-expiry-note">The invitation expires in 7 days.</p>
      <p className="invite-helper-text">
        The recipient will receive an email invitation. Newsroom access will only be granted after they accept the invitation and verify their account.
      </p>
      <button type="submit" className="button" disabled={busy}>
        {busy ? "Sending…" : "Send invitation"}
      </button>
      {error && (
        <p className="form-note error" role="alert">
          {error}
          {savedInvitationId ? (
            <>
              {" "}
              <button type="button" className="invite-inline-action" onClick={() => void retry()} disabled={busy}>
                {busy ? "Retrying…" : "Retry email"}
              </button>
            </>
          ) : null}
          {" "}
          <Link href="/admin/invitations">Manage invitations</Link>
        </p>
      )}
      {success && <p className="form-note ok" role="status">{success}</p>}
    </form>
  );
}
