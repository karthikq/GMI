"use client";

import { signIn as clientSignIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { signIn } from "@/app/actions";
import PasswordInput from "@/components/PasswordInput";
import PhoneOtpPanel from "@/components/auth/PhoneOtpPanel";

export default function SignInForm({ phoneLoginEnabled }: { phoneLoginEnabled: boolean }) {
  const [state, action, pending] = useActionState(signIn, null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [clientError, setClientError] = useState<string>();
  const [phoneMode, setPhoneMode] = useState(false);
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!state?.ok || phoneMode) return;
    // Honour ?next= for follow/save redirects — same-site paths only.
    const next = searchParams.get("next");
    const target = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
    Promise.resolve()
      .then(() => clientSignIn("credentials", { email, password, redirect: false }))
      .then((result) => {
        if (result?.error) {
          setClientError("Incorrect email or password.");
        } else {
          window.location.assign(target);
        }
      })
      .catch(() => setClientError("Couldn't complete sign-in. Try again."));
  }, [state, email, password, searchParams, phoneMode]);

  const busy = pending || (state?.ok === true && !clientError);
  const message = state?.ok === false ? state.message : clientError;
  const next = searchParams.get("next");
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/";

  return (
    <>
    {!phoneMode ? <form action={action} className="auth-form">
      {(() => {
        const next = searchParams.get("next");
        return next?.startsWith("/") && !next.startsWith("//") ? (
          <input type="hidden" name="next" value={next} />
        ) : null;
      })()}
      <label>
        <span>Email</span>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        {state?.errors?.email && <p className="field-error">{state.errors.email}</p>}
      </label>
      <label>
        <span>Password</span>
        <PasswordInput
          name="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {state?.errors?.password && <p className="field-error">{state.errors.password}</p>}
      </label>
      <p className="auth-foot">
        <Link href="/forgot-password">Forgot your password?</Link>
      </p>
      {state?.errors?.email === "Please verify your email address before signing in." && (
        <p className="form-note">
          <a href={`/check-email?email=${encodeURIComponent(email)}`}>Resend verification email</a>
        </p>
      )}
      <button type="submit" className="button" disabled={busy} aria-busy={busy}>
        {busy && <span className="spinner" aria-hidden="true" />}
        {busy ? "Signing in…" : "Sign in"}
      </button>
      {message && (
        <p className="form-note error" role="status">
          {message}
        </p>
      )}
    </form> : <PhoneOtpPanel mode="login" next={safeNext} />}
    {phoneLoginEnabled && (
      <p className="auth-foot">
        <button
          type="button"
          onClick={() => {
            setPhoneMode((current) => !current);
            setClientError(undefined);
          }}
        >
          {phoneMode ? "Use email and password instead" : "Sign in with a phone code"}
        </button>
      </p>
    )}
    </>
  );
}
