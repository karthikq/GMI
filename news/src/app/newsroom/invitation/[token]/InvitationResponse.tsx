"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { InvitationState } from "@/lib/invites";

type Props = {
  token: string;
  email: string;
  roleTitle: string;
  expiresAt: string;
  status: InvitationState;
  signedInEmail?: string;
  action?: string;
};

const activeStatus = (status: InvitationState) => status === "pending";

export default function InvitationResponse(props: Props) {
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [declineConfirmed, setDeclineConfirmed] = useState(false);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [message, setMessage] = useState("");
  const [complete, setComplete] = useState<"accepted" | "declined" | null>(null);
  const router = useRouter();
  const invitationUrl = `/newsroom/invitation/${encodeURIComponent(props.token)}`;
  const matchesEmail =
    props.signedInEmail?.trim().toLowerCase() === props.email.trim().toLowerCase();
  const canAct = activeStatus(props.status) && matchesEmail;

  const post = async (endpoint: string, body: Record<string, unknown>) => {
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      welcomeEmail?: string;
      inviterNotified?: boolean;
    };
    if (!response.ok || !result.ok) throw new Error(result.error || "The request could not be completed.");
    return result;
  };

  const accept = async () => {
    setBusy("accept");
    setMessage("");
    try {
      const result = await post("/api/newsroom/invitations/accept", {
        token: props.token,
        policyAccepted,
      });
      setComplete("accepted");
      setMessage(
        result.welcomeEmail === "sent"
          ? "Your newsroom access is active. A welcome email is on its way."
          : "Your newsroom access is active. The welcome email could not be sent; contact an administrator if you need help.",
      );
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The request could not be completed.");
    } finally {
      setBusy(null);
    }
  };

  const decline = async () => {
    setBusy("decline");
    setMessage("");
    try {
      const result = await post("/api/newsroom/invitations/decline", { token: props.token });
      setComplete("declined");
      setMessage(
        result.inviterNotified
          ? "The invitation has been declined. Your account permissions have not changed."
          : "The invitation has been declined and your account permissions have not changed. The inviter could not be notified; an administrator can see the status in invitation management.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The request could not be completed.");
    } finally {
      setBusy(null);
    }
  };

  if (complete === "accepted" || complete === "declined") {
    return (
      <section className="invitation-response-result" role="status">
        <h2>{complete === "accepted" ? "Invitation accepted" : "Invitation declined"}</h2>
        <p>{message}</p>
        {complete === "accepted" ? (
          <Link className="button" href="/newsroom">
            Open newsroom
          </Link>
        ) : (
          <Link className="button outline" href="/">
            Return to Good Morning Indian
          </Link>
        )}
      </section>
    );
  }

  if (props.status !== "pending") {
    const messages: Record<Exclude<InvitationState, "pending" | "invalid">, string> = {
      accepted: "This invitation has already been accepted.",
      declined: "This invitation was declined.",
      expired: "This invitation has expired. Ask the administrator who invited you to send a new one.",
      revoked: "This invitation was revoked by an administrator.",
      "inviter-unavailable": "The administrator who sent this invitation is no longer authorized. Contact the newsroom.",
    };
    return (
      <section className="invitation-response-result">
        <h2>{props.status === "expired" ? "Invitation expired" : "Invitation unavailable"}</h2>
        <p>{props.status === "invalid" ? "This invitation link is invalid." : messages[props.status]}</p>
        <Link href="/" className="more">Return to Good Morning Indian</Link>
      </section>
    );
  }

  if (props.signedInEmail && !matchesEmail) {
    return (
      <section className="invitation-response-result">
        <h2>Email address doesn&rsquo;t match</h2>
        <p>
          This invitation was sent to <strong>{props.email}</strong>, but you are signed in as{" "}
          <strong>{props.signedInEmail}</strong>. Sign in or register with the invited address to continue.
        </p>
        <button
          type="button"
          className="button"
          onClick={() =>
            void signOut({
              redirectTo: `/signin?next=${encodeURIComponent(invitationUrl)}`,
            })
          }
        >
          Switch account
        </button>
      </section>
    );
  }

  if (!props.signedInEmail) {
    return (
      <section className="invitation-response-result">
        <h2>Sign in to continue</h2>
        <p>Sign in or create an account using {props.email}. No role is assigned until you accept.</p>
        <Link className="button" href={`/signin?next=${encodeURIComponent(invitationUrl)}`}>
          Sign in or register
        </Link>
      </section>
    );
  }

  return (
    <div className="invitation-response-actions">
      <div className="invitation-policy">
        <label>
          <input
            type="checkbox"
            checked={policyAccepted}
            onChange={(event) => setPolicyAccepted(event.target.checked)}
            disabled={!canAct || busy !== null}
          />
          <span>
            I have read and agree to follow the{" "}
            <Link href="/editorial-policy" target="_blank" rel="noreferrer">editorial policy</Link>, including accurate sourcing,
            corrections and disclosure of conflicts.
          </span>
        </label>
      </div>
      <div className="invitation-action-buttons">
        <button
          type="button"
          className="button"
          disabled={!canAct || !policyAccepted || busy !== null}
          onClick={() => void accept()}
        >
          {busy === "accept" ? "Accepting…" : `Accept ${props.roleTitle} invitation`}
        </button>
      </div>
      {props.action === "decline" ? (
        <div className="invitation-decline-confirm">
          <label>
            <input
              type="checkbox"
              checked={declineConfirmed}
              onChange={(event) => setDeclineConfirmed(event.target.checked)}
              disabled={!canAct || busy !== null}
            />
            <span>I confirm that I want to decline this invitation.</span>
          </label>
          <button
            type="button"
            className="button outline"
            disabled={!canAct || !declineConfirmed || busy !== null}
            onClick={() => void decline()}
          >
            {busy === "decline" ? "Declining…" : "Confirm decline"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="invitation-decline-link"
          onClick={() => router.replace(`${invitationUrl}?action=decline`)}
        >
          Decline invitation
        </button>
      )}
      {message && <p className="form-note error" role="alert">{message}</p>}
    </div>
  );
}
