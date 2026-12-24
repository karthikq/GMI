"use client";

import { useActionState } from "react";
import Link from "next/link";
import { subscribe } from "@/app/actions";

export default function SubscribeForm({ signedIn }: { signedIn: boolean }) {
  const [state, action, pending] = useActionState(subscribe, null);

  if (!signedIn) {
    return (
      <div className="subscribe-form subscribe-signin">
        <Link href="/signin" className="button">Sign in to subscribe</Link>
      </div>
    );
  }

  return (
    <form action={action} className="subscribe-form">
      <div className="subscribe-row">
        <input
          type="email"
          name="email"
          required
          placeholder="Enter your email"
          aria-label="Email address"
        />
        <button type="submit" className="button" disabled={pending}>
          {pending ? "Sending…" : "SUBSCRIBE"}
        </button>
      </div>
      {state && (
        <p className={state.ok ? "form-note ok" : "form-note error"} role="status">
          {state.message}
        </p>
      )}
    </form>
  );
}
